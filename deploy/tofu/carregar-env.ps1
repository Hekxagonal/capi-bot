# Carrega deploy/tofu/.env nas variáveis do terminal atual.
# Uso, dentro de deploy/tofu:  . ./carregar-env.ps1
$arquivo = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path $arquivo)) { throw "Crie $arquivo a partir do .env.example" }
foreach ($linha in Get-Content $arquivo) {
  if ($linha -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
    Set-Item -Path "Env:$($Matches[1])" -Value $Matches[2].Trim()
  }
}
Write-Host 'Variáveis do deploy/tofu/.env carregadas.'
