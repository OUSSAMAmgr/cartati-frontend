#!/usr/bin/env bash
# Liste JSON des projets « application » du workspace (matrice de la CI : build et image par application).
set -euo pipefail
cd "$(dirname "$0")/.."
node -e 'const a=require("./angular.json");process.stdout.write(JSON.stringify(Object.keys(a.projects).filter(p=>a.projects[p].projectType==="application")))'
echo
