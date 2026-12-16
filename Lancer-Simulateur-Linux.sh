#!/usr/bin/env bash
# Lance le Simulateur de Jet Lag (Dr Stephane Horman) dans une fenetre dediee sur Linux

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_PATH="$SCRIPT_DIR/index.html"

if [ ! -f "$APP_PATH" ]; then
  echo "Erreur : index.html introuvable dans $SCRIPT_DIR"
  exit 1
fi

if command -v python3 >/dev/null 2>&1; then
  APP_URL="$(python3 -c 'import pathlib, sys; print(pathlib.Path(sys.argv[1]).resolve().as_uri())' "$APP_PATH")"
else
  ENCODED_PATH="${APP_PATH// /%20}"
  APP_URL="file://$ENCODED_PATH"
fi

BROWSERS=(
  "google-chrome"
  "google-chrome-stable"
  "microsoft-edge"
  "microsoft-edge-stable"
  "chromium"
  "chromium-browser"
  "brave-browser"
  "vivaldi"
)

for BROWSER in "${BROWSERS[@]}"; do
  if command -v "$BROWSER" >/dev/null 2>&1; then
    nohup "$BROWSER" --app="$APP_URL" --window-size=1440,900 >/dev/null 2>&1 &
    exit 0
  fi
done

# Repli sur le navigateur par defaut (Firefox, etc.)
if command -v xdg-open >/dev/null 2>&1; then
  nohup xdg-open "$APP_PATH" >/dev/null 2>&1 &
else
  echo "Aucun navigateur compatible detecte. Ouvrez manuellement : $APP_PATH"
  exit 1
fi
