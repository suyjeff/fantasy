#!/usr/bin/env bash
# Publishes out/ to Cloudflare Pages (project ff-sujeff). Run by the workflows after `npm run build`.
#
#   scripts/cf-pages.sh production   deploy.yml: create the project if it is missing, deploy main, attach ff.sujeff.com
#                                    (retrying its validation until the DNS points here), then check the served page is
#                                    this build and /assets is cached for good
#   scripts/cf-pages.sh preview pr-N checks.yml (its preview job): deploy a pull request to pr-N.<project>.pages.dev, once
#                                    the project exists
#
# Needs CLOUDFLARE_API_TOKEN (Pages edit) and CLOUDFLARE_ACCOUNT_ID.
set -euo pipefail

PROJECT=ff-sujeff
DOMAIN=ff.sujeff.com
WRANGLER=wrangler@4.155.0 # the version workers/grades pins
MODE=${1:?usage: cf-pages.sh production | preview <branch>}
: "${CLOUDFLARE_API_TOKEN:?}" "${CLOUDFLARE_ACCOUNT_ID:?}"

BODY=$(mktemp)
# api METHOD PATH [JSON]: the response body lands in $BODY, the HTTP status is printed.
api() {
  local args=(-sS --connect-timeout 10 --max-time 60 -X "$1" -o "$BODY" -w '%{http_code}' -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN")
  [ $# -ge 3 ] && args+=(-H 'Content-Type: application/json' --data "$3")
  curl "${args[@]}" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects$2"
}
fail() { echo "::error title=Cloudflare Pages::$1"; jq -c '.errors' "$BODY" 2>/dev/null || true; exit 1; }
summary() { [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "$1" >> "$GITHUB_STEP_SUMMARY"; echo "$1"; }
deploy() {
  npx --yes "$WRANGLER" pages deploy out --project-name "$PROJECT" --branch "$1" \
    --commit-hash "${GITHUB_SHA:-$(git rev-parse HEAD)}" --commit-dirty=true
}

code=$(api GET "/$PROJECT")
if [ "$MODE" = preview ]; then
  BRANCH=${2:?usage: cf-pages.sh preview <branch>}
  if [ "$code" = 404 ]; then echo "::notice::No Pages project yet (main creates it); no preview."; exit 0; fi
  [ "$code" = 200 ] || fail "reading the project: HTTP $code"
  SUB=$(jq -r .result.subdomain "$BODY")
  deploy "$BRANCH"
  summary "Preview: https://$BRANCH.$SUB/?asgm=mock"
  exit 0
fi
[ "$MODE" = production ] || fail "unknown mode $MODE"

if [ "$code" = 404 ]; then
  code=$(api POST "" "{\"name\":\"$PROJECT\",\"production_branch\":\"main\"}")
  [ "$code" = 200 ] || fail "creating the project: HTTP $code"
  echo "Created Pages project $PROJECT"
elif [ "$code" != 200 ]; then
  fail "reading the project: HTTP $code"
fi
SUB=$(jq -r .result.subdomain "$BODY")
deploy main

# The custom domain goes active once ff.sujeff.com's CNAME points at $SUB. Until then each deploy asks Pages to check
# again; a domain problem never fails the deploy.
code=$(api GET "/$PROJECT/domains/$DOMAIN")
if [ "$code" = 404 ]; then
  code=$(api POST "/$PROJECT/domains" "{\"name\":\"$DOMAIN\"}")
elif [ "$code" = 200 ] && [ "$(jq -r .result.status "$BODY")" != active ]; then
  code=$(api PATCH "/$PROJECT/domains/$DOMAIN" '{}')
fi
status=$(jq -r '.result.status // empty' "$BODY")
[ "$code" = 200 ] || echo "::warning title=Cloudflare Pages::$DOMAIN: HTTP $code $(jq -c .errors "$BODY")"
summary "Cloudflare Pages: https://$SUB · $DOMAIN ${status:-unknown}"

# The deploy is live when the served page carries this build's version, and /assets says immutable.
want=$(grep -o '<meta name="ff-version" content="[^"]*"' out/index.html)
for i in $(seq 1 30); do # a new project's pages.dev name can take a few minutes to resolve
  page=$(curl -sf --connect-timeout 10 --max-time 30 "https://$SUB/?cf=${GITHUB_RUN_ID:-local}-$i" || true)
  grep -qF "$want" <<<"$page" && break
  [ "$i" = 30 ] && fail "https://$SUB/ is not serving this build ($want)"
  sleep 10
done
asset=$(grep -o 'src="/assets/[^"]*\.js"' out/index.html | head -1 | cut -d'"' -f2)
head=$(curl -sfI --connect-timeout 10 --max-time 30 "https://$SUB$asset" || true)
grep -qi '^cache-control:.*immutable' <<<"$head" || fail "$asset is not served immutable"
echo "https://$SUB serves this build; $asset is immutable"
