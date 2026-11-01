#!/bin/sh
# Assemble deploy/ from the repo: the static page and the api functions. Then: cd deploy && npx vercel deploy --prod --yes
set -e
cd "$(dirname "$0")/.."
rm -rf deploy/web deploy/api deploy/data
mkdir -p deploy/web deploy/api
cp web/index.html web/garden.html web/exhibition.html web/terminal.html web/style.css web/garden.css web/*.js deploy/web/
mkdir -p deploy/web/embed && cp web/embed/body-embed.js deploy/web/embed/   # the flesh over the Quiet Garden (npm run build:embed in app/ first); the page works without it
cp api/*.js deploy/api/
cat > deploy/vercel.json <<'JSON'
{
  "redirects": [{ "source": "/", "destination": "/web/", "permanent": false }],
  "headers": [{ "source": "/(.*)", "headers": [
    { "key": "X-Robots-Tag", "value": "noindex, nofollow" }
  ] }],
  "functions": { "api/*.js": { "maxDuration": 30 } }
}
JSON
echo "deploy/ ready:"; find deploy -type f ! -name '._*' ! -path 'deploy/.vercel/*' ! -name '.env.local' | sort
