#!/bin/zsh
# [PORT=8787] ./deploy.sh <ssh-host> [folder]   Build the app, copy it to a Linux machine and run it there with Docker Compose.
# Never touches data/ on the server, where the event log lives, nor coach.env, which holds the key for the nightly feedback.
set -e
if [[ -z $1 ]]; then echo "usage: [PORT=8787] ./deploy.sh <ssh-host> [folder]" >&2; exit 1; fi
HOST=$1 FOLDER=${2:-toeic-practice}
cd "${0:A:h}"
npm run -s build
cp Dockerfile .dockerignore compose.yaml .next/standalone/
rsync -az --delete --exclude /data --exclude /tests-data --exclude /coach.env .next/standalone/ "${HOST}:${FOLDER}/"
if [[ -d tests-data ]]; then rsync -az --delete tests-data/ "${HOST}:${FOLDER}/tests-data/"; fi
ssh "$HOST" "FOLDER='$FOLDER' PORT='${PORT:-8787}' bash -s" <<'REMOTE'
set -e
cd ~/"$FOLDER"
mkdir -p data tests-data
chmod 700 data
# In a file, so that docker compose commands run by hand later use the same time zone, user and port.
printf 'PORT=%s\nAPP_USER=%s\nAPP_TZ=%s\n' "$PORT" "$(id -u):$(id -g)" "$(cat /etc/timezone 2>/dev/null || echo UTC)" > .env
docker compose up -d --build --wait --quiet-pull </dev/null
docker image prune -f --filter "label=com.docker.compose.project=$(basename "$FOLDER")" >/dev/null # only this app's replaced images
docker compose ps --format '{{.Name}} {{.Status}}'
REMOTE
