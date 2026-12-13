locals {
  painel = "${var.subdominio_painel}.${var.dominio}"
}

data "cloudflare_zone" "dominio" {
  filter = {
    name = var.dominio
  }
}

resource "cloudflare_zero_trust_tunnel_cloudflared" "capi" {
  account_id = var.cloudflare_conta_id
  name       = "capi"
  config_src = "cloudflare"
}

# "bot" é o nome do serviço no deploy/compose.yml: o cloudflared roda na mesma rede.
resource "cloudflare_zero_trust_tunnel_cloudflared_config" "capi" {
  account_id = var.cloudflare_conta_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.capi.id

  config = {
    ingress = [
      {
        hostname = local.painel
        service  = "http://bot:3000"
      },
      # A raiz do domínio mostra as páginas públicas (links e blog), servidas pelo mesmo bot.
      {
        hostname = var.dominio
        service  = "http://bot:3000"
      },
      # O bot manda quem digita www para a raiz.
      {
        hostname = "www.${var.dominio}"
        service  = "http://bot:3000"
      },
      {
        service = "http_status:404"
      },
    ]
  }
}

data "cloudflare_zero_trust_tunnel_cloudflared_token" "capi" {
  account_id = var.cloudflare_conta_id
  tunnel_id  = cloudflare_zero_trust_tunnel_cloudflared.capi.id
}

resource "cloudflare_dns_record" "site" {
  zone_id = data.cloudflare_zone.dominio.zone_id
  name    = var.dominio
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.capi.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "www" {
  zone_id = data.cloudflare_zone.dominio.zone_id
  name    = "www.${var.dominio}"
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.capi.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1
}

resource "cloudflare_dns_record" "painel" {
  zone_id = data.cloudflare_zone.dominio.zone_id
  name    = local.painel
  type    = "CNAME"
  content = "${cloudflare_zero_trust_tunnel_cloudflared.capi.id}.cfargotunnel.com"
  proxied = true
  ttl     = 1
}
