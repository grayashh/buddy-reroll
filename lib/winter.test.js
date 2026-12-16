import { it, expect } from "bun:test";
import { locateWinter, WINTER_SALT } from "./winter.js";
import { winterSalt } from "./companion.js";

const markers = "2.1.348 (Claude Code) cc-plugin-buddy buddies.json april-2026 winter-2026";
const april = "friend-2026-401";
const legacy = "aBcDef012345_-x";
const binary = (...salts) => Buffer.from([markers, ...salts].join("\0"));

it("reads a unique full Winter marker in either order", () => {
  for (const data of [binary(WINTER_SALT, april), binary(april, WINTER_SALT)]) {
    expect(locateWinter(data)).toEqual({
      offset: data.indexOf(WINTER_SALT), salt: WINTER_SALT, version: "2.1.348", legacyPatch: false,
    });
  }
});

it("recognizes the exact two-season patch left by 0.3.x", () => {
  const damaged = legacy + "1-11294";
  for (const data of [binary(legacy, damaged), binary(damaged, legacy)]) {
    expect(locateWinter(data, legacy)).toMatchObject({ salt: damaged, legacyPatch: true });
    expect(() => locateWinter(data)).toThrow();
  }
  expect(() => locateWinter(binary(damaged), legacy)).toThrow("April");
  expect(locateWinter(binary(legacy, WINTER_SALT), legacy).legacyPatch).toBe(true);
});

it("reads previously exported winter copies without guessing random strings", () => {
  expect(locateWinter(binary(april, winterSalt(17))).salt).toBe(winterSalt(17));
  expect(() => locateWinter(binary(april, "buddy-reroll-w1234"))).toThrow();
  expect(() => locateWinter(binary(april, "friend-2026-120"))).toThrow();
  expect(() => locateWinter(binary(april, 'rollRarity "unrelated-thing"'))).toThrow();
});

it("rejects duplicate markers, unknown releases and ambiguous inputs", () => {
  expect(() => locateWinter(binary(april, WINTER_SALT, WINTER_SALT))).toThrow();
  expect(() => locateWinter(binary(april, winterSalt(0), WINTER_SALT))).toThrow();
  expect(() => locateWinter(Buffer.from("other " + april + WINTER_SALT))).toThrow();
  expect(() => locateWinter(Buffer.from(binary(april, WINTER_SALT).toString().replace("2.1.348", "2.1.349")))).toThrow();
});
