#!/usr/bin/env bash
# Builds and deploys one stage. GitHub Actions runs the same script.
#   scripts/deploy.sh dev|prod
source "$(dirname "$0")/lib.sh"
check_stage "${1:-}"
need aws terraform npm curl
use_account

if [[ "$STAGE" == prod && -z "${CI:-}" ]]; then
  read -r -p "Deploy to PROD in account $ACCOUNT_ID? Type prod to continue: " answer
  [[ "$answer" == prod ]] || die "Stopped. Nothing was changed."
fi

say "Building"
(cd "$ROOT" && npm run build)

say "Planning $STAGE"
init_app
terraform -chdir="$APP" plan -input=false "${VARS[@]}" -out=deploy.tfplan
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  { echo "### Terraform plan for $STAGE"; terraform -chdir="$APP" show -no-color deploy.tfplan | grep -E '^(Plan:|No changes)' || true; } >>"$GITHUB_STEP_SUMMARY"
fi

say "Applying $STAGE"
terraform -chdir="$APP" apply -input=false deploy.tfplan
rm -f "$APP/deploy.tfplan"

say "Uploading the site"
BUCKET="s3://$(output web_bucket)"
DIST="$ROOT/apps/web/dist"
CONFIG="$(mktemp)"
trap 'rm -f "$CONFIG"' EXIT
output web_config >"$CONFIG"
# Files in assets/ have a hash in their name, so browsers can keep them forever. Old ones stay for open tabs.
aws s3 sync "$DIST/assets" "$BUCKET/assets" --cache-control "public,max-age=31536000,immutable" --only-show-errors
aws s3 sync "$DIST" "$BUCKET" --exclude "assets/*" --exclude config.json --cache-control no-cache --only-show-errors
aws s3 cp "$CONFIG" "$BUCKET/config.json" --cache-control no-cache --content-type application/json --only-show-errors
aws cloudfront create-invalidation --distribution-id "$(output distribution_id)" --paths '/*' >/dev/null

say "Checking the site"
URL="$(output site_url)"
HOME_PAGE="$(curl -fsS --retry 10 --retry-delay 6 --retry-all-errors "$URL/")" || true
[[ "$HOME_PAGE" == *'id="root"'* ]] || die "The site did not load at $URL"
ANSWER="$(curl -fsS --retry 5 --retry-delay 6 --retry-all-errors "$URL/graphql" -H 'content-type: application/json' \
  -d '{"query":"{ availableUnits { id } }"}')" || true
[[ "$ANSWER" == *'"availableUnits"'* ]] || die "The API did not answer at $URL/graphql"
say "$STAGE is live at $URL"
