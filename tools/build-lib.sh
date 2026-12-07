#!/bin/sh
# Bangun ulang web/shared/lib (Firebase + Leaflet). Jalankan dari akar repo.
set -e
T=$(mktemp -d)
(cd "$T" && npm init -y >/dev/null && npm i --silent firebase@13.4.0 leaflet@1.9.4 esbuild >/dev/null)
cp tools/firebase-entry.js "$T/entry.js"
"$T/node_modules/.bin/esbuild" "$T/entry.js" --bundle --minify --format=iife --global-name=FB --target=es2019 --outfile=web/shared/lib/firebase.js
cp "$T/node_modules/leaflet/dist/leaflet.js" "$T/node_modules/leaflet/dist/leaflet.css" web/shared/lib/
rm -rf "$T"
