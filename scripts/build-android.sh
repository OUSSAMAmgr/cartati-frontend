#!/usr/bin/env bash
# APK de démo de l'app porteur (Capacitor 6) : build web de production → copie dans le projet Android → Gradle.
#   scripts/build-android.sh            APK debug (signé avec la clé de debug, installable sur émulateur)
# Prérequis : JDK 17+ (21 testé), SDK Android (plateforme 34, build-tools 34) dans ANDROID_HOME
# (défaut Windows : %LOCALAPPDATA%\Android\Sdk). Résultat : dist/cartati-porteur-debug.apk.
# L'APK appelle la gateway sur http://10.0.2.2:8080 (machine hôte vue de l'émulateur), voir capacitor.config.ts.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -z "${ANDROID_HOME:-}" ]]; then
  if [[ -n "${LOCALAPPDATA:-}" ]]; then
    ANDROID_HOME="$(cygpath -u "$LOCALAPPDATA" 2>/dev/null || echo "$LOCALAPPDATA")/Android/Sdk"
  else
    ANDROID_HOME="$HOME/Android/Sdk"
  fi
fi
[[ -d "$ANDROID_HOME/platforms" ]] || { echo "SDK Android introuvable dans $ANDROID_HOME (définir ANDROID_HOME)" >&2; exit 1; }
export ANDROID_HOME

npx ng build cardholder-app
npx cap sync android
(cd projects/cardholder-app/android && ./gradlew --no-daemon --console=plain assembleDebug)
cp projects/cardholder-app/android/app/build/outputs/apk/debug/app-debug.apk dist/cartati-porteur-debug.apk
echo "APK : dist/cartati-porteur-debug.apk"
