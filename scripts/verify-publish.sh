#!/usr/bin/env bash
# Run from the release checkout. Verify the exact package consumers download.
set -euo pipefail

version=$(node -p 'require("./package.json").version')
commit=$(git rev-parse HEAD)
integrity=$(npm pack --ignore-scripts --dry-run --json | jq -er '.[0].integrity')
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
echo '{"private":true}' > package.json

# npm's version endpoint can go live before the index used by npm install.
# Retry only missing releases. Integrity and signature failures must surface.
deadline=$((SECONDS + 600))
until npm install --ignore-scripts --no-audit --no-fund --prefer-online --save-exact \
  "buddy-reroll@$version" 2>install.log; do
  if (( SECONDS >= deadline )) || ! grep -Eq 'code (ETARGET|E404)' install.log; then
    cat install.log >&2
    exit 1
  fi
  echo "Waiting for buddy-reroll@$version to become installable..."
  sleep 15
done
if ! jq -e --arg hash "$integrity" '.packages["node_modules/buddy-reroll"].integrity == $hash' package-lock.json; then
  echo "npm tarball differs from the release checkout" >&2
  exit 1
fi

# npm verifies signatures, but an unsigned build can lack provenance entirely.
npm audit signatures --json --include-attestations > signatures.json
if ! jq -e --arg version "$version" --arg sha "$commit" '
  .verified[]
  | select(.name == "buddy-reroll" and .version == $version)
  | .attestationBundles[]?
  | select(.predicateType == "https://slsa.dev/provenance/v1")
  | .bundle.dsseEnvelope.payload | @base64d | fromjson
  | .predicate.buildDefinition
  | .externalParameters.workflow as $workflow
  | $workflow.repository == "https://github.com/grayashh/buddy-reroll"
    and $workflow.path == ".github/workflows/release-please.yml"
    and any(.resolvedDependencies[]; .digest.gitCommit == $sha)
' signatures.json; then
  echo "Missing or mismatched GitHub provenance for buddy-reroll@$version at $commit" >&2
  exit 1
fi
echo "Verified buddy-reroll@$version at $commit"
