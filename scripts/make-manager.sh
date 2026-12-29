#!/usr/bin/env bash
# Gives someone manager access. They must create an account on the site first, then sign in again afterwards.
#   scripts/make-manager.sh dev|prod person@example.com
source "$(dirname "$0")/lib.sh"
check_stage "${1:-}"
EMAIL="${2:-}"
[[ -n "$EMAIL" ]] || die "Say who: $0 $STAGE person@example.com"
need aws terraform
use_account
init_app >/dev/null
aws cognito-idp admin-add-user-to-group --user-pool-id "$(output user_pool_id)" --username "$EMAIL" --group-name managers
say "$EMAIL is now a manager on $STAGE."
