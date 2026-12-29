#!/usr/bin/env bash
# Deletes a stage and ALL of its data: leases, photos, ledger and user accounts.
#   scripts/teardown.sh dev|prod
#   scripts/teardown.sh bootstrap    after both stages are gone: removes the deploy roles and the state bucket
source "$(dirname "$0")/lib.sh"
need aws terraform
TARGET="${1:-}"

if [[ "$TARGET" == bootstrap ]]; then
  use_account
  BOOT="$ROOT/infra/terraform/bootstrap"
  for STAGE in dev prod; do
    init_app >/dev/null
    [[ -z "$(terraform -chdir="$APP" state list 2>/dev/null)" ]] || die "$STAGE still exists. Run scripts/teardown.sh $STAGE first."
  done
  read -r -p "Remove the deploy roles and the state bucket $STATE_BUCKET? Type bootstrap to continue: " answer
  [[ "$answer" == bootstrap ]] || die "Stopped. Nothing was deleted."
  terraform -chdir="$BOOT" init -input=false -reconfigure -backend-config="bucket=$STATE_BUCKET"
  terraform -chdir="$BOOT" destroy -auto-approve -var "state_bucket=$STATE_BUCKET" -var "github_subject_prefix=repo:x@1/x@1"
  say "Emptying the state bucket"
  while :; do
    BATCH="$(aws s3api list-object-versions --bucket "$STATE_BUCKET" --max-items 500 --output json \
      --query '{Objects: [Versions, DeleteMarkers][] | [?Key].{Key: Key, VersionId: VersionId}}')"
    grep -q '"Key"' <<<"$BATCH" || break
    aws s3api delete-objects --bucket "$STATE_BUCKET" --delete "$BATCH" >/dev/null
  done
  aws s3api delete-bucket --bucket "$STATE_BUCKET"
  say "Done. The GitHub identity provider stays, because other projects in this account may use it."
  exit 0
fi

check_stage "$TARGET"
use_account
echo "This deletes $PROJECT-$STAGE in account $ACCOUNT_ID, with every lease, photo, ledger entry and user account."
echo "It can't be undone. Rental records often have to be kept for years, so export what you need first."
read -r -p "Type $PROJECT-$STAGE to continue: " answer
[[ "$answer" == "$PROJECT-$STAGE" ]] || die "Stopped. Nothing was deleted."

mkdir -p "$ROOT"/apps/api/dist/{graphql,webhook,workflow,jobs}
for f in graphql webhook workflow jobs; do [[ -e "$ROOT/apps/api/dist/$f/index.mjs" ]] || echo '//' >"$ROOT/apps/api/dist/$f/index.mjs"; done
init_app
if [[ "$STAGE" == prod ]]; then
  say "Turning off deletion protection"
  terraform -chdir="$APP" apply -input=false -auto-approve "${VARS[@]}" -var allow_destroy=true \
    -target=aws_dynamodb_table.main -target=aws_cognito_user_pool.main -target=aws_s3_bucket.files
fi
terraform -chdir="$APP" destroy -input=false -auto-approve "${VARS[@]}" -var allow_destroy=true
for name in secret-key webhook-secret; do
  aws ssm delete-parameter --name "/$PROJECT-$STAGE/stripe/$name" 2>/dev/null || true
done
say "$STAGE is gone."
