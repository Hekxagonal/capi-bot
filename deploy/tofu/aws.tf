# --- Servidor ---

resource "aws_lightsail_key_pair" "capi" {
  name       = "capi-ssh"
  public_key = file(pathexpand(var.ssh_chave_publica))
}

# No Lightsail, o nome precisa ser único entre todos os recursos da região
# (instância, IP e chave não podem se chamar igual).
resource "aws_lightsail_instance" "capi" {
  name              = "capi"
  availability_zone = "${var.regiao}a"
  blueprint_id      = "ubuntu_24_04"
  bundle_id         = var.plano
  key_pair_name     = aws_lightsail_key_pair.capi.name

  # Na primeira subida: clona o repositório e roda o instalar.sh.
  # Os .env continuam sendo preenchidos à mão (veja deploy/README.md).
  # O Lightsail junta o próprio script na frente deste e roda tudo com sh: nada de bashismos.
  user_data = <<-FIM
    set -eu
    mkdir -p /opt/capi
    git clone ${var.repositorio} /opt/capi
    chown -R ubuntu:ubuntu /opt/capi
    sudo -u ubuntu bash /opt/capi/deploy/instalar.sh
  FIM

  lifecycle {
    # Mudar o script não deve recriar a máquina.
    ignore_changes = [user_data]
  }
}

resource "aws_lightsail_static_ip" "capi" {
  name = "capi-ip"
}

resource "aws_lightsail_static_ip_attachment" "capi" {
  static_ip_name = aws_lightsail_static_ip.capi.name
  instance_name  = aws_lightsail_instance.capi.name
}

# Substitui as regras padrão (22 e 80): fica só o SSH. O painel entra pelo túnel.
resource "aws_lightsail_instance_public_ports" "capi" {
  instance_name = aws_lightsail_instance.capi.name

  port_info {
    protocol  = "tcp"
    from_port = 22
    to_port   = 22
    cidrs     = var.ssh_origens
  }
}

# --- Backup do banco (Litestream) ---

resource "aws_s3_bucket" "backup" {
  bucket = var.bucket_backup
}

resource "aws_s3_bucket_public_access_block" "backup" {
  bucket                  = aws_s3_bucket.backup.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Usuário só para o Litestream, que só alcança este bucket.
resource "aws_iam_user" "litestream" {
  name = "capi-litestream"
}

resource "aws_iam_user_policy" "litestream" {
  name = "backup-do-banco"
  user = aws_iam_user.litestream.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetBucketLocation", "s3:ListBucket"]
        Resource = aws_s3_bucket.backup.arn
      },
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${aws_s3_bucket.backup.arn}/*"
      },
    ]
  })
}

resource "aws_iam_access_key" "litestream" {
  user = aws_iam_user.litestream.name
}

# --- Alerta de gasto ---

resource "aws_budgets_budget" "mensal" {
  name         = "capi-mensal"
  budget_type  = "COST"
  limit_amount = tostring(var.orcamento_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.email_alertas]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.email_alertas]
  }
}
