variable "senha_estado" {
  description = "Senha que criptografa o estado (16 caracteres ou mais). Guarde num gerenciador de senhas: sem ela, o estado não abre."
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.senha_estado) >= 16
    error_message = "Use uma senha de 16 caracteres ou mais."
  }
}

variable "regiao" {
  description = "Região da AWS. O gateway do Discord fica nos EUA."
  type        = string
  default     = "us-east-1"
}

variable "plano" {
  description = "Plano do Lightsail. micro_3_0: 1 GB de RAM, US$ 7 por mês."
  type        = string
  default     = "micro_3_0"
}

variable "ssh_chave_publica" {
  description = "Caminho da sua chave pública SSH (ex.: ~/.ssh/id_rsa.pub)."
  type        = string
}

variable "ssh_origens" {
  description = "Faixas IPv4 que podem abrir SSH. Restrinja ao seu IP se ele for fixo (ex.: [\"203.0.113.10/32\"])."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "repositorio" {
  description = "Repositório que a instância clona na criação."
  type        = string
  default     = "https://github.com/Hekxagonal/capi-bot.git"
}

variable "bucket_backup" {
  description = "Nome do bucket S3 do backup do banco (único no mundo todo)."
  type        = string
}

variable "email_alertas" {
  description = "E-mail que recebe o alerta de orçamento da AWS."
  type        = string
}

variable "orcamento_usd" {
  description = "Orçamento mensal da conta AWS. Avisa em 80% do gasto real e 100% do previsto."
  type        = number
  default     = 10
}

variable "cloudflare_conta_id" {
  description = "ID da conta na Cloudflare (aparece na página inicial do domínio, à direita)."
  type        = string
}

variable "dominio" {
  description = "Domínio que já está na Cloudflare (ex.: exemplo.com.br)."
  type        = string
}

variable "subdominio_painel" {
  description = "Subdomínio do painel."
  type        = string
  default     = "painel"
}
