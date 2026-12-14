#!/usr/bin/env bash
# Règle « montants en centimes, jamais de float » : refuse dans le code applicatif (hors tests et code généré)
# les constructions qui convertissent ou arrondissent des montants en virgule flottante.
# La conversion autorisée est toCents() / formatCents() de @cartati/shared (money.ts).
set -euo pipefail
cd "$(dirname "$0")/.."

pattern='parseFloat\(|\.toFixed\(|[*/] *100\b|\b100 *[*/]|Math\.round\('
hits="$(grep -rnE "$pattern" projects --include='*.ts' --include='*.html' \
  --exclude='*.spec.ts' --exclude='*.generated.ts' --exclude-dir=api | grep -vE ':[0-9]+: *(\*|//|/\*)' || true)"
if [ -n "$hits" ]; then
  echo "ERREUR : calcul de montant en virgule flottante (utiliser toCents / formatCents de @cartati/shared) :" >&2
  echo "$hits" >&2
  exit 1
fi
echo "Aucun calcul de montant en virgule flottante."
