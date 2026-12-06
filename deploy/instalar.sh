#!/usr/bin/env bash
# Prepara uma instância nova do Lightsail (Ubuntu 24.04) para rodar a Capi.
# Rode uma vez, de dentro do repositório clonado:  bash deploy/instalar.sh
# Pode rodar de novo sem problema: o que já está feito é pulado.
set -euo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"

echo "==> Swap de 2 GB (o build do painel não cabe em 1 GB de RAM)"
if ! swapon --show | grep -q '^/swapfile'; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf >/dev/null
  sudo sysctl -p /etc/sysctl.d/99-swap.conf >/dev/null
else
  echo "    já existe"
fi

echo "==> Docker, Compose e atualizações de segurança automáticas"
sudo apt-get update -q
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io docker-compose-v2 git unattended-upgrades
sudo systemctl enable --now docker
sudo systemctl enable --now unattended-upgrades

echo "==> Arquivos de configuração"
for arquivo in .env deploy/.env; do
  if [ ! -f "$raiz/$arquivo" ]; then
    cp "$raiz/$arquivo.example" "$raiz/$arquivo"
    echo "    criado $arquivo (preencha antes de subir)"
  else
    echo "    $arquivo já existe"
  fi
  chmod 600 "$raiz/$arquivo"
done

cat <<FIM

Pronto. Próximos passos:
  1. Preencha $raiz/.env (segredos do bot, PUBLIC_URL=https://seu-dominio e os IDs)
  2. Preencha $raiz/deploy/.env (bucket do backup e token do túnel)
  3. Suba:  bash deploy/atualizar.sh
FIM
