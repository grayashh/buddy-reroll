#!/usr/bin/env bash
# Reproduce #22 on demand. Avoid downloading a 155 MiB archive on every PR.
set -euo pipefail
[[ $(uname -sm) == "Linux x86_64" ]]
entry="$(cd "$(dirname "$0")/.." && pwd)/index.js"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
archive=$(npm pack --ignore-scripts --silent @anthropic-ai/claude-code-linux-x64@2.1.352)
expected='vQxyky4iTGbBPk9U8I4LGM7TR7M2pqfxhuMtGp5naZCjBB6nPeCOs61EgMmPrcGwq89/Q9EjNnOV9U1rCVWzBQ=='
[[ $(openssl dgst -sha512 -binary "$archive" | openssl base64 -A) == "$expected" ]]
tar -xzf "$archive" package/claude
sha256sum package/claude > source.sha256

export CLAUDE_CONFIG_DIR="$work/profile" CLAUDE_BINARY_PATH="$work/package/claude"
mkdir -p profile/cc-plugin-buddy
echo '{"oauthAccount":{"accountUuid":"test-user"}}' > profile/.claude.json
collection=profile/cc-plugin-buddy/buddies.json
echo '{"accounts":{"test-user":{"active":"april-2026","april":{"seed":42,"hadCompanion":false},"hatches":{"winter-2026":{}}}},"hints":{"april-2026":0}}' > "$collection"
cp "$collection" original.json

target=(--season april --species penguin --rarity legendary --eye '°' --hat tinyduck --shiny)
node "$entry" "${target[@]}" --dry-run
cmp original.json "$collection"
node "$entry" "${target[@]}"
node "$entry" --current --season april | tee april.txt
grep -F 'penguin / legendary / shiny' april.txt
grep -F 'eye:° / hat:tinyduck' april.txt
node "$entry" --restore
diff <(jq -S . original.json) <(jq -S . "$collection")

node "$entry" --season winter --species yeti --output ./claude-buddy
CLAUDE_BINARY_PATH="$work/claude-buddy" node "$entry" --current --season winter | grep -F 'yeti /'
HOME="$work" DISABLE_AUTOUPDATER=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ./claude-buddy --version | grep -Fx '2.1.352 (Claude Code)'
sha256sum --check source.sha256
diff <(jq -S . original.json) <(jq -S . "$collection")

# Follow a versioned installation through two saves and a logged-out restore.
ln -s package/claude claude
export CLAUDE_BINARY_PATH="$work/claude"
node "$entry" --from-copy ./claude-buddy --apply
cmp package/claude claude-buddy
node "$entry" --from-copy ./claude-buddy --apply | grep -F 'Already matches'
bun "$entry" --season winter --species penguin --apply
node "$entry" --current --season winter | grep -F 'penguin /'
test -L claude
CLAUDE_CONFIG_DIR="$work/signed-out" node "$entry" --season winter --restore
sha256sum --check source.sha256
diff <(jq -S . original.json) <(jq -S . "$collection")
