#!/usr/bin/env bash
# Starts the local Postgres the app needs, waiting until it actually accepts
# connections rather than just reporting "started".
#
#   pnpm db:up      start it (starts Docker Desktop first if needed)
#   pnpm db:down    stop it, keeping the data
#   pnpm db:logs    tail it
#   pnpm db:reset   destroy the volume and re-migrate from scratch
set -euo pipefail
cd "$(dirname "$0")/.."

start_docker() {
  if docker info >/dev/null 2>&1; then return 0; fi

  if [[ "$(uname)" == "Darwin" ]]; then
    echo "Docker is not running. Starting Docker Desktop…"
    open -a Docker
  else
    echo "Docker is not running. Start it, then re-run this." >&2
    exit 1
  fi

  # Desktop takes a while to hand over a usable daemon.
  for _ in $(seq 1 60); do
    if docker info >/dev/null 2>&1; then echo "Docker is up."; return 0; fi
    sleep 2
  done
  echo "Docker did not start within two minutes." >&2
  exit 1
}

wait_healthy() {
  # `up -d` returns as soon as the container starts, which is well before
  # Postgres is accepting connections. The healthcheck is the real signal.
  for _ in $(seq 1 45); do
    if docker compose exec -T db pg_isready -U myinsta -d myinsta >/dev/null 2>&1; then
      echo "Postgres is accepting connections on localhost:5433."
      return 0
    fi
    sleep 1
  done
  echo "Postgres did not become ready. Try: pnpm db:logs" >&2
  exit 1
}

case "${1:-up}" in
  up)
    start_docker
    docker compose up -d
    wait_healthy
    ;;
  down)
    docker compose stop
    echo "Stopped. Data is kept; 'pnpm db:up' brings it back."
    ;;
  logs)
    docker compose logs -f db
    ;;
  reset)
    echo "This destroys every row in the local database."
    read -r -p "Type 'reset' to confirm: " reply
    [[ "$reply" == "reset" ]] || { echo "Cancelled."; exit 1; }
    docker compose down -v
    start_docker
    docker compose up -d
    wait_healthy
    pnpm db:migrate
    echo "Reset and migrated. Run 'pnpm db:seed' for sample data."
    ;;
  *)
    echo "Usage: $0 {up|down|logs|reset}" >&2
    exit 1
    ;;
esac
