#!/usr/bin/env bash
# Public API checks. Credentials and responses stay in a private temporary directory.
set +x
set -euo pipefail
umask 077

usage() {
  cat <<'HELP'
Usage: bash scripts/public-smoke.sh --base URL [options]
  --base URL             API base including /api/v1, without a trailing slash
  --origin ORIGIN        Exact allowed front-end origin (default http://localhost:3000)
  --rawg                Also query the real RAWG integration (requires its server key)
  --write               Create synthetic records; requires explicit confirmation below
  --confirm-write URL   Noninteractive confirmation, must exactly match --base
  --avatar FILE         With --write, upload a local .png/.jpg/.jpeg/.webp image
  --help                Show this help

Default mode sends only GET/OPTIONS. It never reads .env or existing tokens.
Before any request, --write requires typing the exact base URL, or supplying
--confirm-write with that URL. Use only an environment you may modify.
Two synthetic accounts remain because the API has no account deletion route.
Created posts (and comments by cascade), games and follows are cleaned on success.
After failure, some synthetic records may remain. No real account is changed.
RAWG and avatar upload are opt-in real provider checks, not simulated checks.
Requires Bash, curl, jq and Node.js. Outputs contain only check names and statuses.
HELP
}

fail() { printf 'FAIL %s\n' "$1" >&2; exit 1; }
base='' origin='http://localhost:3000' confirm='' avatar='' write=false rawg=false
while (($#)); do
  case "$1" in
    --base|--origin|--confirm-write|--avatar)
      (($# >= 2)) || fail 'missing option value'
      case "$1" in
        --base) base=$2 ;;
        --origin) origin=$2 ;;
        --confirm-write) confirm=$2 ;;
        --avatar) avatar=$2 ;;
      esac
      shift 2 ;;
    --write) write=true; shift ;;
    --rawg) rawg=true; shift ;;
    --help|-h) usage; exit 0 ;;
    *) fail 'unknown option' ;;
  esac
done
for executable in curl jq node; do command -v "$executable" >/dev/null || fail "missing dependency: $executable"; done

# Reject credentials and alternative URL spellings before curl sees the URL.
node --input-type=module - "$base" "$origin" <<'JS' >/dev/null 2>&1 || fail 'invalid base URL or origin'
const [base, origin] = process.argv.slice(2);
const u = new URL(base), o = new URL(origin);
const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
if (u.username || u.password || u.search || u.hash || u.pathname !== '/api/v1' ||
    base !== u.origin + '/api/v1' || !['https:', 'http:'].includes(u.protocol) ||
    (u.protocol === 'http:' && !local) || origin !== o.origin ||
    !['https:', 'http:'].includes(o.protocol)) process.exit(1);
JS
if [[ -n $avatar && $write != true ]]; then fail '--avatar requires --write'; fi
if [[ -n $confirm && $write != true ]]; then fail '--confirm-write requires --write'; fi
if [[ $write == true ]]; then
  if [[ -z $confirm ]]; then
    [[ -t 0 ]] || fail 'write confirmation required before requests'
    printf 'Type the exact API base to authorize synthetic writes: ' >&2
    IFS= read -r confirm || fail 'write confirmation required'
  fi
  [[ $confirm == "$base" ]] || fail 'write confirmation does not match base'
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/spaw-smoke.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [[ -n $avatar ]]; then
  [[ -f $avatar && -r $avatar ]] || fail 'avatar file is not readable'
  case "${avatar,,}" in
    *.png) mime=image/png ;;
    *.jpg|*.jpeg) mime=image/jpeg ;;
    *.webp) mime=image/webp ;;
    *) fail 'avatar extension must be PNG, JPEG or WebP' ;;
  esac
  cp -- "$avatar" "$work/upload.bin"
fi
printf 'header = "Authorization: Bearer invalid-smoke-token"\n' > "$work/invalid.auth"

# call NAME METHOD PATH STATUS JQ_ASSERT [AUTH_FILE] [JSON_FILE|@avatar]
call() {
  local label=$1 method=$2 path=$3 expected=$4 assertion=$5
  local auth=${6:-} payload=${7:-} code
  local -a args=(-q --silent --show-error --connect-timeout 10 --max-time 60
    --max-redirs 0 --proto '=http,https' --request "$method"
    --output "$work/body" --dump-header "$work/headers" --write-out '%{http_code}')
  [[ -z $auth ]] || args+=(--config "$auth")
  if [[ $payload == @avatar ]]; then
    args+=(--form "photo=@$work/upload.bin;type=$mime")
  elif [[ -n $payload ]]; then
    args+=(--header 'Content-Type: application/json' --data-binary "@$payload")
  fi
  code=$(curl "${args[@]}" "$base$path" 2>"$work/curl-error") || fail "$label (connection or timeout)"
  [[ $code == "$expected" ]] || fail "$label (HTTP $code; expected $expected)"
  if [[ $assertion != - ]]; then
    jq -e "$assertion" "$work/body" >/dev/null 2>&1 || fail "$label (response contract)"
  fi
  printf 'PASS %s\n' "$label"
}

page='(.items|type)=="array" and .pagination.page==1 and .pagination.pageSize==1 and (.pagination.totalItems|type)=="number" and (.pagination.totalPages|type)=="number"'
uuid='type=="string" and test("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")'
call 'liveness' GET /health 200 '.status=="ok"'
call 'database readiness' GET /health/ready 200 '.status=="ok" and .database=="up"'
call 'public games pagination' GET '/games?page=1&pageSize=1' 200 "$page"
call 'public developers pagination' GET '/developers?page=1&pageSize=1' 200 "$page"
call 'public posts pagination' GET '/posts?page=1&pageSize=1' 200 "$page"
call 'missing JWT' GET /auth/me 401 '.statusCode==401 and .message=="Unauthorized"'
call 'invalid JWT' GET /auth/me 401 '.statusCode==401 and .message=="Unauthorized"' "$work/invalid.auth"
call 'invalid pagination' GET '/posts?page=0' 400 '.statusCode==400 and .message=="Bad Request"'
call 'unknown route' GET /smoke-route-does-not-exist 404 '.statusCode==404 and .message=="Not Found"'

# CORS headers, unlike status codes, establish whether browsers may read responses.
cors() {
  local label=$1 requested_origin=$2 preflight=$3 expected=$4 code
  local -a args=(-q --silent --show-error --connect-timeout 10 --max-time 60
    --max-redirs 0 --proto '=http,https' --header "Origin: $requested_origin"
    --output "$work/body" --dump-header "$work/headers" --write-out '%{http_code}')
  if [[ $preflight == true ]]; then
    args+=(--request OPTIONS --header 'Access-Control-Request-Method: PATCH'
      --header 'Access-Control-Request-Headers: authorization,content-type')
  fi
  code=$(curl "${args[@]}" "$base/health" 2>"$work/curl-error") || fail "$label (connection or timeout)"
  [[ $code == "$expected" ]] || fail "$label (HTTP $code)"
  node --input-type=module - "$work/headers" "$origin" "$preflight" "$label" <<'JS' >/dev/null 2>&1 || fail "$label (response headers)"
import { readFileSync } from 'node:fs';
const [file, origin, preflight, label] = process.argv.slice(2);
const headers = new Map();
for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
  const colon = line.indexOf(':');
  if (colon < 1) continue;
  const key = line.slice(0, colon).trim().toLowerCase();
  const values = headers.get(key) ?? [];
  values.push(line.slice(colon + 1).trim());
  headers.set(key, values);
}
const origins = headers.get('access-control-allow-origin') ?? [];
if (label === 'CORS denied origin') {
  if (origins.length) process.exit(1);
} else {
  if (origins.length !== 1 || origins[0] !== origin) process.exit(1);
  if (preflight === 'true') {
    const tokens = (name) => (headers.get(name) ?? [])
      .flatMap((value) => value.split(',').map((token) => token.trim()));
    if (!tokens('access-control-allow-methods').includes('PATCH')) process.exit(1);
    const allowedHeaders = tokens('access-control-allow-headers').map((token) => token.toLowerCase());
    if (!allowedHeaders.includes('authorization') || !allowedHeaders.includes('content-type')) process.exit(1);
  }
}
JS
  printf 'PASS %s\n' "$label"
}
cors 'CORS allowed origin' "$origin" false 200
cors 'CORS PATCH preflight' "$origin" true 204
cors 'CORS denied origin' 'https://spaw-smoke-denied.invalid' false 200
if [[ $rawg == true ]]; then
  call 'RAWG real provider search' GET '/games/search?q=minecraft' 200 '(.items|type)=="array" and all(.items[]; .source=="RAWG" and (.externalId|type)=="string" and .attributionUrl=="https://rawg.io/")'
else
  printf 'SKIP RAWG real provider search (--rawg)\n'
fi
if [[ $write != true ]]; then
  printf 'SKIP writes and avatar upload (--write; explicit environment confirmation)\n'
  exit 0
fi

# Generate fresh credentials directly into private files, never shell arguments.
node --input-type=module - "$work" <<'JS'
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const dir = process.argv[2];
for (const role of ['player', 'developer']) {
  const data = {name: `API Smoke ${role}`, email: `spaw-smoke-${randomUUID()}@example.invalid`, password: randomBytes(32).toString('hex')};
  writeFileSync(`${dir}/${role}.json`, JSON.stringify(data), {mode: 0o600});
}
JS
for account in player developer; do
  call "register synthetic $account" POST /auth/register 201 ".role==\"PLAYER\" and (.id | $uuid)" '' "$work/$account.json"
  jq -er .id "$work/body" > "$work/$account.id"
  jq 'del(.name)' "$work/$account.json" > "$work/login.json"
  call "login synthetic $account" POST /auth/login 200 '.tokenType=="Bearer" and .expiresIn==900 and (.accessToken|test("^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$"))' '' "$work/login.json"
  jq -r '"header = \"Authorization: Bearer \(.accessToken)\""' "$work/body" > "$work/$account.auth"
done
player="$work/player.auth" developer="$work/developer.auth"
printf '{}\n' > "$work/empty.json"
call 'authenticated identity' GET /auth/me 200 '.role=="PLAYER" and (.email|endswith("@example.invalid"))' "$player"
call 'create developer profile' POST /developers/profile 201 'has("bio") and has("websiteUrl")' "$developer" "$work/empty.json"
call 'current developer role' GET /auth/me 200 '.role=="DEVELOPER"' "$developer"
developer_id=$(cat "$work/developer.id")
call 'public developer detail' GET "/developers/$developer_id" 200 'has("followers") and (has("email")|not) and (has("passwordHash")|not)'

printf '{"name":"API Smoke Game","genre":"Puzzle","description":"Synthetic integration check"}\n' > "$work/game.json"
call 'create owned game' POST /games 201 "(.id | $uuid) and .name==\"API Smoke Game\"" "$developer" "$work/game.json"
game_id=$(jq -er .id "$work/body")
call 'owned games pagination' GET '/games/mine?page=1&pageSize=1' 200 "$page" "$developer"
printf '{"description":"Updated synthetic integration check"}\n' > "$work/game-edit.json"
call 'edit owned game' PATCH "/games/$game_id" 200 '.description=="Updated synthetic integration check"' "$developer" "$work/game-edit.json"
call 'reject player game edit' PATCH "/games/$game_id" 403 '.statusCode==403' "$player" "$work/game-edit.json"
call 'public game detail' GET "/games/$game_id" 200 '.name=="API Smoke Game"'

jq -n --arg game "$game_id" '{category:"UPDATE",title:"API Smoke Post",content:"Synthetic integration check",gameId:$game}' > "$work/post.json"
call 'create linked post' POST /posts 201 "(.id | $uuid) and .category==\"UPDATE\" and .genre==\"Puzzle\"" "$player" "$work/post.json"
post_id=$(jq -er .id "$work/body")
call 'game delete protected by post' DELETE "/games/$game_id" 409 '.statusCode==409' "$developer"
printf '{"content":"Updated synthetic publication"}\n' > "$work/post-edit.json"
call 'edit own post' PATCH "/posts/$post_id" 200 '.content=="Updated synthetic publication"' "$player" "$work/post-edit.json"
call 'reject other author edit' PATCH "/posts/$post_id" 403 '.statusCode==403' "$developer" "$work/post-edit.json"
call 'own posts pagination' GET '/posts/mine?page=1&pageSize=1' 200 "$page" "$player"
printf '{"content":"Synthetic smoke comment"}\n' > "$work/comment.json"
call 'create comment' POST "/posts/$post_id/comments" 201 "(.id | $uuid) and .content==\"Synthetic smoke comment\"" "$developer" "$work/comment.json"
comment_id=$(jq -er .id "$work/body")
call 'comments pagination' GET "/posts/$post_id/comments?page=1&pageSize=1" 200 "$page" "$player"
for target in "posts/$post_id" "comments/$comment_id"; do
  call 'like target' PUT "/$target/like" 200 '.liked==true and .likes==1' "$player"
  call 'idempotent like target' PUT "/$target/like" 200 '.liked==true and .likes==1' "$player"
  call 'read own like state' GET "/$target/like" 200 '.liked==true and .likes==1' "$player"
  call 'unlike target' DELETE "/$target/like" 200 '.liked==false and .likes==0' "$player"
done
call 'follow developer' PUT "/developers/$developer_id/follow" 200 '.following==true and .followers==1' "$player"
call 'idempotent follow developer' PUT "/developers/$developer_id/follow" 200 '.following==true and .followers==1' "$player"
call 'following pagination' GET '/developers/me/following?page=1&pageSize=1' 200 "$page" "$player"
call 'followers pagination' GET "/developers/$developer_id/followers?page=1&pageSize=1" 200 "$page" "$player"
call 'unfollow developer' DELETE "/developers/$developer_id/follow" 200 '.following==false and .followers==0' "$player"
call 'read personal avatar' GET /users/me/avatar 200 'has("avatarUrl") and .avatarUrl==null' "$player"
if [[ -n $avatar ]]; then
  call 'Cloudinary real avatar upload' PUT /users/me/avatar 200 '(.avatarUrl|type)=="string" and (.avatarUrl|startswith("https://res.cloudinary.com/"))' "$player" @avatar
else
  printf 'SKIP Cloudinary real avatar upload (--avatar FILE)\n'
fi
call 'remove personal avatar' DELETE /users/me/avatar 200 'has("avatarUrl") and .avatarUrl==null' "$player"
call 'delete own post and cascade comments' DELETE "/posts/$post_id" 204 - "$player"
call 'post removed' GET "/posts/$post_id" 404 '.statusCode==404'
call 'comment removed by cascade' GET "/comments/$comment_id/like" 404 '.statusCode==404'
call 'delete own game' DELETE "/games/$game_id" 204 - "$developer"
printf 'PASS write checks completed; two synthetic accounts remain\n'
