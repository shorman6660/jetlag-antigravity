#!/bin/bash
# Lance le Simulateur de Jet Lag (Dr Stephane Horman) dans une fenetre dediee sur macOS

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
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
  "/Applications/Chromium.app/Contents/MacOS/Chromium"
  "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  "$HOME/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
  "$HOME/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
  "$HOME/Applications/Chromium.app/Contents/MacOS/Chromium"
)

for BROWSER in "${BROWSERS[@]}"; do
  if [ -x "$BROWSER" ]; then
    nohup "$BROWSER" --app="$APP_URL" --window-size=1440,900 >/dev/null 2>&1 &
    exit 0
  fi
done

# Repli sur le navigateur par defaut (Safari, Firefox, etc.)
open "$APP_PATH"
