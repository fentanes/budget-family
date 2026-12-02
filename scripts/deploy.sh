#!/bin/sh
# Envia o código do Apps Script e atualiza o deploy EXISTENTE (mantém a mesma URL /exec).
# O ID do deploy fica no arquivo .deployment-id (fora do git).
set -e
cd "$(dirname "$0")/.."

if [ ! -f .clasp.json ]; then
  echo "Falta o .clasp.json. Veja SETUP.md, passo 3." >&2
  exit 1
fi
if [ ! -f .deployment-id ]; then
  echo "Falta o arquivo .deployment-id com o ID do deploy (AKfycb...). Veja SETUP.md, passo 5." >&2
  exit 1
fi

ID="$(tr -d '[:space:]' < .deployment-id)"
DESC="$(date '+%Y-%m-%d %H:%M')"

npx clasp push -f
# clasp 3 usa update-deployment; versões antigas usam deploy -i.
npx clasp update-deployment "$ID" --description "$DESC" 2>/dev/null \
  || npx clasp deploy -i "$ID" -d "$DESC"
echo "Deploy atualizado: https://script.google.com/macros/s/$ID/exec"
