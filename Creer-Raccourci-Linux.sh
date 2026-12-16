#!/usr/bin/env bash
# Cree un raccourci d'application (.desktop) pour le Simulateur de Jet Lag sur Linux

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LAUNCHER="$SCRIPT_DIR/Lancer-Simulateur-Linux.sh"
ICON="$SCRIPT_DIR/icon.png"

chmod +x "$LAUNCHER"

DESKTOP_CONTENT="[Desktop Entry]
Version=1.0
Type=Application
Name=Simulateur Jet Lag - Dr Horman
Comment=Simulateur de decalage horaire et rythme circadien
Exec=\"$LAUNCHER\"
Icon=$ICON
Terminal=false
Categories=Utility;MedicalSoftware;
"

APP_DIR="$HOME/.local/share/applications"
mkdir -p "$APP_DIR"
APP_DESKTOP="$APP_DIR/jetlag-horman.desktop"
printf "%s" "$DESKTOP_CONTENT" > "$APP_DESKTOP"
chmod +x "$APP_DESKTOP"

DESKTOP_DIR=""
if command -v xdg-user-dir >/dev/null 2>&1; then
  DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null)"
fi
if [ -z "$DESKTOP_DIR" ] || [ ! -d "$DESKTOP_DIR" ]; then
  if [ -d "$HOME/Desktop" ]; then
    DESKTOP_DIR="$HOME/Desktop"
  elif [ -d "$HOME/Bureau" ]; then
    DESKTOP_DIR="$HOME/Bureau"
  fi
fi

if [ -n "$DESKTOP_DIR" ] && [ -d "$DESKTOP_DIR" ]; then
  USER_DESKTOP="$DESKTOP_DIR/Simulateur-Jet-Lag.desktop"
  printf "%s" "$DESKTOP_CONTENT" > "$USER_DESKTOP"
  chmod +x "$USER_DESKTOP"
  echo "Raccourci cree sur le Bureau : $USER_DESKTOP"
fi

echo "Raccourci cree dans le menu Applications : $APP_DESKTOP"
