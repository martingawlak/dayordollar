#!/bin/sh
# Builds the radio player (src/radio/player.ts) and puts it at https://radio.martingawlakcompany.com/radio.js,
# for every site at once. Needs CLOUDFLARE_API_TOKEN. Browsers pick up a change within 5 minutes.
set -e
cd "$(dirname "$0")/../.."
out=$(mktemp)
npx esbuild src/radio/player.ts --bundle --minify --format=iife --target=es2020 --charset=ascii > "$out"
curl -fsS -X PUT "https://api.cloudflare.com/client/v4/accounts/923d5f4feee48b70c60bf0e1e8d5a378/r2/buckets/mgc-radio/objects/radio.js" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: text/javascript; charset=utf-8" -H "Cache-Control: public, max-age=300" --data-binary @"$out"
echo; wc -c < "$out"; rm "$out"
