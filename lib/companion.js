const RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];
const RARITY_WEIGHTS = { common: 60, uncommon: 25, rare: 10, epic: 4, legendary: 1 };
const RARITY_TOTAL = Object.values(RARITY_WEIGHTS).reduce((a, b) => a + b, 0);
const RARITY_FLOOR = { common: 5, uncommon: 15, rare: 25, epic: 35, legendary: 50 };

const APRIL_SPECIES = [
  "duck", "goose", "blob", "cat", "dragon", "octopus", "owl", "penguin",
  "turtle", "snail", "ghost", "axolotl", "capybara", "cactus", "robot",
  "rabbit", "mushroom", "chonk",
];

const APRIL_EYES = ["·", "✦", "×", "◉", "@", "°"];
const APRIL_HATS = ["none", "crown", "tophat", "propeller", "halo", "wizard", "beanie", "tinyduck"];
const STAT_NAMES = ["DEBUGGING", "PATIENCE", "CHAOS", "WISDOM", "SNARK"];

const RARITY_LABELS = {
  common: "Common (60%)",
  uncommon: "Uncommon (25%)",
  rare: "Rare (10%)",
  epic: "Epic (4%)",
  legendary: "Legendary (1%)",
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SEASONS = {
  april: {
    label: "April 2026",
    species: APRIL_SPECIES,
    eyes: APRIL_EYES,
    hats: APRIL_HATS,
  },
  winter: {
    label: "Winter 2026",
    species: [
      "arctic-hare", "moose", "penguin", "arctic-fox", "snowy-owl", "stoat", "seal-pup",
      "lynx", "robin", "polar-bear", "mammoth", "husky", "yak", "squirrel", "yeti",
      "snow-goose", "otter", "mountain-goat", "cuppa", "kettle", "snow-globe", "igloo",
      "radiator", "snowman", "snowball", "pebble",
    ],
    eyes: ["·", "✦", "×", "◉", "✻", "°"],
    hats: ["none", "earmuffs", "ushanka", "crown", "snowpile", "goggles", "mug", "tinypenguin"],
  },
};

export const WINTER_PREFIX = "buddy-reroll-w";

export function fnv1a(str, h = 2166136261) {
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function winterSalt(index) {
  return WINTER_PREFIX + index.toString(16).padStart(8, "0");
}

function pick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

function rollRarity(rng) {
  let roll = rng() * RARITY_TOTAL;
  for (const rarity of RARITIES) {
    roll -= RARITY_WEIGHTS[rarity];
    if (roll < 0) return rarity;
  }
  return "common";
}

// The season changes the lookup tables. Both use the same sequence of
// random draws, including skipping the hat draw entirely for common buddies.
export function rollFromSeed(seed, season, target) {
  const { species: speciesList, eyes, hats } = SEASONS[season];
  const rng = mulberry32(seed);
  const rarity = rollRarity(rng);
  if (target?.rarity && rarity !== target.rarity) return null;
  const species = pick(rng, speciesList);
  if (target?.species && species !== target.species) return null;
  const eye = pick(rng, eyes);
  if (target?.eye && eye !== target.eye) return null;
  const hat = rarity === "common" ? "none" : pick(rng, hats);
  if (target?.hat && hat !== target.hat) return null;
  const shiny = rng() < 0.01;
  if (target?.shiny !== undefined && target.shiny !== shiny) return null;

  const floor = RARITY_FLOOR[rarity];
  const peak = pick(rng, STAT_NAMES);
  let dump = pick(rng, STAT_NAMES);
  while (dump === peak) dump = pick(rng, STAT_NAMES);

  const stats = {};
  for (const name of STAT_NAMES) {
    if (name === peak) stats[name] = Math.min(100, floor + 50 + Math.floor(rng() * 30));
    else if (name === dump) stats[name] = Math.max(1, floor - 10 + Math.floor(rng() * 15));
    else stats[name] = floor + Math.floor(rng() * 40);
  }

  // The deliberately reduced stat can still exceed another stat.
  dump = STAT_NAMES.reduce((low, name) => stats[name] < stats[low] ? name : low, dump);
  const roll = { rarity, species, eye, hat, shiny, stats, peak, dump };
  return !target || matches(roll, target) ? roll : null;
}

export function validateTarget(target, season) {
  if (!Object.hasOwn(SEASONS, season)) throw new Error("Choose --season april or winter.");
  const { species, eyes, hats } = SEASONS[season];
  const fields = { species, rarity: RARITIES, eye: eyes, hat: hats, peak: STAT_NAMES, dump: STAT_NAMES, shiny: [true, false] };
  for (const [key, value] of Object.entries(target)) {
    if (!Object.hasOwn(fields, key) || !fields[key].includes(value)) {
      throw new Error(`Invalid ${key} "${value}" for ${season}. See --list --season ${season}.`);
    }
  }
  if (target.peak && target.peak === target.dump) throw new Error("Peak and dump must differ.");
  if (target.rarity === "common" && target.hat && target.hat !== "none") {
    throw new Error("Common buddies cannot wear hats.");
  }
}

function matches(roll, target) {
  if (target.species && roll.species !== target.species) return false;
  if (target.rarity && roll.rarity !== target.rarity) return false;
  if (target.eye && roll.eye !== target.eye) return false;
  if (target.hat && roll.hat !== target.hat) return false;
  if (target.shiny !== undefined && roll.shiny !== target.shiny) return false;
  if (target.peak && roll.peak !== target.peak) return false;
  if (target.dump && roll.dump !== target.dump) return false;
  return true;
}

export { RARITIES, RARITY_LABELS, RARITY_WEIGHTS, STAT_NAMES, matches };
