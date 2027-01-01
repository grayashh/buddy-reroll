#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import chalk from "chalk";
import { renderSprite, colorizeSprite, RARITY_STARS, RARITY_COLORS } from "./sprites.js";
import { SEASONS, RARITIES, RARITY_LABELS, STAT_NAMES, fnv1a, matches, rollFromSeed, validateTarget } from "./lib/companion.js";
import { aprilNotice, getDoctorReport, legacyWarning } from "./lib/doctor.js";
import { parallelBruteForce } from "./lib/finder.js";
import { formatProgress } from "./lib/estimator.js";
import { removeHook, readStoredSalt } from "./lib/hooks.js";
import { winterBackup } from "./lib/install.js";
import { restoreWinter, runAuto, saveWinter } from "./lib/auto.js";
import { usesLauncher } from "./lib/launcher.js";
import { activeLauncherPath } from "./lib/runtime.js";
import { assertUnchanged, loadProfile, NO_APRIL_SEED, saveApril } from "./lib/storage.js";
import { checkOutput, exportWinter, inspectWinter, readWinterCopy, suggestOutput, WINTER_SALT, winterBuildNotice } from "./lib/winter.js";
import { wyhash } from "./lib/wyhash.js";

const HELP = `
  buddy-reroll — local Claude Code /buddy picker

  buddy-reroll                                    Interactive picker
  buddy-reroll update [--dry-run]                  Update this global CLI or check for updates
  buddy-reroll auto on|off|status|sync            Keep Winter across native Claude updates
  buddy-reroll --current                          Show available buddies
  buddy-reroll --season winter --species yeti --rarity legendary --dry-run
  buddy-reroll --season winter --species yeti --apply
  buddy-reroll --from-copy ./claude-buddy --apply
  buddy-reroll --season winter --restore
  buddy-reroll --season winter --species yeti --output ./claude-buddy
  buddy-reroll --season april --species dragon --rarity legendary

  --season april|winter    Defaults to the active season for direct searches
  --species <name>         See --list for each season's species, eyes and hats
  --rarity <name>          ${RARITIES.join(", ")}
  --eye <char> --hat <name> --shiny / --no-shiny
  --peak <stat> --dump <stat>   ${STAT_NAMES.join(", ")}

  --dry-run                Preview without writing, even with --output
  --apply                  Save Winter directly to the installed claude
  --from-copy <file>       Reuse the exact Winter roll from an exported copy
  --output <new file>      Winter only. The picker suggests an unused filename
  --from-legacy            Import the old 0.3.x Bun roll into an existing April slot
  --restore                Restore April by default. Add --season winter for claude
  --doctor                 Inspect collection, executable, auto and legacy hook
  --unhook                 Remove the old 0.3.x SessionStart command
  --list, --current, --help (-h), --version (-v)

  Tab switches seasons. ↑↓ select a trait and ←→ change it. Enter searches.
  R rerolls, C shows current, U restores when available, Esc goes back.

  Close Claude Code before saving. Winter affects all accounts using that
  command. Native macOS app launchers point to a locally signed copy.`;

function formatCompanionCard(result) {
  const sprite = renderSprite({ species: result.species, eye: result.eye, hat: result.hat });
  const colored = colorizeSprite(sprite, result.rarity);
  const colorFn = chalk[RARITY_COLORS[result.rarity]] ?? chalk.white;
  const stars = RARITY_STARS[result.rarity] ?? "";

  const meta = [];
  meta.push(`${result.species} / ${result.rarity}${result.shiny ? " / shiny" : ""}`);
  meta.push(`eye:${result.eye} / hat:${result.hat}`);
  meta.push(stars);

  const lines = [];
  const spriteWidth = 14;
  for (let i = 0; i < colored.length; i++) {
    const right = meta[i] ?? "";
    lines.push(`  ${colored[i]}${" ".repeat(Math.max(0, spriteWidth - sprite[i].length))}${right}`);
  }

  for (const [k, v] of Object.entries(result.stats)) {
    const filled = Math.min(10, Math.max(0, Math.round(v / 10)));
    const bar = colorFn("█".repeat(filled) + "░".repeat(10 - filled));
    lines.push(`  ${k.padEnd(10)} ${bar} ${String(v).padStart(3)}`);
  }

  return lines.join("\n");
}

function current(profile, season) {
  if (!profile[season]) {
    throw new Error(season === "april" ? NO_APRIL_SEED : "Hatch your Winter buddy with /buddy first.");
  }
  const source = season === "winter" ? inspectWinter() : null;
  const notice = source ? winterBuildNotice(source.version) : aprilNotice(profile);
  const seed = source ? fnv1a(profile.accountId + source.salt) : profile.account.april.seed;
  return { source, roll: rollFromSeed(seed, season), notice };
}

function readOptions() {
  const flags = ["list", "restore", "current", "doctor", "hook", "unhook", "apply-hook", "from-legacy"];
  const fields = ["species", "rarity", "eye", "hat", "peak", "dump"];
  const options = { help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" } };
  for (const key of [...flags, "dry-run", "shiny", "no-shiny", "apply"]) options[key] = { type: "boolean" };
  for (const key of [...fields, "season", "output", "from-copy"]) options[key] = { type: "string" };
  const { values: args } = parseArgs({ options, strict: true, allowPositionals: false });
  const target = {};
  for (const field of fields) {
    if (args[field] !== undefined) target[field] = args[field];
  }
  if (target.species) target.species = target.species.toLowerCase().replaceAll(" ", "-");
  if (target.peak) target.peak = target.peak.toUpperCase();
  if (target.dump) target.dump = target.dump.toUpperCase();
  if (args.shiny && args["no-shiny"]) throw new Error("Choose either --shiny or --no-shiny.");
  if (args.shiny || args["no-shiny"]) target.shiny = !!args.shiny;
  if (args.season !== undefined && !Object.hasOwn(SEASONS, args.season)) throw new Error("Choose --season april or winter.");
  const commands = flags.filter(flag => args[flag]);
  const fromCopy = args["from-copy"] !== undefined;
  const winterWrite = args.output !== undefined || args.apply || fromCopy;
  if (commands.length > 1 || (commands.length && (Object.keys(target).length || winterWrite))) {
    throw new Error("Run one command at a time. Use target options only when rerolling.");
  }
  if (args["dry-run"] && commands.length && !args["from-legacy"]) throw new Error("--dry-run is for rerolls and --from-legacy only.");
  if (args.apply && (args.output !== undefined || args["dry-run"])) throw new Error("Choose one of --apply, --output or --dry-run.");
  if (fromCopy && (!args["from-copy"].trim() || Object.keys(target).length || args.output !== undefined)) {
    throw new Error("Use --from-copy <file> with --apply or --dry-run and no target flags.");
  }
  if (winterWrite && args.season === "april") throw new Error("--apply, --from-copy and --output are for Winter only.");
  if (args.season === "winter" && args["from-legacy"]) throw new Error("--from-legacy is for April only.");
  if (winterWrite) args.season = "winter";
  return { args, target };
}

async function main() {
  if (process.argv[2] === "auto") {
    const message = runAuto(process.argv.slice(3));
    if (message) console.log(message);
    return;
  }
  if (process.argv[2] === "update") {
    const { values } = parseArgs({
      args: process.argv.slice(3),
      options: { "dry-run": { type: "boolean" }, help: { type: "boolean", short: "h" } },
      strict: true, allowPositionals: false,
    });
    if (values.help) return console.log("Usage: buddy-reroll update [--dry-run]\nUpdate this global npm, Bun or pnpm installation. Use --dry-run to check only.");
    const { update } = await import("./lib/update.js");
    return console.log(await update({ dryRun: values["dry-run"] }));
  }
  const { args, target } = readOptions();
  if (args.help) return console.log(HELP);
  if (args.version) {
    const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    return console.log(`buddy-reroll v${pkg.version}`);
  }
  if (args["apply-hook"]) return; // Old SessionStart command must never patch a new release.
  if (args.hook) throw new Error("Use buddy-reroll auto on for Winter. Remove the old SessionStart hook with --unhook.");
  if (args.unhook) return console.log(removeHook() ? "Removed the legacy SessionStart hook." : "No legacy hook installed.");
  if (args.doctor) return console.log(getDoctorReport());
  if (args.list) {
    for (const [key, table] of Object.entries(SEASONS)) {
      if (args.season && key !== args.season) continue;
      console.log(`\n  ${table.label}\n  Species: ${table.species.join(", ")}\n  Eyes: ${table.eyes.join(" ")}\n  Hats: ${table.hats.join(", ")}`);
    }
    return console.log(`\n  Rarity: ${Object.values(RARITY_LABELS).join(", ")}\n  Stats: ${STAT_NAMES.join(", ")}\n  Shiny: 1%\n`);
  }

  const warning = legacyWarning();
  if (warning) console.warn(`⚠ ${warning}`);
  // Restoring a local executable should still work after signing out.
  if (args.restore && args.season === "winter") {
    return console.log(restoreWinter(inspectWinter()));
  }
  const profile = loadProfile();
  const available = Object.keys(SEASONS).filter(key => profile[key]);
  if (args.current) {
    if (!args.season && !available.length) throw new Error("No buddies found. Open /buddy first.");
    for (const key of args.season ? [args.season] : available) {
      const { roll, source, notice } = current(profile, key);
      if (notice) console.warn(`⚠ ${notice}`);
      const active = profile.active === key;
      const labels = key === "april" ? ["saved seed"] : [];
      if (active) labels.push(key === "april" ? "marked active" : "active");
      const suffix = labels.length ? ` (${labels.join(", ")})` : "";
      console.log(`\n  ${SEASONS[key].label}${suffix}\n${formatCompanionCard(roll)}`);
      if (source?.legacyPatch) console.warn("⚠ Detected a legacy-patched Claude executable.");
    }
    return;
  }

  const restoreApril = () => {
    const seed = saveApril(profile, undefined, { restore: true });
    return { result: rollFromSeed(seed, "april"), message: "Restored the original April seed. Restart Claude Code and check /buddy." };
  };
  if (args.restore) {
    const restored = restoreApril();
    return console.log(restored.message + "\n" + formatCompanionCard(restored.result));
  }
  const dryRun = args["dry-run"] ?? false;
  const legacy = args["from-legacy"];
  const fromCopy = args["from-copy"];
  const interactive = !legacy && !fromCopy && !Object.keys(target).length;
  function context(season) {
    const { roll, source, notice: warning } = current(profile, season);
    const table = SEASONS[season];
    const output = interactive && args.output !== undefined && !dryRun ? suggestOutput(args.output) : args.output;
    const direct = !!source && !dryRun && output === undefined;
    const notice = dryRun ? "Preview only. Nothing will be saved." : direct && usesLauncher(source)
      ? `Point ${activeLauncherPath()} to a locally signed Winter copy for all accounts. The original app stays intact. Close Claude Code first.`
      : direct
      ? `Back up and replace ${source.path} for all accounts. Close Claude Code first.` +
        (process.platform === "darwin" ? " This replaces the vendor signature with a local signature." : "")
      : source ? `Export a modified executable to ${output}. Its signature will change.`
      : "Close Claude Code first. Only your saved April seed will change.";
    function apply(found) {
      if (dryRun) return "Preview only. Nothing saved.";
      if (source) {
        assertUnchanged(profile);
        if (direct) {
          if (legacyWarning()) throw new Error("Resolve the startup hook warning before saving to claude. See --doctor.");
          return saveWinter(profile, source, found.salt);
        }
        const dest = exportWinter(source, found.salt, output);
        return `Winter copy saved to ${dest}. Launch that file and open /buddy. Keep using the original claude for the original roll.`;
      }
      saveApril(profile, found.seed);
      return "April seed saved. Restart Claude Code and check the April card in /buddy.";
    }
    async function search(selection, progress, signal) {
      validateTarget(selection, season);
      return parallelBruteForce(profile.accountId, selection, progress, signal, season);
    }

    const canRestoreWinter = direct && source.salt !== WINTER_SALT && existsSync(winterBackup(source).record);
    return {
      currentRoll: roll, table, source, output, direct, notice, warning, search, apply,
      restore: canRestoreWinter ? () => restoreWinter(source)
        : !source && !dryRun && existsSync(profile.backupPath) ? () => restoreApril().message : null,
      restoreLabel: source && usesLauncher(source) ? `Restore the original Claude launcher at ${activeLauncherPath()} for all accounts`
        : source ? `Restore the original Claude executable at ${source.path} for all accounts` : "Restore the original April seed",
    };
  }

  if (interactive) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Use a terminal for the picker or specify target flags. See --help.");
    const seasons = args.season ? [args.season] : available;
    if (!seasons.length) throw new Error("No buddies found. Open /buddy first.");
    const initial = seasons.includes(profile.active) ? profile.active : seasons[0];
    // Source checkouts use live edits. The npm tarball contains only the bundled UI.
    const { runInteractiveUI } = existsSync(new URL("./ui.js", import.meta.url))
      ? await import("./ui.js") : await import("./dist/ui.js");
    return runInteractiveUI({ seasons, initial, getSeason: context, dryRun });
  }
  const season = args.season ?? (legacy ? "april" : profile.active);
  if (!season) throw new Error("No active buddy. Choose --season april or winter after hatching.");
  validateTarget(target, season);
  const { currentRoll: roll, table, source, output, direct, notice, warning: seasonWarning, search, apply } = context(season);
  if (seasonWarning) console.warn(`⚠ ${seasonWarning}`);
  if (direct && !args.apply && !process.stdin.isTTY) {
    throw new Error("Use --apply to update the installed claude, --output <file> for a copy or --dry-run to preview.");
  }
  let found;
  if (fromCopy) {
    const salt = readWinterCopy(fromCopy);
    if (source.salt === salt) return console.log("Already matches. Nothing changed.\n" + formatCompanionCard(roll));
    console.log(notice);
    found = { salt, result: rollFromSeed(fnv1a(profile.accountId + salt), "winter") };
  } else if (legacy) {
    const salt = readStoredSalt();
    if (!salt) throw new Error("No 0.3.x salt found in this profile.");
    const seed = Number(wyhash(0n, profile.accountId + salt) & 0xffffffffn);
    found = { seed, result: rollFromSeed(seed, "april") };
  } else {
    if (matches(roll, target)) return console.log("Already matches. Nothing changed.\n" + formatCompanionCard(roll));
    if (source && !dryRun && !direct) checkOutput(output);
    console.log(`  ${table.label} — ${notice}`);
    found = await search(target, (attempts, elapsed, expected) => {
      if (process.stdout.isTTY) process.stdout.write(`\r  ${formatProgress(attempts, elapsed, expected)}\x1b[K`);
    });
  }
  console.log("\n" + formatCompanionCard(found.result));
  if (direct && !args.apply) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = await rl.question("Apply this Winter roll to claude? [y/N] ");
      if (!/^y(es)?$/i.test(answer.trim())) return console.log("Nothing changed.");
    } finally { rl.close(); }
  }
  console.log(apply(found));
}

main().catch(error => {
  console.error(`✗ ${error.message}`);
  process.exitCode = 1;
});
