#!/bin/sh
# Boutique (acquirer-web) : réécrit /shop-config.json au démarrage à partir de SHOP_MERCHANT_KEY et SHOP_NAME.
# La clé publiable (pk_...) n'est pas un secret : elle ne permet que d'ouvrir une session de paiement.
# Sans variable, ou pour une autre application (pas de shop-config.json), rien n'est modifié.
set -eu
file=/usr/share/nginx/html/shop-config.json
[ -f "$file" ] || exit 0
[ -n "${SHOP_MERCHANT_KEY:-}${SHOP_NAME:-}" ] || exit 0
key="${SHOP_MERCHANT_KEY:-}"
if [ -n "$key" ] && ! printf '%s' "$key" | grep -Eq '^pk_[A-Za-z0-9_-]{8,128}$'; then
  echo "40-shop-config.sh : SHOP_MERCHANT_KEY invalide (attendu pk_...), ignorée" >&2
  key=""
fi
# Nom affiché : guillemets, antislash et caractères de contrôle retirés (JSON valide)
name="$(printf '%s' "${SHOP_NAME:-Boutique de démo}" | tr -d '"\\' | tr -d '\000-\037')"
printf '{\n  "shopName": "%s",\n  "merchantKey": "%s"\n}\n' "$name" "$key" > "$file"
state=absente; [ -z "$key" ] || state=configurée
echo "40-shop-config.sh : boutique « $name », clé publiable $state"
