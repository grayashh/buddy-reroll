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

# npm can acknowledge a publish minutes before its public processing finishes.
# Wait for the version endpoint before installing or checking signatures.
curl -fsS --retry 40 --retry-delay 15 --retry-all-errors --retry-max-time 600 --max-time 15 \
  "https://registry.npmjs.org/buddy-reroll/$version" -o /dev/null
npm install --ignore-scripts --no-audit --no-fund --prefer-online --save-exact "buddy-reroll@$version"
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
