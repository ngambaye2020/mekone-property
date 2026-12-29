#!/usr/bin/env bash
# Prepares an AWS account and the GitHub repository. Run it once. It is safe to run again.
#   scripts/setup.sh [owner/repo]
source "$(dirname "$0")/lib.sh"
need aws terraform curl node
use_account
REPO="${1:-ngambaye2020/mekone-property}"
BOOT="$ROOT/infra/terraform/bootstrap"

say "AWS account $ACCOUNT_ID, region $AWS_REGION, repository $REPO"
if [[ -t 0 ]]; then
  read -r -p "Continue? [y/N] " answer
  [[ "$answer" == [yY] ]] || die "Stopped. Nothing was changed."
fi

say "Creating the Terraform state bucket"
if ! aws s3api head-bucket --bucket "$STATE_BUCKET" 2>/dev/null; then
  aws s3api create-bucket --bucket "$STATE_BUCKET" --create-bucket-configuration "LocationConstraint=$AWS_REGION" >/dev/null
fi
aws s3api put-bucket-versioning --bucket "$STATE_BUCKET" --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket "$STATE_BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

say "Checking the GitHub identity provider"
PROVIDER="arn:aws:iam::$ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
if ! aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$PROVIDER" >/dev/null 2>&1; then
  aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com >/dev/null
fi

# GitHub's tokens carry the permanent ids of the owner and the repository.
# shellcheck disable=SC2016
SUBJECT="$(curl -fsSL "https://api.github.com/repos/$REPO" | node -e '
  const r = JSON.parse(require("fs").readFileSync(0, "utf8"));
  process.stdout.write(`repo:${r.owner.login}@${r.owner.id}/${r.name}@${r.id}`);
')" || die "Could not read $REPO from GitHub. Check the name, and that the repository is public."

say "Creating the deploy roles for $SUBJECT"
terraform -chdir="$BOOT" init -input=false -reconfigure -backend-config="bucket=$STATE_BUCKET"
terraform -chdir="$BOOT" apply -input=false -auto-approve \
  -var "state_bucket=$STATE_BUCKET" -var "github_subject_prefix=$SUBJECT"

if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  say "Setting up the dev and prod environments on GitHub"
  ME="$(gh api user --jq .id)"
  for stage in dev prod; do
    reviewers='[]'
    [[ "$stage" == prod ]] && reviewers="[{\"type\":\"User\",\"id\":$ME}]"
    printf '{"reviewers":%s,"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' "$reviewers" |
      gh api -X PUT "repos/$REPO/environments/$stage" --input - >/dev/null
    # Only the main branch can deploy. This fails harmlessly when the rule already exists.
    gh api -X POST "repos/$REPO/environments/$stage/deployment-branch-policies" -f name=main >/dev/null 2>&1 || true
  done
  gh variable set AWS_ACCOUNT_ID --repo "$REPO" --body "$ACCOUNT_ID"
  say "Done. Push to main to deploy dev. Prod stays off until you set the repository variable DEPLOY_PROD to true."
else
  cat <<EOF

Done with AWS. The GitHub CLI (gh) isn't signed in, so do this on github.com, in the repository settings:
  1. Environments: create "dev" and "prod". Limit both to the main branch. Add yourself as a required reviewer on prod.
  2. Secrets and variables, Actions, Variables: add AWS_ACCOUNT_ID = $ACCOUNT_ID
Then push to main to deploy dev. Or deploy from here with: scripts/deploy.sh dev
EOF
fi
