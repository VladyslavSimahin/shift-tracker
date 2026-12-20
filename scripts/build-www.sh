#!/bin/sh
# Собирает папку www для нативных приложений (Capacitor) из веб-версии.
set -e
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www/icons
cp index.html style.css app.js cloud.js config.js manifest.json www/
cp icons/* www/icons/
echo "www/ готова"
