#!/usr/bin/env bash
# Saves Stripe TEST keys as encrypted parameters. They never touch the repository or the Terraform state.
#   scripts/set-stripe-keys.sh dev|prod
source "$(dirname "$0")/lib.sh"
check_stage "${1:-}"
need aws
use_account
read -r -s -p "Stripe test secret key (sk_test_…): " KEY; echo
[[ "$KEY" == sk_test_* || "$KEY" == rk_test_* ]] || die "That isn't a test key. This project refuses live keys."
read -r -s -p "Webhook signing secret (whsec_…): " HOOK; echo
[[ "$HOOK" == whsec_* ]] || die "That isn't a webhook signing secret."

# The values go in through a private file, so they don't show up in the process list.
umask 077
FILE="$(mktemp)"
trap 'rm -f "$FILE"' EXIT
save() {
  printf '{"Name":"/%s-%s/stripe/%s","Value":"%s","Type":"SecureString","Overwrite":true}' "$PROJECT" "$STAGE" "$1" "$2" >"$FILE"
  aws ssm put-parameter --cli-input-json "file://$FILE" >/dev/null
}
save secret-key "$KEY"
save webhook-secret "$HOOK"
say "Saved. Set payment_provider = \"stripe\" in infra/terraform/app/environments/$STAGE.tfvars and deploy."
