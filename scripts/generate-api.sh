#!/usr/bin/env bash
# Génère les clients Angular (openapi-generator typescript-angular, version épinglée dans openapitools.json)
# depuis les contrats épinglés (contracts.version) dans projects/shared/api/<contrat>/.
# Chaque client est un point d'entrée secondaire de la lib : import { PaymentsService } from '@cartati/shared/api/acquirer'.
# Le code généré est versionné (build sans Java) ; la CI relance ce script et échoue s'il diffère (git diff).
#
# Usage : scripts/generate-api.sh            (récupère d'abord les contrats, voir scripts/fetch-contracts.sh)
#         SKIP_FETCH=1 scripts/generate-api.sh  (réutilise .contracts/)
# Prérequis : Java 17+ (le générateur est un jar), npm ci.
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo_root"

[ "${SKIP_FETCH:-0}" = "1" ] || scripts/fetch-contracts.sh

# events.yaml décrit des topics Kafka (pas d'API HTTP pour le front)
specs=(user acquirer switch token issuer)
out_root="projects/shared/api"

for spec in "${specs[@]}"; do
  prefix="$(tr '[:lower:]' '[:upper:]' <<< "${spec:0:1}")${spec:1}"
  out="$out_root/$spec"
  rm -rf "$out"
  npx --no-install openapi-generator-cli generate \
    --generator-name typescript-angular \
    --input-spec ".contracts/$spec.yaml" \
    --output "$out" \
    --global-property skipFormModel=false,apiDocs=false,modelDocs=false \
    --additional-properties "ngVersion=18.2.0,providedIn=root,fileNaming=kebab-case,stringEnums=true,enumPropertyNaming=original,useSingleRequestParameter=true,apiModulePrefix=${prefix},configurationPrefix=${prefix},supportsES6=true" \
    > /dev/null
  # Fichiers d'outillage du générateur inutiles dans la lib
  rm -rf "$out/.openapi-generator" "$out/.openapi-generator-ignore" "$out/.gitignore" "$out/git_push.sh" "$out/README.md"
  cat > "$out/ng-package.json" <<EOF
{
  "\$schema": "../../../../node_modules/ng-packagr/ng-package.schema.json",
  "lib": {
    "entryFile": "index.ts"
  }
}
EOF
  echo "  - $spec → $out"
done

node scripts/contract-operations.mjs "${specs[@]}"
echo "Clients générés depuis $(cat .contracts/VERSION)."
