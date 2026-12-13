output "ip" {
  description = "IP fixo da instância."
  value       = aws_lightsail_static_ip.capi.ip_address
}

output "ssh" {
  description = "Comando para entrar na instância."
  value       = "ssh ubuntu@${aws_lightsail_static_ip.capi.ip_address}"
}

output "painel" {
  description = "Endereço do painel: use no PUBLIC_URL do .env do bot."
  value       = "https://${local.painel}"
}

output "site" {
  description = "Endereço das páginas públicas: use no SITE_URL do .env do bot."
  value       = "https://${var.dominio}"
}

output "discord_redirect" {
  description = "Cadastre em Discord Developer Portal > OAuth2 > Redirects."
  value       = "https://${local.painel}/auth/discord/callback"
}

# Conteúdo pronto do deploy/.env do servidor (veja o passo 3 do deploy/README.md).
output "deploy_env" {
  description = "Conteúdo do deploy/.env (backup e túnel)."
  sensitive   = true
  value       = <<-FIM
    LITESTREAM_BUCKET=${aws_s3_bucket.backup.id}
    LITESTREAM_ENDPOINT=
    LITESTREAM_REGION=${var.regiao}
    LITESTREAM_ACCESS_KEY_ID=${aws_iam_access_key.litestream.id}
    LITESTREAM_SECRET_ACCESS_KEY=${aws_iam_access_key.litestream.secret}
    TUNNEL_TOKEN=${data.cloudflare_zero_trust_tunnel_cloudflared_token.capi.token}
  FIM
}
