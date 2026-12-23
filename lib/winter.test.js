import { it, expect } from "bun:test";
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { checkOutput, locateWinter, suggestOutput, WINTER_SALT, winterBuildNotice } from "./winter.js";
import { winterSalt } from "./companion.js";

const markers = "2.1.348 (Claude Code) cc-plugin-buddy buddies.json april-2026 winter-2026";
const april = "friend-2026-401";
const legacy = "aBcDef012345_-x";
const binary = (...salts) => Buffer.from([markers, ...salts].join("\0"));
const build = version => Buffer.from(binary(april, WINTER_SALT).toString().replace("2.1.348", version));

it("suggests unused picker paths without writing and rechecks them before export", () => {
  const dir = mkdtempSync(join(tmpdir(), "buddy-output-"));
  try {
    for (const ext of ["", ".exe"]) {
      const path = join(dir, "claude-buddy");
      const original = path + ext;
      const second = path + "-2" + ext;
      const third = path + "-3" + ext;
      expect(suggestOutput(original)).toBe(original);
      writeFileSync(original, "keep");
      expect(suggestOutput(original)).toBe(second);
      expect(() => checkOutput(original)).toThrow(`--output ${second}`);
      symlinkSync(join(dir, "missing"), second);
      const before = readdirSync(dir);
      expect(suggestOutput(original)).toBe(third);
      expect(readdirSync(dir)).toEqual(before);
      writeFileSync(third, "created after preview");
      expect(() => checkOutput(third)).toThrow("Refusing to overwrite");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("accepts the supported native releases with both season markers", () => {
  for (const version of ["2.1.347", "2.1.348", "2.1.351", "2.1.352", "2.1.353", "2.1.354", "2.1.355", "2.1.356"]) {
    expect(locateWinter(build(version)).version).toBe(version);
  }
});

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

it("recognizes later 2.1 patches by layout and warns without imposing a ceiling", () => {
  expect(winterBuildNotice("2.1.356")).toBeNull();
  for (const version of ["2.1.357", "2.1.999", "2.1.1000"]) {
    const data = build(version);
    expect(locateWinter(data).version).toBe(version);
    expect(winterBuildNotice(version)).toContain("untested");
    const patched = Buffer.from(data.toString().replace(WINTER_SALT, winterSalt(42)));
    expect(locateWinter(patched).salt).toBe(winterSalt(42));
    for (const marker of ["cc-plugin-buddy", "buddies.json", "april-2026", "winter-2026", april, WINTER_SALT]) {
      expect(() => locateWinter(Buffer.from(data.toString().replace(marker, "")))).toThrow();
    }
    for (const marker of [april, WINTER_SALT, winterSalt(42)]) {
      expect(() => locateWinter(Buffer.concat([data, Buffer.from(marker)]))).toThrow();
    }
  }
});

it("rejects duplicate markers, other release lines and ambiguous inputs", () => {
  expect(() => locateWinter(binary(april, WINTER_SALT, WINTER_SALT))).toThrow();
  expect(() => locateWinter(binary(april, winterSalt(0), WINTER_SALT))).toThrow();
  expect(() => locateWinter(Buffer.from("other " + april + WINTER_SALT))).toThrow();
  for (const version of ["2.1.346", "2.1.349", "2.1.350", "12.1.352", "2.1.352.0", "2.1.0356", "2.1.356-beta", "2.2.356", "3.1.356"]) {
    expect(() => locateWinter(build(version))).toThrow("Unsupported");
  }
  expect(() => locateWinter(binary(april, WINTER_SALT, "2.1.352 (Claude Code)"))).toThrow("Unsupported");
  expect(() => locateWinter(binary(april, WINTER_SALT, "2.1.348 (Claude Code)"))).toThrow("Unsupported");
});
