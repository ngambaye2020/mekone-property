#!/usr/bin/env bash
# Shared by the other scripts.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT="mekone-property"
export AWS_REGION="us-east-2" AWS_DEFAULT_REGION="us-east-2" AWS_PAGER="" TF_IN_AUTOMATION=1
APP="$ROOT/infra/terraform/app"

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }
need() { for tool in "$@"; do command -v "$tool" >/dev/null || die "Install $tool first."; done; }

check_stage() {
  case "${1:-}" in
    dev | prod) STAGE="$1" ;;
    *) die "Say which stage: dev or prod. Example: $0 dev" ;;
  esac
}

use_account() {
  ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)" || die "Sign in to AWS first, for example with: aws sso login"
  STATE_BUCKET="$PROJECT-tfstate-$ACCOUNT_ID"
  BOUNDARY_ARN="arn:aws:iam::$ACCOUNT_ID:policy/$PROJECT-boundary-${STAGE:-dev}"
}

# Also sets VARS. (No mapfile, because macOS ships an old bash.)
init_app() {
  # shellcheck disable=SC2034
  VARS=("-var-file=environments/$STAGE.tfvars" "-var=permissions_boundary_arn=$BOUNDARY_ARN")
  terraform -chdir="$APP" init -input=false -reconfigure \
    -backend-config="bucket=$STATE_BUCKET" -backend-config="key=$STAGE/terraform.tfstate"
}

output() { terraform -chdir="$APP" output -raw "$1"; }
