#!/bin/sh
# Собирает www/ для нативных приложений (Capacitor) — только нужные файлы, без supabase/ и служебных.
set -e
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www/icons www/vendor
cp index.html style.css app.js cloud.js config.js manifest.json www/
cp icons/* www/icons/ && cp vendor/* www/vendor/
echo "www/ готова"
