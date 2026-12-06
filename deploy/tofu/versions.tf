terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }

  # O estado guarda segredos (chave do backup, token do túnel). Ele fica num bucket S3
  # privado e ainda é criptografado aqui antes de sair da sua máquina.
  # Bucket, chave e região vêm de backend.hcl:  tofu init -backend-config=backend.hcl
  backend "s3" {
    use_lockfile = true
  }

  encryption {
    key_provider "pbkdf2" "senha" {
      passphrase = var.senha_estado
    }
    method "aes_gcm" "padrao" {
      keys = key_provider.pbkdf2.senha
    }
    state {
      method   = method.aes_gcm.padrao
      enforced = true
    }
    plan {
      method   = method.aes_gcm.padrao
      enforced = true
    }
  }
}

provider "aws" {
  region = var.regiao

  default_tags {
    tags = {
      projeto = "capi"
    }
  }
}

# Lê o token de CLOUDFLARE_API_TOKEN.
provider "cloudflare" {}
