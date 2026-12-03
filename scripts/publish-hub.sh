#!/usr/bin/env bash
# Uploads a release to the Orca Cloud Plugin Hub from GitHub Actions.
# Usage: PUBLISH_URL=… scripts/publish-hub.sh <metadata.json> <plugin file>
# Needs `permissions: id-token: write`; the listing must be connected to this repo.
set -euo pipefail
metadata_file="$1"
plugin_file="$2"
: "${PUBLISH_URL:?PUBLISH_URL is not set}"

oidc_token="$(curl -fsS \
  -H "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=orcacloud" \
  | jq -er .value)"
status="$(curl -sS -o response.json -w '%{http_code}' \
  -H "Authorization: Bearer $oidc_token" \
  --form-string "metadata=$(cat "$metadata_file")" \
  -F "files=@$plugin_file" \
  "$PUBLISH_URL")"

if [[ "$status" == 2* ]] && jq -e '.status == "held_for_review"' response.json >/dev/null 2>&1; then
  echo "::notice::Orca Cloud is holding this release for review"
  exit 0
fi
if [[ "$status" != 2* ]]; then
  echo "::error::Orca Cloud rejected the release (HTTP $status): $(head -c 2000 response.json)"
  # 401: the listing isn't connected to this repo. A version error: the tag
  # isn't higher than the listing's version. 503: the check didn't finish; re-run.
  exit 1
fi
echo "Published to Orca Cloud (HTTP $status): $(jq -c '{version, status}' response.json 2>/dev/null || cat response.json)"
