# buddy-reroll

Preview and reroll your Claude Code `/buddy` in the terminal. Choose the look, pick the highest and lowest stats, and compare the result with your current buddy before saving.

[![npm](https://img.shields.io/npm/v/buddy-reroll)](https://www.npmjs.com/package/buddy-reroll)
[![CI](https://github.com/grayashh/buddy-reroll/actions/workflows/ci.yml/badge.svg)](https://github.com/grayashh/buddy-reroll/actions/workflows/ci.yml)

![Winter picker showing the current snow globe beside a live preview of a legendary shiny snowman with snowflake eyes and a snowpile hat](https://raw.githubusercontent.com/grayashh/buddy-reroll/main/docs/winter-preview.png)

**Try it without saving** after opening `/buddy` in Claude Code. Use the arrow keys to change traits and press **Enter** to see the rolled stats.

```sh
npx buddy-reroll@latest --dry-run
```

[Quick start](#quick-start) · [Keyboard controls](#keyboard-controls) · [Keep your Winter buddy after updates](#keep-the-same-winter-buddy-after-claude-updates) · [Update the CLI](#updating)

| Season | Available buddies | What changes | Undo |
|---|---|---|---|
| **Winter 2026** | 26 species, including arctic fox, snowy owl and yeti | Saves to `claude` after confirmation, or exports a copy with `--output` | Run `npx buddy-reroll@latest --season winter --restore` |
| **April 2026** | 18 species, including dragon, cat and capybara | Updates an existing seed. Cards marked **missed** stay locked. | Run `npx buddy-reroll@latest --restore` |

This unofficial tool works locally. It leaves web and desktop buddies and account eligibility unchanged.

> [!WARNING]
> Saving Winter to `claude` affects **every account using that command**. On macOS, the copy you run receives a local ad hoc signature. For native app bundles, the launcher points to a private copy and the signed app stays intact. Use `--dry-run` to preview or `--output` to leave the command unchanged.

> [!IMPORTANT]
> **Upgrading from 0.3.x?** Run `npx buddy-reroll@latest --unhook` before starting Claude Code. The old startup hook can modify both seasons in your installed executable. Keep your `.buddy-reroll.json` if you want to recover your April buddy.

## Quick start

1. In Claude Code, enable `/tui fullscreen` and open `/buddy`. Hatch Winter to use Winter, or select April if it appears.
2. Close Claude Code before saving or restoring a roll.
3. Start the interactive picker with either command. No global installation is needed.

```sh
npx buddy-reroll@latest
```

```sh
bunx --bun buddy-reroll@latest
```

### Keyboard controls

Node and Bun share one [tui](https://github.com/vercel-labs/tui) picker. At 78 columns or wider, **Current** and **Preview** appear side by side. In a narrower terminal (minimum 48 × 18), press **C** to see the current card. The preview follows each change. Dots stand for stats that have yet to be rolled.

| Keys | Action |
|---|---|
| Tab | Switch between available seasons. Each keeps its own draft. |
| ↑ ↓ / ← → | Select a trait / change its value. Choose uncommon or higher for a hat. |
| Enter | Search for a match. Press **Enter** again on the result to review the destination. |
| Y / N | Confirm the save or restore / go back without writing. |
| R | Roll again with the same traits, even when the current buddy matches. |
| C / U | Show the current buddy / review a restore when a backup exists. |
| Esc / Q | Go back or cancel a search / exit without saving. |

The picker starts with your current appearance. Use target flags to leave traits unspecified. In `--dry-run` mode you can search and retry, with both saves and restores disabled.

<details>
<summary>See the snowman’s rolled stats next to the original snow globe</summary>

![Winter dry-run result comparing the snow globe's stats with a shiny snowman that rolled 100 wisdom](https://raw.githubusercontent.com/grayashh/buddy-reroll/main/docs/winter-result.png)

Press **R** to try for different stats with the same traits or **Esc** to edit the traits.

</details>

### Check your installation

For a read-only first look, try these commands.

```sh
npx buddy-reroll@latest --doctor
npx buddy-reroll@latest --current
npx buddy-reroll@latest --list --season winter
```

**Winter compatibility** covers native Claude Code **2.1.347, 2.1.348 and compatible 2.1.x patches from 2.1.351 onward**. Later patches have no numeric ceiling. The tool checks the version banner, collection format markers and both seasonal values before a search. Missing or ambiguous values stop the operation.

Direct saves were tested on standalone 2.1.353 and 2.1.354 and the 2.1.355 and 2.1.356 app bundles on Apple Silicon macOS. The Linux x64 check covers 2.1.352. Later patches show an advisory in `--doctor`. A matching file layout cannot guarantee that the roll calculation is unchanged. Compare `--current` with `/buddy` after an update.

[Anthropic’s winter event](https://claude.com/changelog/buddy-is-now-available-in-claude-code) runs through January 3, 2027 UTC for Pro, Max and Ultra accounts. See the [official Buddy guide](https://code.claude.com/docs/en/buddy) for availability and privacy.

## Updating

For a global install, check for a new version or install it directly.

```sh
buddy-reroll update --dry-run
buddy-reroll update
buddy-reroll --version
```

`update` checks the public npm registry and updates the running copy with npm, Bun or pnpm. It skips downgrades and verifies the installed version. It leaves Claude Code, exported Winter copies, buddy settings and project dependencies alone.

**Upgrading from 0.4.1 or earlier?** Those versions predate the command. Run the matching command below once, then use `buddy-reroll update` for future releases.

| Installed with | Update command |
|---|---|
| npm | `npm install -g buddy-reroll@latest` |
| Bun | `bun add -g buddy-reroll@latest` |
| pnpm | `pnpm add -g buddy-reroll@latest` |

If `buddy-reroll --version` still shows an older version, run `type -a buddy-reroll` in Bash or Zsh to see which installation comes first on your PATH.

Using `npx` or `bunx`? Run `npx buddy-reroll@latest` or `bunx --bun buddy-reroll@latest` each time. No global update is needed.

## Winter · save to claude

Run `buddy-reroll --season winter` or `npx buddy-reroll@latest --season winter`. Pick a buddy, check its stats and review the path shown at the confirmation prompt. Press **Y** to apply or **Esc** to go back. Restart `claude` as usual and select Winter in `/buddy`.

### Preview or apply a roll

```sh
buddy-reroll --season winter --dry-run
buddy-reroll --season winter --species arctic-fox --rarity legendary --shiny --apply
buddy-reroll --current --season winter
```

Target flags without `--apply` prompt before changing the installation. In scripts, select `--apply`, `--output` or `--dry-run` explicitly. A new search rolls unspecified traits again. The picker lets you review and save the same result in one session.

### Already have a claude-buddy file?

Import the exact Winter roll for the same account, including its stats. Only the Winter value is read from the file. The import never runs the exported program or copies its code into your installation.

```sh
buddy-reroll --from-copy ./claude-buddy-2 --dry-run
buddy-reroll --from-copy ./claude-buddy-2 --apply
```

### Restore or update Claude Code

```sh
buddy-reroll --doctor
buddy-reroll --season winter --restore
```

On standalone installations, the first save backs up the original executable beside the installed file. Each save builds from that original. On a native macOS installation where `claude` points through `versions/<version>` into `claude.app`, the tool records the launcher target and switches the launcher to a private copy. The vendor app and the version link stay intact.

The tool checks the staged file and runs `--version` again after switching. A failed launch rolls back to the last working file or link. Winter restore returns to the original executable or launcher for this build, even after signing out. Plain `--restore` still restores April.

### Keep the same Winter buddy after Claude updates

Automatic reapplication is **off by default**. It needs a global npm or Bun installation, a native `claude → versions/<version>` launcher, and a Winter roll already saved directly to that command. If you normally use `npx`, install the CLI once with `npm install -g buddy-reroll@latest`.

Close Claude Code and enable automatic reapplication.

```sh
buddy-reroll auto on
buddy-reroll auto status
```

`auto on` adds a marked function to `~/.zshrc` or `~/.bashrc`. **Open a new terminal** that loads that file and launch `claude` normally. An existing `claude` alias or function takes precedence.

The first launch after a compatible update reuses your exact Winter choice, including stats for the same account. Verification and local signing can take several seconds. An unchanged version skips the binary scan. No background service or network install is needed.

- Only a newer stock build in the enrolled versions directory is eligible. Account changes, a missing Winter hatch, an old startup hook or incompatible layouts prevent an automatic save. A failed check still lets the shell run Claude. Check `buddy-reroll --doctor` if your buddy changes.
- The local file `~/.buddy-reroll-winter.json` stores the account identifier, Winter choice, enrolled paths and version. A later direct Winter save updates it. Exports, previews and April saves leave it alone. Once a replacement is verified, the tool can retire the previous private macOS copy if its path and contents still match.
- The effect is shared by all accounts on that launcher. Run `command claude` to skip the pre-launch check once. Absolute paths, other shells and desktop launches also skip the check. If you move Node or the global package, run `buddy-reroll auto off` followed by `buddy-reroll auto on` again.

```sh
buddy-reroll auto sync            # Check once in the current shell
buddy-reroll auto off             # Remove the integration and keep the current roll
buddy-reroll --season winter --restore  # Turn off auto and restore this build
```

Open a new terminal after disabling auto. If you use a different launcher layout, keep an export and use `--from-copy` to reapply it manually after an update.

### Keep a separate copy

```sh
buddy-reroll --season winter --species arctic-fox --rarity legendary --shiny --output ./claude-buddy
./claude-buddy
```

Choose a fresh path in a private directory. If you pass `--output` to the picker, it suggests a numbered name when the path is occupied. Existing files stay untouched. The copy is roughly 310 MiB. Keep it private.

Direct saves require a user-owned standalone executable on macOS or Linux, or the native macOS launcher described above. For Windows, shared installations or other bundle layouts, use `--output`. If you set `CLAUDE_BINARY_PATH`, choose the standalone executable or the outer `claude` launcher. This selects the **write and restore target**. Check `--doctor` first.

## April · save or restore a buddy

**Check April in Claude Code's `/buddy` before saving.** If the card says **missed**, changing its seed won't unlock it. Use `npx buddy-reroll@latest --current --season april` to preview the saved seed or `npx buddy-reroll@latest --doctor` to inspect the collection.

If you can already select April, a valid `april.seed` works even with `hadCompanion: false` and only a Winter hatch. [Issue #22](https://github.com/grayashh/buddy-reroll/issues/22#issuecomment-8178688462) reports that a card can also be marked **missed** with that same flag and a saved active season of April. The tool leaves the flag and active season alone and never creates a missing seed.

To recover a 0.3.x buddy, use the original account and its saved `.buddy-reroll.json`. Check the preview before importing. The import reproduces the legacy Bun/wyhash roll. Older Node/FNV rolls can differ.

```sh
npx buddy-reroll@latest --from-legacy --dry-run
npx buddy-reroll@latest --from-legacy
```

Or pick a new buddy. For example, this command gives a shiny dragon a crown.

```sh
npx buddy-reroll@latest --season april --species dragon --rarity legendary --eye ✦ --hat crown --shiny
```

Restart Claude Code and select April in `/buddy`. Only the signed-in account’s `april.seed` changes. The first seed is backed up in `.buddy-reroll-april-<account>.json` beside `cc-plugin-buddy/buddies.json`. To restore that seed, close Claude Code and run the following command.

```sh
npx buddy-reroll@latest --restore
```

## Options

| Flag | Effect |
|---|---|
| `--season winter`, `--season april` | Choose a season. Direct searches default to the active one. |
| `--current`, `--list` | Show your buddies or the available options. Both accept `--season`. |
| `--species`, `--eye`, `--hat` | Pick from the seasonal list. Multiword species accept hyphens or quoted spaces. |
| `--rarity` | Choose common, uncommon, rare, epic or legendary. Common buddies cannot wear hats. |
| `--shiny`, `--no-shiny` | Require or exclude shiny buddies. |
| `--peak`, `--dump` | Choose distinct highest and lowest stats from DEBUGGING, PATIENCE, CHAOS, WISDOM and SNARK. |
| `--dry-run` | Preview without writing, even if a Winter `--output` path already exists. The terminal art approximates the in-app sprites. |
| `--output <new file>` | Export a separate Winter executable. The picker suggests an unused name. Direct searches reject occupied paths and suggest a new one. |
| `--apply` | Save Winter directly to the selected installation without a second prompt for target flags. |
| `--from-copy <file>` | Import the Winter roll from an existing export. Use the same account to reproduce the same buddy. |
| `--from-legacy` | Import a 0.3.x April roll. |
| `--restore` | Restore the first April seed. Add `--season winter` to restore the original executable. |
| `--doctor`, `--unhook` | Diagnose your setup or remove the 0.3.x startup command. |

If `--doctor` reports an old binary patch, use a fresh official install to get stock rolls. The tool leaves old executable backups untouched. The legacy SessionStart command `--apply-hook` is inert. Use `auto off` to remove the new pre-launch function.

Set `CLAUDE_CONFIG_DIR` to select a separate Claude profile or `CLAUDE_BINARY_PATH` to choose the Winter source executable.

## Development

```sh
bun install --frozen-lockfile --ignore-scripts --omit=optional
bun index.js --help
bun run verify
```

Verification builds the terminal UI, tests keyboard input and shell integration, runs Node and Bun CLI checks with temporary profiles, and checks npm packaging. The release bundles the tui runtime with Bun 1.3.14. Only chalk is installed as a runtime dependency. See [third-party notices](https://github.com/grayashh/buddy-reroll/blob/main/THIRD_PARTY_NOTICES.md). The [review notes](https://github.com/grayashh/buddy-reroll/blob/main/REVIEW.md) cover the migration and manual tests.

Running the CI workflow manually also tests the [Linux x64 report](https://github.com/grayashh/buddy-reroll/issues/22) against the official Claude Code 2.1.352 package. It uses a temporary profile to check April preview, save and restore, then checks Winter export, direct save, a second roll and byte-for-byte restoration.

Starting with 0.4.1, GitHub Actions publishes through npm trusted publishing. The release workflow compares the public tarball with the tagged checkout, verifies npm signatures and checks the source commit in the provenance statement. To repeat the check from a release checkout, run the development commands above with Bun 1.3.14, then `bash scripts/verify-publish.sh` with Node 24, npm 11.19.1 and jq.

## License

MIT
