import { it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { isHookInstalled, removeHook } from "./hooks.js";

const command = "npx buddy-reroll --apply-hook";
let dir, path;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "buddy-hooks-"));
  path = join(dir, "settings.json");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("does not create settings during inspection or uninstall", () => {
  expect(isHookInstalled(path)).toBe(false);
  expect(removeHook(path)).toBe(false);
  expect(existsSync(path)).toBe(false);
});

it("keeps other commands in a mixed group and removes legacy string commands", () => {
  const other = { type: "command", command: "echo hello" };
  const group = { matcher: "startup", hooks: [other, { type: "command", command }] };
  const settings = { extra: 1, hooks: { SessionStart: [command, group], Stop: [command] } };
  writeFileSync(path, JSON.stringify(settings));
  expect(isHookInstalled(path)).toBe(true);
  expect(removeHook(path)).toBe(true);
  expect(isHookInstalled(path)).toBe(false);
  expect(removeHook(path)).toBe(false);
  expect(JSON.parse(readFileSync(path))).toEqual({
    extra: 1, hooks: { SessionStart: [{ matcher: "startup", hooks: [other] }], Stop: [command] },
  });
});

it("removes empty groups while keeping unrelated settings", () => {
  writeFileSync(path, JSON.stringify({ theme: "dark", hooks: { SessionStart: [{ hooks: [{ type: "command", command }] }] } }));
  expect(removeHook(path)).toBe(true);
  expect(JSON.parse(readFileSync(path))).toEqual({ theme: "dark" });
});

for (const raw of ["{", "null", "[]", '{"hooks":{"SessionStart":42}}']) {
  it(`leaves invalid settings untouched: ${raw}`, () => {
    writeFileSync(path, raw);
    expect(() => removeHook(path)).toThrow();
    expect(readFileSync(path, "utf8")).toBe(raw);
  });
}
