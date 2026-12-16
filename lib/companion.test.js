import { describe, it, expect } from "bun:test";
import { SEASONS, fnv1a, matches, rollFromSeed, validateTarget, winterSalt } from "./companion.js";
import { WINTER_SALT } from "./winter.js";
import { renderSprite } from "../sprites.js";

describe("seasonal rolls", () => {
  it("reproduces a migrated April card seen in the 2.1.348 picker", () => {
    expect(rollFromSeed(42, "april")).toEqual({
      rarity: "uncommon", species: "turtle", eye: "°", hat: "wizard", shiny: false,
      stats: { DEBUGGING: 39, PATIENCE: 17, CHAOS: 79, WISDOM: 24, SNARK: 50 },
      peak: "CHAOS", dump: "PATIENCE",
    });
  });

  it("uses the entire Winter salt including the suffix", () => {
    const seed = fnv1a("test-user" + WINTER_SALT);
    expect(seed).toBe(1979453207);
    expect(rollFromSeed(seed, "winter")).toEqual({
      rarity: "uncommon", species: "snow-globe", eye: "·", hat: "none", shiny: false,
      stats: { DEBUGGING: 49, PATIENCE: 13, CHAOS: 83, WISDOM: 25, SNARK: 44 },
      peak: "CHAOS", dump: "PATIENCE",
    });
    expect(winterSalt(0).length).toBe(WINTER_SALT.length);
    expect(winterSalt(0xffffffff).length).toBe(WINTER_SALT.length);
  });

  it("distinguishes the seasonal eye, hat and species tables", () => {
    expect(rollFromSeed(42, "winter")).toMatchObject({ species: "husky", hat: "goggles" });
    expect(SEASONS.april.species).toHaveLength(18);
    expect(SEASONS.winter.species).toHaveLength(26);
    expect(SEASONS.winter.eyes[4]).toBe("✻");
    expect(SEASONS.april.eyes[4]).toBe("@");
  });

  for (const [season, table] of Object.entries(SEASONS)) {
    it(`renders every ${season} species with every hat`, () => {
      for (const species of table.species) {
        for (const hat of table.hats) {
          const preview = renderSprite({ species, hat, eye: "·" });
          expect(preview.every(row => typeof row === "string" && !row.includes("{E}"))).toBe(true);
        }
      }
    });

    it(`checks ${season} stat extremes, filtered fast paths and common hats`, () => {
      for (let seed = 0; seed < 1000; seed++) {
        const roll = rollFromSeed(seed, season);
        const values = Object.values(roll.stats);
        if (roll.rarity === "common" && roll.hat !== "none") throw new Error("common hat");
        if (Math.min(...values) !== roll.stats[roll.dump] || Math.max(...values) !== roll.stats[roll.peak]) throw new Error("wrong extremes");
        if (Math.min(...values) < 1 || Math.max(...values) > 100) throw new Error("invalid stat");
        const { stats, ...all } = roll;
        if (!rollFromSeed(seed, season, all) || matches(roll, { shiny: !roll.shiny })) throw new Error("bad match");
      }
    });
  }

  for (const target of [
    { rarity: "common", hat: "crown" }, { peak: "CHAOS", dump: "CHAOS" }, { species: "cat" },
    { hat: "wizard" }, { eye: "@" }, { shiny: "false" }, { rarity: "" }, { peak: "invalid" },
  ]) {
    it(`rejects ${JSON.stringify(target)} in Winter`, () => expect(() => validateTarget(target, "winter")).toThrow());
  }
});
