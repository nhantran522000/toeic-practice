#!/bin/zsh
# [PORT=8787] ./deploy.sh <ssh-host> [folder]   Build the app, copy it to a Linux machine and run it there with Docker Compose.
# Never touches data/ on the server, where the event log lives.
set -e
if [[ -z $1 ]]; then echo "usage: [PORT=8787] ./deploy.sh <ssh-host> [folder]" >&2; exit 1; fi
HOST=$1 FOLDER=${2:-toeic-practice}
cd "${0:A:h}"
npm run -s build
cp Dockerfile .dockerignore compose.yaml .next/standalone/
rsync -az --delete --exclude /data --exclude /tests-data .next/standalone/ "${HOST}:${FOLDER}/"
if [[ -d tests-data ]]; then rsync -az --delete tests-data/ "${HOST}:${FOLDER}/tests-data/"; fi
ssh "$HOST" "FOLDER='$FOLDER' PORT='${PORT:-8787}' bash -s" <<'REMOTE'
set -e
cd ~/"$FOLDER"
mkdir -p data tests-data
chmod 700 data
export PORT APP_USER="$(id -u):$(id -g)" APP_TZ="$(cat /etc/timezone 2>/dev/null || echo UTC)"
docker compose up -d --build --wait --quiet-pull </dev/null
docker image prune -f --filter "label=com.docker.compose.project=$(basename "$FOLDER")" >/dev/null # only this app's replaced images
docker compose ps --format '{{.Name}} {{.Status}}'
REMOTE
