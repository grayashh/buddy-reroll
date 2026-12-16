import { describe, it, expect } from "bun:test";
import { parallelBruteForce } from "./finder.js";
import { fnv1a, matches, rollFromSeed } from "./companion.js";

describe("parallel search", () => {
  for (const season of ["april", "winter"]) {
    it(`verifies the winning ${season} roll in the parent`, async () => {
      const target = { species: season === "winter" ? "yeti" : "cat", rarity: "rare", shiny: false, dump: "SNARK" };
      let checked;
      const found = await parallelBruteForce("test-user", target, n => { checked = n; }, undefined, season);
      expect(found.checked).toBeGreaterThan(0);
      expect(checked).toBe(found.checked);
      if (season === "winter") expect(found.seed).toBe(fnv1a("test-user" + found.salt));
      else expect(found.salt).toBeNull();
      expect(found.result).toEqual(rollFromSeed(found.seed, season));
      expect(matches(found.result, target)).toBe(true);
    });
  }

  it("handles cancellation before and after starting workers", async () => {
    for (const before of [false, true]) {
      const controller = new AbortController();
      if (before) controller.abort();
      const work = parallelBruteForce("test", { shiny: true, rarity: "legendary", species: "yeti" }, null, controller.signal, "winter");
      controller.abort();
      await expect(work).rejects.toThrow("Cancelled");
    }
  });

  it("rejects impossible targets before launching workers", async () => {
    await expect(parallelBruteForce("test", { rarity: "common", hat: "mug" }, null, null, "winter")).rejects.toThrow("Common");
  });
});
