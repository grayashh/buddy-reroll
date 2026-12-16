import { select, confirm } from "@inquirer/prompts";
import { formatProgress } from "./lib/estimator.js";
import chalk from "chalk";
import { renderSprite, colorizeSprite, RARITY_STARS, RARITY_COLORS } from "./sprites.js";

function printSprite(roll) {
  const sprite = renderSprite({ species: roll.species, eye: roll.eye, hat: roll.hat });
  const colored = colorizeSprite(sprite, roll.rarity);
  const colorFn = chalk[RARITY_COLORS[roll.rarity]] ?? chalk.white;
  const stars = RARITY_STARS[roll.rarity] ?? "";

  console.log("");
  for (const line of colored) console.log(`  ${line}`);
  console.log(`  ${chalk.bold(roll.species)} / ${colorFn(roll.rarity)}${roll.shiny ? " / ✦shiny" : ""}`);
  console.log(`  eye:${roll.eye} hat:${roll.hat}  ${stars}`);

  if (roll.stats) {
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
      ...(restore ? [{ name: "Restore original April seed", value: "restore" }] : []),
    ],
  });
  if (action === "current") return;
  if (action === "restore") {
    if (await confirm({ message: "Restore your original April buddy?", default: false })) {
      const saved = restore();
      printSprite(saved.result);
      console.log(saved.message);
    }
    return;
  }
  const pick = (message, values, initial) => select({
    message, default: initial,
    choices: values.map(value => ({ name: RARITY_LABELS[value] ?? value, value })),
  });
  const species = await pick("Species", table.species, currentRoll.species);
  const rarity = await pick("Rarity", RARITIES, currentRoll.rarity);
  const eye = await pick("Eye", table.eyes, currentRoll.eye);
  const hat = rarity === "common" ? "none" : await pick("Hat", table.hats, currentRoll.hat);
  const shiny = await confirm({ message: "Shiny?", default: currentRoll.shiny });
  const target = { species, rarity, eye, hat, shiny };
  const peak = await pick("Best at", ["Any", ...STAT_NAMES], "Any");
  const dump = await pick("Worst at", ["Any", ...STAT_NAMES.filter(name => name !== peak)], "Any");
  if (peak !== "Any") target.peak = peak;
  if (dump !== "Any") target.dump = dump;
  if (matches(currentRoll, target)) return console.log("Already matches. Nothing changed.");
  printSprite(target);
  if (!await confirm({ message: "Search for this buddy?" })) return;
  const found = await search(target, (...args) => process.stdout.write("\r  " + formatProgress(...args) + "\x1b[K"));
  printSprite(found.result);
  console.log(notice);
  if (!dryRun && await confirm({ message: "Save this result?" })) console.log(apply(found));
}
