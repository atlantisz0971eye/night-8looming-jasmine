#!/bin/sh
# Assemble deploy/ from the repo: the static page and the api functions. Then: cd deploy && npx vercel deploy --prod --yes
set -e
cd "$(dirname "$0")/.."
rm -rf deploy/web deploy/api deploy/data
mkdir -p deploy/web deploy/api
cp web/index.html web/garden.html web/exhibition.html web/terminal.html web/style.css web/garden.css web/*.js deploy/web/
mkdir -p deploy/web/data && cp web/data/food_index.json deploy/web/data/   # where there is food, for the mind in the page (node scripts/build_food_index.mjs)
mkdir -p deploy/web/body-app/mediapipe/wasm && cp web/body-app/mediapipe/face_landmarker.task deploy/web/body-app/mediapipe/ && { [ ! -f web/body-app/mediapipe/pose_landmarker_lite.task ] || cp web/body-app/mediapipe/pose_landmarker_lite.task deploy/web/body-app/mediapipe/; } && cp web/body-app/mediapipe/wasm/vision_wasm_internal.* web/body-app/mediapipe/wasm/vision_wasm_nosimd_internal.* deploy/web/body-app/mediapipe/wasm/   # the camera's face tracking (npm run prepare in app/)
mkdir -p deploy/web/embed && cp web/embed/body-embed.js deploy/web/embed/   # the flesh over the Quiet Garden (npm run build:embed in app/ first); the page works without it
cp api/*.js deploy/api/
cat > deploy/vercel.json <<'JSON'
{
  "redirects": [{ "source": "/", "destination": "/web/", "permanent": false }],
  "headers": [
    { "source": "/(.*)", "headers": [{ "key": "X-Robots-Tag", "value": "noindex, nofollow" }] },
    { "source": "/web/(index|exhibition|terminal|garden).html", "headers": [{ "key": "Cache-Control", "value": "no-store" }] },
    { "source": "/web", "headers": [{ "key": "Cache-Control", "value": "no-store" }] },
    { "source": "/web/", "headers": [{ "key": "Cache-Control", "value": "no-store" }] }
  ],
  "functions": { "api/*.js": { "maxDuration": 30 } }
}
JSON
echo "deploy/ ready:"; find deploy -type f ! -name '._*' ! -path 'deploy/.vercel/*' ! -name '.env.local' | sort
