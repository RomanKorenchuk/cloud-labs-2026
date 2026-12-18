#!/usr/bin/env bash
set -eu
if docker compose version >/dev/null 2>&1; then
  engine=(docker compose)
elif command -v docker-compose >/dev/null; then
  engine=(docker-compose)
elif [ -x ../../work/bin/docker-compose-linux-x86_64 ]; then
  engine=(../../work/bin/docker-compose-linux-x86_64)
else
  echo 'Docker Compose is required.'
  exit 1
fi
compose=("${engine[@]}" -p shelfir32 -f compose.yaml -f compose.iot.yaml)
"${compose[@]}" up -d --build --wait api receiver
for i in {1..20}; do
  if curl -fsS http://127.0.0.1:8080/health >/dev/null && curl -fsS http://127.0.0.1:8090/health >/dev/null; then break; fi
  sleep 1
done
node.exe --env-file=.env scripts/demo.mjs
echo 'Books: http://127.0.0.1:8080/books?cache=off'
echo 'Sensor queue: http://127.0.0.1:8090/health'
read -rp 'Press ENTER to stop the lab containers and keep the database. ' || true
"${compose[@]}" stop
