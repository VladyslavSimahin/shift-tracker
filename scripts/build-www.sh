#!/bin/sh
# Собирает www/ для нативных приложений (Capacitor) — только нужные файлы (без админки, supabase/ и служебных).
set -e
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www/icons www/vendor www/fonts
cp index.html style.css tokens.css boot.js i18n.js i18n-data.js app.js cloud.js config.js manifest.json welcome.html privacy.html terms.html site.css site.js www/
cp icons/* www/icons/ && cp vendor/* www/vendor/ && cp fonts/* www/fonts/
echo "www/ готова"
