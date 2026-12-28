#!/bin/zsh
# ./deploy.sh <ssh-host> [folder]   Copy the app to a Linux machine and run it as a systemd user service.
# Never touches data/ on the server, where the event log lives.
set -e
if [[ -z $1 ]]; then echo "usage: ./deploy.sh <ssh-host> [folder]" >&2; exit 1; fi
HOST=$1 FOLDER=${2:-toeic-practice}
cd "${0:A:h}"
rsync -az --delete --exclude data --exclude test --exclude .git --exclude .DS_Store ./ "${HOST}:${FOLDER}/"
ssh "$HOST" "FOLDER='$FOLDER' bash -s" <<'REMOTE'
set -e
mkdir -p ~/"$FOLDER"/data ~/.config/systemd/user
chmod 700 ~/"$FOLDER"/data
cat > ~/.config/systemd/user/toeic-practice.service <<UNIT
[Unit]
Description=TOEIC reading practice
[Service]
ExecStart=$(command -v node) %h/$FOLDER/server.js
Restart=always
RestartSec=3
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable toeic-practice >/dev/null 2>&1
systemctl --user restart toeic-practice
for _ in $(seq 20); do curl -sf -o /dev/null http://127.0.0.1:8787/ && break; sleep 0.5; done
systemctl --user is-active toeic-practice
REMOTE
