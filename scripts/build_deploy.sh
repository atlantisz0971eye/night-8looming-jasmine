#!/bin/sh
# Assemble deploy/ from the repo: static page, route data, curated segments (without the
# `support` quotes), places snapshot and the api functions. Then: cd deploy && npx vercel deploy --prod --yes
set -e
cd "$(dirname "$0")/.."
rm -rf deploy/web deploy/api deploy/data
mkdir -p deploy/web deploy/api deploy/data/segments
cp web/index.html web/style.css web/*.js deploy/web/
cp api/*.js deploy/api/
cp data/route.json deploy/data/
[ -f data/places.json ] && cp data/places.json deploy/data/
python3 -I - <<'EOF'
import glob, json, os
for f in sorted(glob.glob('data/segments/[!._]*.json')):
    s = json.load(open(f))
    for seg in s['segments']:
        seg.pop('support', None)
    json.dump(s, open(os.path.join('deploy', f), 'w'), ensure_ascii=False, separators=(',', ':'))
EOF
cat > deploy/vercel.json <<'JSON'
{
  "redirects": [{ "source": "/", "destination": "/web/", "permanent": false }],
  "headers": [{ "source": "/(.*)", "headers": [
    { "key": "X-Robots-Tag", "value": "noindex, nofollow" },
    { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
    { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
  ] }],
  "functions": { "api/*.js": { "maxDuration": 30 } }
}
JSON
echo "deploy/ ready:"; find deploy -type f ! -name '._*' ! -path 'deploy/.vercel/*' ! -name '.env.local' | sort
