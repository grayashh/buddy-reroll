import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { update } from "./update.js";

describe("buddy-reroll update", () => {
  let root, dirs, calls;
  function install(dir, version = "0.9.1") {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "buddy-reroll", version }));
    return dir;
  }
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "buddy update-"));
    dirs = {
      npm: install(join(root, "npm", "node_modules", "buddy-reroll")),
      bun: install(join(root, "bun", "node_modules", "buddy-reroll")),
      pnpm: install(join(root, "pnpm", "old", "node_modules", "buddy-reroll")),
    };
    calls = [];
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  function manager(cwd, name, args, installing) {
    calls.push({ name, args, installing });
    if (installing) {
      if (name === "pnpm") dirs.pnpm = join(root, "pnpm", "new", "node_modules", "buddy-reroll");
      install(dirs[name], "0.10.0");
      return;
    }
    if (name === "npm") return join(root, "npm", "node_modules");
    if (name === "bun") return join(root, "bun") + " node_modules (66)\n└── buddy-reroll@0.9.1";
    const pkg = JSON.parse(readFileSync(join(dirs.pnpm, "package.json"), "utf8"));
    return JSON.stringify([{ dependencies: { [pkg.name]: { from: pkg.name, path: dirs.pnpm, version: pkg.version } } }]);
  }
  const check = (opts = {}) => update({ dir: dirs.npm, latest: async () => "0.10.0", run: manager, ...opts });

  for (const name of ["npm", "bun", "pnpm"]) {
    it(`updates only the running ${name} copy and rechecks its location`, async () => {
      expect(await check({ dir: dirs[name] })).toContain("Updated buddy-reroll to v0.10.0");
      expect(calls.filter(call => call.installing)).toEqual([{
        name, installing: true,
        args: [name === "npm" ? "install" : "add", "-g", "buddy-reroll@0.10.0",
          "--ignore-scripts", "--registry=https://registry.npmjs.org"],
      }]);
      expect(calls.at(-1).installing).toBeFalsy();
    });
  }

  it("never runs an installer for a preview, current release or downgrade", async () => {
    expect(await check({ dryRun: true })).toContain("0.9.1 → v0.10.0");
    expect(await check({ latest: async () => "0.9.1" })).toContain("up to date");
    expect(await check({ latest: async () => "0.8.9" })).toContain("newer");
    expect(calls).toHaveLength(0);
  });
  it("rejects unexpected metadata before launching a subprocess", async () => {
    for (const value of ["latest", "0.10.0 --force", "1.0.0-beta.1", null, ["1.0.0"]]) {
      await expect(check({ latest: async () => value })).rejects.toThrow("Invalid latest version");
    }
    expect(calls).toHaveLength(0);
  });
  it("leaves project, temporary and linked copies alone", async () => {
    const project = install(join(root, "project", "node_modules", "buddy-reroll"));
    const cache = install(join(root, "_npx", "123", "node_modules", "buddy-reroll"));
    await expect(check({ dir: cache })).rejects.toThrow("npx buddy-reroll@latest");
    rmSync(dirs.npm, { recursive: true });
    symlinkSync(project, dirs.npm, "junction");
    await expect(check({ dir: project })).rejects.toThrow("global install");
    expect(calls.filter(call => call.installing)).toHaveLength(0);
  });
  it("does not report success when the installer fails or leaves the old version in place", async () => {
    for (const fail of [true, false]) {
      const run = (cwd, name, args, installing) => {
        if (!installing) return manager(cwd, name, args);
        if (fail) throw new Error("permission denied");
      };
      await expect(check({ run })).rejects.toThrow(fail ? "permission denied" : "did not match");
    }
  });
});
