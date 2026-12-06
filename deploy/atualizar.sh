#!/usr/bin/env bash
# Sobe a Capi pela primeira vez ou atualiza para o último commit da main.
# Uso, no servidor:  bash deploy/atualizar.sh
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(sudo docker compose -f deploy/compose.yml)

echo "==> Baixando o código novo"
git pull --ff-only

echo "==> Construindo e subindo"
"${compose[@]}" up -d --build --remove-orphans

echo "==> Limpando imagens antigas"
sudo docker image prune -f >/dev/null

"${compose[@]}" ps
echo
echo "Logs do bot:  sudo docker compose -f deploy/compose.yml logs -f bot"
