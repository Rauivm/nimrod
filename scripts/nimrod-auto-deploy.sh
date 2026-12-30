#!/usr/bin/env bash
# Pull a verified hub release. Never pulls or modifies the live Git checkout.
set -Eeuo pipefail
umask 077

REPO='Rauivm/nimrod'
BRANCH='sprint-5-taverna'
ROOT="${NIMROD_ROOT:-/opt/nimrod}"
STATE="${NIMROD_DEPLOY_STATE:-$HOME/.local/state/nimrod/auto-deploy}"
BASE="$ROOT/docker-compose.yml"
CHECK=0
RETRY=0
case "${1:-}" in
  '') ;;
  --check) CHECK=1 ;;
  --retry) RETRY=1 ;;
  *) echo 'Usage: nimrod-auto-deploy [--check|--retry]' >&2; exit 2 ;;
esac
[[ -f "$BASE" && -f "$ROOT/.env" ]] || { echo 'Missing installed Compose configuration; stopping.' >&2; exit 1; }
for c in curl python3 docker flock sha256sum; do command -v "$c" >/dev/null || { echo "Missing $c"; exit 1; }; done
mkdir -p "$STATE/releases"
exec 9>"$STATE/deploy.lock"
flock -n 9 || { echo 'Another deployment is running; skipping.'; exit 0; }
dc() { docker compose --project-directory "$ROOT" --env-file "$ROOT/.env" -f "$BASE" "$@"; }
log() { printf '%s %s\n' "$(date -Is)" "$*"; }
within_deploy_window() {
  # Brasília local time; never catch up after a missed 04:00 window.
  [[ "$(TZ=America/Sao_Paulo date +%H)" == 04 ]]
}
if [[ "$CHECK" == 0 ]] && ! within_deploy_window; then
  log 'Outside the 04:00 Brasília deployment window; no changes made.'
  exit 0
fi
api() { curl --silent --show-error --fail --retry 2 --connect-timeout 15 --max-time 60 --proto '=https' "https://api.github.com/repos/$REPO/$1"; }
head_sha() { api "git/ref/heads/$BRANCH" | python3 -c 'import json,sys,re; s=json.load(sys.stdin)["object"]["sha"]; assert re.fullmatch("[0-9a-f]{40}",s); print(s)'; }
sql() { dc exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"' _ "$1"; }
active_count() { sql 'SELECT count(*) FROM session_contexts WHERE released_at IS NULL;'; }
check_no_game() {
  local active recent
  active="$(active_count)" || { log 'Cannot establish session state; deployment deferred.'; return 1; }
  recent="$(sql "SELECT count(*) FROM session_events WHERE occurred_at > now() - interval '2 minutes';")" || return 1
  [[ "$active" == 0 && "$recent" == 0 ]] || { log "Active table or recent events ($active / $recent); deployment postponed."; return 1; }
}

sha="$(head_sha)" || { log 'Could not read trusted release branch.'; exit 1; }
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || exit 1
short="${sha:0:12}"
tag="nimrod-auto-$sha"
be="nimrod-backend:git-$short"
fe="nimrod-frontend:git-$short"
backend_container="$(dc ps -q backend)"
frontend_container="$(dc ps -q frontend)"
[[ -n "$backend_container" && -n "$frontend_container" ]] || { log 'Existing production containers not found; refusing first-time installation.'; exit 1; }
be_running="$(docker inspect --format '{{.State.Running}}' "$backend_container")"
fe_running="$(docker inspect --format '{{.State.Running}}' "$frontend_container")"
[[ "$be_running" == true && "$fe_running" == true ]] || { log 'Current service is not running; automatic deployment deferred.'; exit 1; }

if [[ -f "$STATE/last-success" && "$(cat "$STATE/last-success")" == "$sha" ]]; then
  running_revision="$(docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$backend_container")"
  front_revision="$(docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$frontend_container")"
  if [[ "$running_revision" == "$sha" && "$front_revision" == "$sha" ]]; then
    log "Already deployed: $short"; exit 0
  fi
  log 'Saved revision differs from running containers; manual review required.'; exit 1
fi
if [[ "$RETRY" == 0 && -f "$STATE/failed-revision" && "$(cat "$STATE/failed-revision")" == "$sha" ]]; then
  log "Revision $short previously failed. Await a new verified release or operator --retry."; exit 0
fi

attempt="$(mktemp -d "$STATE/releases/$short-XXXXXXXX")"
meta="$attempt/release.json"
http="$(curl --silent --show-error --retry 2 --connect-timeout 15 --max-time 60 --proto '=https' -o "$meta" -w '%{http_code}' "https://api.github.com/repos/$REPO/releases/tags/$tag")" || exit 1
if [[ "$http" == 404 ]]; then log "Waiting for CI release $short."; rm -f -- "$meta"; rmdir -- "$attempt"; exit 0; fi
[[ "$http" == 200 ]] || { log "GitHub release lookup returned HTTP $http"; exit 1; }

# Validate the tag and assets. Only download fixed names from this exact repo/tag.
python3 - "$meta" "$tag" "$REPO" <<'PY'
import json,sys
data=json.load(open(sys.argv[1])); tag,repo=sys.argv[2:]
assert data["tag_name"] == tag and not data["draft"] and not data["prerelease"]
expected={name:f"https://github.com/{repo}/releases/download/{tag}/{name}" for name in ("manifest.json","nimrod-images.tar.gz")}
assets={a["name"]:a["browser_download_url"] for a in data["assets"] if a["state"]=="uploaded"}
for name,url in expected.items(): assert assets.get(name,"").lower()==url.lower(),name
PY
log "Verified release available: $short"
if ! check_no_game; then rm -f -- "$meta"; rmdir -- "$attempt"; exit 0; fi
if [[ "$CHECK" == 1 ]]; then log 'Preflight OK; no service or database changed.'; rm -f -- "$meta"; rmdir -- "$attempt"; exit 0; fi

# Keep enough free disk for images, rollback and backups. Never prune other containers.
available="$(df -Pk "$STATE" | awk 'NR==2{print $4}')"
[[ "$available" =~ ^[0-9]+$ && "$available" -ge 5242880 ]] || { log 'Less than 5 GiB free; deployment postponed.'; exit 1; }
download() { curl --fail --silent --show-error --location --retry 2 --connect-timeout 15 --proto '=https' --proto-redir '=https' "https://github.com/$REPO/releases/download/$tag/$1" -o "$attempt/$1.part" && mv -- "$attempt/$1.part" "$attempt/$1"; }
download manifest.json
readarray -t manifest < <(python3 - "$attempt/manifest.json" "$sha" "$BRANCH" <<'PY'
import json,sys,re
m=json.load(open(sys.argv[1]))
assert m["revision"]==sys.argv[2] and m["branch"]==sys.argv[3]
assert m["architecture"]=="linux/amd64" and m["archive"]=="nimrod-images.tar.gz"
assert re.fullmatch("[0-9a-f]{64}",m["archiveSha256"])
for k in ("backendImageId","frontendImageId"): assert re.fullmatch("sha256:[0-9a-f]{64}",m[k])
print(m["archiveSha256"]);print(m["backendImageId"]);print(m["frontendImageId"])
PY
)
[[ "${#manifest[@]}" == 3 ]] || { log 'Invalid release manifest.'; exit 1; }
download nimrod-images.tar.gz
[[ "$(sha256sum "$attempt/nimrod-images.tar.gz" | cut -d' ' -f1)" == "${manifest[0]}" ]] || { log 'Image archive hash mismatch.'; exit 1; }
docker load -i "$attempt/nimrod-images.tar.gz"
[[ "$(docker image inspect --format '{{.Id}}' "$be")" == "${manifest[1]}" ]] || exit 1
[[ "$(docker image inspect --format '{{.Id}}' "$fe")" == "${manifest[2]}" ]] || exit 1
for image in "$be" "$fe"; do
  [[ "$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$image")" == "$sha" ]] || exit 1
done

# Migration policy: unknown schema changes require explicit human review.
docker run --rm --network none --entrypoint sh "$be" -c 'for path in /app/migrations/*.sql; do basename "$path"; done' | LC_ALL=C sort -u > "$attempt/candidate-migrations.txt"
sql 'SELECT filename FROM _migrations ORDER BY filename;' | LC_ALL=C sort -u > "$attempt/applied-migrations.txt"
if ! cmp -s "$attempt/candidate-migrations.txt" "$attempt/applied-migrations.txt"; then
  log "Migration set differs; manual migration review is required. $(comm -3 "$attempt/candidate-migrations.txt" "$attempt/applied-migrations.txt" | wc -l) differing filenames."
  rm -f -- "$attempt/nimrod-images.tar.gz"
  printf '%s\n' "$sha" > "$STATE/failed-revision"
  exit 1
fi

# Re-check after download; no changes to a live game or a superseded revision.
[[ "$(head_sha)" == "$sha" ]] || { log 'Release superseded; skipping.'; rm -f -- "$attempt/nimrod-images.tar.gz"; exit 0; }
if ! check_no_game; then rm -f -- "$attempt/nimrod-images.tar.gz"; exit 0; fi
old_be="$(docker inspect --format '{{.Image}}' "$backend_container")"
old_fe="$(docker inspect --format '{{.Image}}' "$frontend_container")"
stamp="$(date -u +%Y%m%d%H%M%S)-$short"
rb_be="nimrod-backend:rollback-$stamp"
rb_fe="nimrod-frontend:rollback-$stamp"
docker tag "$old_be" "$rb_be"
docker tag "$old_fe" "$rb_fe"
printf 'services:\n  backend:\n    image: %s\n  frontend:\n    image: %s\n' "$be" "$fe" > "$attempt/compose.release.yml"
printf 'services:\n  backend:\n    image: %s\n  frontend:\n    image: %s\n' "$rb_be" "$rb_fe" > "$attempt/compose.rollback.yml"
dcr() { local file="$1"; shift; docker compose --project-directory "$ROOT" --env-file "$ROOT/.env" -f "$BASE" -f "$file" "$@"; }

# Only a validated backup; never restore it automatically over newer player data.
dc exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$attempt/database-before.dump"
[[ -s "$attempt/database-before.dump" ]] || exit 1
dc exec -T db pg_restore -l < "$attempt/database-before.dump" > "$attempt/database-before.contents"
[[ -s "$attempt/database-before.contents" ]] || exit 1
if ! check_no_game; then rm -f -- "$attempt/nimrod-images.tar.gz"; exit 0; fi
if ! within_deploy_window; then log '04:00 window ended before restart; deferred.'; rm -f -- "$attempt/nimrod-images.tar.gz"; exit 0; fi

verify() {
  local expected_backend="$1" expected_frontend="$2" actual_backend actual_frontend
  actual_backend="$(docker inspect --format '{{.Image}}' "$(dc ps -q backend)")" || return 1
  actual_frontend="$(docker inspect --format '{{.Image}}' "$(dc ps -q frontend)")" || return 1
  [[ "$actual_backend" == "$expected_backend" && "$actual_frontend" == "$expected_frontend" ]] || return 1
  # DNS cache in the existing proxy needs a reload after backend/frontend recreation.
  dc exec -T nginx nginx -t || return 1
  dc exec -T nginx nginx -s reload || return 1
  for n in $(seq 1 48); do
    if curl -fsS --max-time 5 http://127.0.0.1:8081/api/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"' 2>/dev/null; then
      break
    fi
    [[ "$n" != 48 ]] || return 1
    sleep 5
  done
  [[ "$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' http://127.0.0.1:8081/api/me)" == 401 ]] || return 1
  curl -fsS --max-time 15 http://127.0.0.1:8081/ > "$attempt/verified-index.html" || return 1
  local asset
  asset="$(python3 - "$attempt/verified-index.html" <<'PY'
import sys,re
s=open(sys.argv[1],encoding='utf-8').read()
m=re.search(r'src=["\'](/assets/[^"\']+\.js)["\']',s)
assert m
print(m.group(1))
PY
)" || return 1
  curl -fsS --max-time 20 "http://127.0.0.1:8081$asset" -o /dev/null || return 1
}
started=0
finished=0
rollback() {
  log "Release failed. Restoring old backend/frontend images without restoring the database."
  printf '%s\n' "$sha" > "$STATE/failed-revision"
  dcr "$attempt/compose.rollback.yml" up -d --no-build --no-deps --force-recreate backend frontend &&
  verify "$old_be" "$old_fe" || { log 'ROLLBACK COULD NOT BE VERIFIED: administrator attention needed.'; return 1; }
  log 'Previous release restored and verified.'
}
on_exit() {
  local rc=$?
  if [[ "$started" == 1 && "$finished" == 0 ]]; then rollback || true; fi
  exit "$rc"
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if ! within_deploy_window; then log '04:00 window ended; deferred.'; exit 0; fi
started=1
dcr "$attempt/compose.release.yml" up -d --no-build --no-deps --force-recreate backend frontend
verify "${manifest[1]}" "${manifest[2]}"
finished=1
printf '%s\n' "$sha" > "$STATE/last-success.tmp"
mv -- "$STATE/last-success.tmp" "$STATE/last-success"
printf '%s\n' "$attempt/compose.release.yml" > "$STATE/last-compose.tmp"
mv -- "$STATE/last-compose.tmp" "$STATE/last-compose"
rm -f -- "$STATE/failed-revision" "$attempt/nimrod-images.tar.gz"
log "Published and verified: $short"
