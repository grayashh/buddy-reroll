#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import chalk from "chalk";
import { renderSprite, colorizeSprite, RARITY_STARS, RARITY_COLORS } from "./sprites.js";
import { SEASONS, RARITIES, RARITY_LABELS, STAT_NAMES, fnv1a, matches, rollFromSeed, validateTarget } from "./lib/companion.js";
import { getDoctorReport, legacyWarning } from "./lib/doctor.js";
import { parallelBruteForce } from "./lib/finder.js";
import { formatProgress } from "./lib/estimator.js";
import { removeHook, readStoredSalt } from "./lib/hooks.js";
import { assertUnchanged, loadProfile, saveApril } from "./lib/storage.js";
import { checkOutput, exportWinter, inspectWinter } from "./lib/winter.js";
import { wyhash } from "./lib/wyhash.js";

const HELP = `
  buddy-reroll — local Claude Code /buddy picker

  buddy-reroll                                    Interactive picker
  buddy-reroll update [--dry-run]                  Update this global CLI or check for updates
  buddy-reroll --current                          Show both hatched buddies
  buddy-reroll --season winter --species yeti --rarity legendary --dry-run
  buddy-reroll --season winter --species yeti --output ./claude-buddy
  buddy-reroll --season april --species dragon --rarity legendary

  --season april|winter    Defaults to the active season for direct searches
  --species <name>         See --list for each season's species, eyes and hats
  --rarity <name>          ${RARITIES.join(", ")}
  --eye <char> --hat <name> --shiny / --no-shiny
  --peak <stat> --dump <stat>   ${STAT_NAMES.join(", ")}

  --dry-run                Preview a match without writing
  --output <new file>      Winter only. Export a separate local executable
  --from-legacy            Import the old 0.3.x Bun roll into a migrated April slot
  --restore                Restore the original April seed from the local backup
  --doctor                 Inspect collection, executable and legacy hook
  --unhook                 Remove the old 0.3.x SessionStart command
  --list, --current, --help (-h), --version (-v)

  Close Claude Code before saving April. Winter copies have a modified
  signature and do not receive in-place updates from this tool.`;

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
    throw new Error(season === "april" ? "No migrated April buddy for this account." : "Hatch your Winter buddy with /buddy first.");
  }
  const source = season === "winter" ? inspectWinter() : null;
  const seed = source ? fnv1a(profile.accountId + source.salt) : profile.account.april.seed;
  return { source, roll: rollFromSeed(seed, season) };
}

function readOptions() {
  const flags = ["list", "restore", "current", "doctor", "hook", "unhook", "apply-hook", "from-legacy"];
  const fields = ["species", "rarity", "eye", "hat", "peak", "dump"];
  const options = { help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" } };
  for (const key of [...flags, "dry-run", "shiny", "no-shiny"]) options[key] = { type: "boolean" };
  for (const key of [...fields, "season", "output"]) options[key] = { type: "string" };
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
  if (commands.length > 1 || (commands.length && (Object.keys(target).length || args.output !== undefined))) {
    throw new Error("Run one command at a time. Use target options only when rerolling.");
  }
  if (args["dry-run"] && commands.length && !args["from-legacy"]) throw new Error("--dry-run is for rerolls and --from-legacy only.");
  if (args.output !== undefined && (args.season === "april" || args["dry-run"])) throw new Error("--output is for Winter exports only.");
  if (args.season === "winter" && (args.restore || args["from-legacy"])) {
    throw new Error("Winter uses a separate executable. Run your original claude to return to its roll.");
  }
  return { args, target };
}

async function main() {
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
  if (args.hook) throw new Error("Automatic binary patching is retired. Use --unhook to remove the old command.");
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
  const profile = loadProfile();
  const available = Object.keys(SEASONS).filter(key => profile[key]);
  if (args.current) {
    if (!args.season && !available.length) throw new Error("No buddies found. Open /buddy first.");
    for (const key of args.season ? [args.season] : available) {
      const { roll, source } = current(profile, key);
      console.log(`\n  ${SEASONS[key].label}${profile.active === key ? " (active)" : ""}\n${formatCompanionCard(roll)}`);
      if (source?.legacyPatch) console.warn("⚠ Detected a legacy-patched Claude executable.");
    }
    return;
  }

  const restore = () => {
    const seed = saveApril(profile, undefined, { restore: true });
    return { result: rollFromSeed(seed, "april"), message: "Restored April. Restart Claude Code and open /buddy." };
  };
  if (args.restore) {
    const restored = restore();
    return console.log(restored.message + "\n" + formatCompanionCard(restored.result));
  }
  const dryRun = args["dry-run"] ?? false;
  const legacy = args["from-legacy"];
  const interactive = !legacy && !Object.keys(target).length;
  let season = args.season ?? (args.output !== undefined ? "winter" : legacy ? "april" : null);
  if (interactive) {
    if (!process.stdin.isTTY) throw new Error("Use a terminal for the picker or specify target flags. See --help.");
    if (!season && available.length > 1) {
      const { select } = await import("@inquirer/prompts");
      season = await select({
        message: "Season",
        choices: available.map(value => ({ value, name: SEASONS[value].label })),
        default: profile.active ?? "winter",
      });
    }
    season ??= available[0];
  }
  season ??= profile.active;
  if (!season) throw new Error("No active buddy. Choose --season april or winter after hatching.");
  validateTarget(target, season);
  const { roll, source } = current(profile, season);
  const table = SEASONS[season];
  const output = args.output ?? (interactive && source && !dryRun ? (process.platform === "win32" ? "./claude-buddy.exe" : "./claude-buddy") : undefined);
  const notice = dryRun ? "Preview only. Nothing will be saved." : source
    ? `Export a modified executable to ${output}. Its signature will change.`
    : "Close Claude Code first. Only your migrated April seed will change.";
  function apply(found) {
    if (dryRun) return "Preview only. Nothing saved.";
    if (source) {
      assertUnchanged(profile);
      const dest = exportWinter(source, found.salt, output);
      return `Winter copy saved to ${dest}. Launch that file and open /buddy. Keep using the original claude for the original roll.`;
    }
    saveApril(profile, found.seed);
    return "April saved. Restart Claude Code and select April in /buddy.";
  }
  async function search(selection, progress, signal) {
    validateTarget(selection, season);
    if (source && !dryRun) checkOutput(output);
    return parallelBruteForce(profile.accountId, selection, progress, signal, season);
  }

  if (interactive) {
    const { runInteractiveUI } = typeof Bun === "undefined" ? await import("./ui-fallback.js") : await import("./ui.jsx");
    return runInteractiveUI({
      currentRoll: roll, table, notice, search, apply, matches,
      restore: !source && !dryRun ? restore : null,
      dryRun, RARITIES, RARITY_LABELS, STAT_NAMES,
    });
  }
  let found;
  if (legacy) {
    const salt = readStoredSalt();
    if (!salt) throw new Error("No 0.3.x salt found in this profile.");
    const seed = Number(wyhash(0n, profile.accountId + salt) & 0xffffffffn);
    found = { seed, result: rollFromSeed(seed, "april") };
  } else {
    if (matches(roll, target)) return console.log("Already matches. Nothing changed.\n" + formatCompanionCard(roll));
    if (source && !dryRun) checkOutput(output);
    console.log(`  ${table.label} — ${notice}`);
    found = await search(target, (attempts, elapsed, expected) => {
      if (process.stdout.isTTY) process.stdout.write(`\r  ${formatProgress(attempts, elapsed, expected)}\x1b[K`);
    });
  }
  console.log("\n" + formatCompanionCard(found.result));
  console.log(apply(found));
}

main().catch(error => {
  if (error.name === "ExitPromptError") return;
  console.error(`✗ ${error.message}`);
  process.exitCode = 1;
});
