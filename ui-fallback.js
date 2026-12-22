import { select, confirm } from "@inquirer/prompts";
import { formatProgress } from "./lib/estimator.js";
import chalk from "chalk";
import { renderSprite, colorizeSprite, RARITY_STARS, RARITY_COLORS } from "./sprites.js";

function formatPreview(roll) {
  const sprite = renderSprite({ species: roll.species, eye: roll.eye, hat: roll.hat });
  const colored = colorizeSprite(sprite, roll.rarity);
  const colorFn = chalk[RARITY_COLORS[roll.rarity]] ?? chalk.white;
  const stars = RARITY_STARS[roll.rarity] ?? "";
  return [
    ...colored.map(line => "  " + line),
    `  ${chalk.bold(roll.species)} / ${colorFn(roll.rarity)}${roll.shiny ? " / ✦shiny" : ""}`,
    `  eye:${roll.eye} hat:${roll.hat}  ${stars}`,
  ].join("\n");
}

function printSprite(roll) {
  console.log("\n" + formatPreview(roll));

  if (roll.stats) {
    const colorFn = chalk[RARITY_COLORS[roll.rarity]] ?? chalk.white;
    console.log("");
    for (const [k, v] of Object.entries(roll.stats)) {
      const filled = Math.min(10, Math.max(0, Math.round(v / 10)));
      const bar = colorFn("█".repeat(filled)) + chalk.dim("░".repeat(10 - filled));
      console.log(`  ${k.padEnd(10)} ${bar} ${String(v).padStart(3)}`);
    }
  }
  console.log("");
}

export async function runInteractiveUI(opts) {
  const { currentRoll, table, search, apply, matches, restore, dryRun, notice, RARITIES, RARITY_LABELS, STAT_NAMES } = opts;
  console.log(chalk.bold("\n  buddy-reroll · " + table.label));
  printSprite(currentRoll);
  const action = await select({
    message: "What would you like to do?",
    choices: [
      { name: "Reroll companion", value: "reroll" },
      { name: "Show current", value: "current" },
      ...(restore ? [{ name: opts.restoreLabel, value: "restore" }] : []),
    ],
  });
  if (action === "current") return;
  if (action === "restore") {
    if (await confirm({ message: opts.restoreLabel + "?", default: false })) {
      const saved = restore();
      printSprite(saved.result);
      console.log(saved.message);
    }
    return;
  }
  // Inquirer redraws the highlighted choice's description on every arrow key.
  // Never show the current buddy's stats on a draft.
  const { species, rarity, eye, hat, shiny } = currentRoll;
  const target = { species, rarity, eye, hat, shiny };
  const pick = (message, field, values) => select({
    message, default: target[field] ?? "Any",
    theme: { style: { description: text => text } },
    choices: values.map(value => {
      const preview = { ...target, [field]: value };
      if (preview.rarity === "common") preview.hat = "none";
      const name = field === "shiny" ? (value ? "Yes" : "No") : RARITY_LABELS[value] ?? value;
      return { name, value, description: formatPreview(preview) };
    }),
  });
  target.species = await pick("Species", "species", table.species);
  target.rarity = await pick("Rarity", "rarity", RARITIES);
  target.eye = await pick("Eye", "eye", table.eyes);
  target.hat = target.rarity === "common" ? "none" : await pick("Hat", "hat", table.hats);
  target.shiny = await pick("Shiny?", "shiny", [true, false]);
  const peak = await pick("Best at", "peak", ["Any", ...STAT_NAMES]);
  const dump = await pick("Worst at", "dump", ["Any", ...STAT_NAMES.filter(name => name !== peak)]);
  if (peak !== "Any") target.peak = peak;
  if (dump !== "Any") target.dump = dump;
  if (matches(currentRoll, target)) {
    printSprite(currentRoll);
    return console.log("Already matches. Nothing changed.");
  }
  printSprite(target);
  if (!await confirm({ message: "Search for this buddy?" })) return;
  const found = await search(target, (...args) => process.stdout.write("\r  " + formatProgress(...args) + "\x1b[K"));
  printSprite(found.result);
  console.log(notice);
  if (!dryRun && await confirm({
    message: opts.direct ? "Apply this Winter roll to claude?" : "Save this result?",
    default: !opts.direct,
  })) console.log(apply(found));
}
