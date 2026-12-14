#!/bin/sh
# Console du switch (switch-console) : réécrit /console-config.json au démarrage à partir de JAEGER_URL
# (adresse de l'interface Jaeger vue depuis le navigateur, pour le lien « trace » du journal).
# Sans variable, ou pour une autre application (pas de console-config.json), rien n'est modifié.
set -eu
file=/usr/share/nginx/html/console-config.json
[ -f "$file" ] || exit 0
[ -n "${JAEGER_URL:-}" ] || exit 0
url="${JAEGER_URL%/}"
if ! printf '%s' "$url" | grep -Eq '^https?://[A-Za-z0-9._:/-]+$'; then
  echo "41-console-config.sh : JAEGER_URL invalide (attendu http(s)://...), ignorée" >&2
  exit 0
fi
printf '{\n  "jaegerUrl": "%s"\n}\n' "$url" > "$file"
echo "41-console-config.sh : Jaeger $url"
