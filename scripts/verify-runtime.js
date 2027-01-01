// Exercise the shipped CLI, including its worker entry point, without ever
// falling back to the developer's own Claude Code executable or profile.
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createTestApp } from "tui";
import { rollFromSeed } from "../lib/companion.js";
import { WINTER_SALT } from "../lib/winter.js";

const entry = fileURLToPath(new URL("../index.js", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "buddy-cli-"));
const binary = join(dir, "claude");
const collection = join(dir, "cc-plugin-buddy", "buddies.json");
const login = join(dir, ".claude.json");
const settings = join(dir, "settings.json");
const account = { hatches: { "winter-2026": {} }, active: "winter-2026", april: { seed: 42, hadCompanion: false } };
const original = { accounts: { "test-user": account }, hints: { "winter-2026": 3, "april-2026": 0 } };
const fixture = Buffer.concat([
  Buffer.from([0x7f, 0x45, 0x4c, 0x46]),
  Buffer.from("2.1.352 (Claude Code) cc-plugin-buddy buddies.json april-2026 winter-2026 friend-2026-401 " + WINTER_SALT),
  Buffer.alloc(1_000_001),
]);

function cli(args, success = true, source = binary) {
  const result = spawnSync(process.execPath, [entry, ...args], {
    env: { ...process.env, HOME: dir, CLAUDE_CONFIG_DIR: dir, CLAUDE_BINARY_PATH: source, NO_COLOR: "1" },
    cwd: dir, encoding: "utf8", timeout: 20_000,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, success ? 0 : 1, args.join(" ") + "\n" + result.stdout + result.stderr);
  return result.stdout + result.stderr;
}

try {
  const { createPicker } = await import("../dist/ui.js");
  const app = createTestApp(createPicker({
    seasons: ["april", "winter"], initial: "winter", dryRun: true,
    getSeason: season => ({ currentRoll: rollFromSeed(42, season) }),
  }, () => {}));
  app.press("right");
  assert.ok(app.find("Husky") && app.find("Yak"));
  app.resize(52, 18);
  app.press("tab");
  assert.ok(app.find("Turtle"));
  assert.match(cli(["auto", "status"]), /Winter auto: off/);
  assert.match(cli(["auto", "--help"]), /on\|off/);
  cli(["auto", "sync"]);
  cli(["auto", "sync", "--apply"], false);
  cli(["auto", "bogus"], false);
  // No Claude profile, executable or network is needed to parse update options.
  assert.match(cli(["update", "--help"]), /buddy-reroll update/);
  cli(["update", "--restore"], false);
  cli(["update", "--species", "dragon"], false);
  cli(["update", "latest"], false);
  cli(["updat"], false);
  assert.deepEqual(readdirSync(dir), []);
  mkdirSync(join(dir, "cc-plugin-buddy"));
  writeFileSync(collection, JSON.stringify(original));
  writeFileSync(login, JSON.stringify({ oauthAccount: { accountUuid: "test-user" }, companion: { name: "kept" } }));
  writeFileSync(settings, '{"hooks":{"SessionStart":["npx buddy-reroll --apply-hook"]}}');
  writeFileSync(join(dir, ".buddy-reroll.json"), JSON.stringify({ salt: "abcdefghijklmno" }));
  writeFileSync(binary, fixture);
  writeFileSync(binary + ".backup", "not a trusted backup");
  const before = [login, settings, collection, binary].map(path => readFileSync(path));

  const diagnosis = cli(["--doctor"]);
  assert.match(diagnosis, /Old SessionStart/);
  assert.match(diagnosis, /April: saved seed \(hadCompanion=false\)/);
  assert.match(diagnosis, /April availability: unverified.*"missed"/);
  assert.match(diagnosis, /Winter source: .*\(2\.1\.352\)/);
  assert.match(cli(["--current"]), /April 2026 \(saved seed\).*turtle.*Winter 2026 \(active\).*snow-globe/s);
  assert.doesNotMatch(cli(["--current", "--season", "winter"]), /missed/);
  assert.match(cli(["--no-shiny", "--dry-run"]), /Already matches/);
  assert.match(cli(["--species", "arctic fox", "--rarity", "legendary", "--no-shiny", "--dry-run"]), /arctic-fox \/ legendary/);
  const occupied = ["--season", "winter", "--species", "yeti", "--output", "./claude-buddy"];
  writeFileSync(join(dir, "claude-buddy"), "keep");
  const beforePreview = readdirSync(dir);
  assert.match(cli([...occupied, "--dry-run"]), /yeti \/.*DEBUGGING.*Nothing saved/s);
  assert.match(cli(occupied, false), /Refusing to overwrite .*Try --output .\/claude-buddy-2/);
  assert.deepEqual(readdirSync(dir), beforePreview);
  assert.equal(readFileSync(join(dir, "claude-buddy"), "utf8"), "keep");
  cli(["--season", "april", "--species", "cat", "--dry-run", "--output", "./claude-buddy"], false);
  assert.match(cli(["--season", "april", "--species", "cat", "--dry-run"]), /cat \//);
  assert.match(cli(["--from-legacy", "--dry-run"]), /Preview only.*"missed"/s);
  cli(["--apply-hook"]);
  cli(["--shiny", "--no-shiny"], false);
  cli(["--shiny=false"], false);
  cli(["--shniy"], false);
  cli(["--restore", "--dry-run"], false);
  cli(["--rarity", "common", "--hat", "earmuffs"], false);
  cli(["--species", "yeti"], false);
  cli(["--season", "april", "--apply", "--species", "cat"], false);
  cli(["--species", "yeti", "--apply", "--dry-run"], false);
  cli(["--apply", "--output", "./new", "--species", "yeti"], false);
  cli(["--from-copy", binary, "--species", "yeti"], false);
  cli(["--from-copy", binary, "--dry-run"], false);
  cli(["--from-copy", binary, "--season", "april"], false);
  cli(["--from-copy", binary, "--restore"], false);
  cli(["--apply", "--current"], false);
  cli(["--species", "yeti", "--output", binary], false);
  cli(["--hook"], false);
  assert.deepEqual([login, settings, collection, binary].map(path => readFileSync(path)), before);
  assert.deepEqual(readdirSync(join(dir, "cc-plugin-buddy")), ["buddies.json"]);

  // codesign on macOS needs a real Mach-O. The synthetic copy test runs in Linux CI.
  if (process.platform === "linux") {
    const dest = join(dir, "export");
    cli(["--species", "yeti", "--output", dest]);
    assert.match(cli(["--current"], true, dest), /yeti \//);
    assert.match(cli(["--from-copy", dest, "--dry-run"]), /yeti \/.*Nothing saved/s);
    const copy = readFileSync(dest);
    const offset = fixture.indexOf(WINTER_SALT);
    copy.write(WINTER_SALT, offset);
    assert.deepEqual(copy, fixture);
  }

  cli(["--unhook"]);
  assert.deepEqual(JSON.parse(readFileSync(settings)), {});
  account.active = "april-2026";
  account.april.hadCompanion = true;
  writeFileSync(collection, JSON.stringify(original));
  assert.doesNotMatch(cli(["--current", "--season", "april"]), /missed/);
  delete account.april.hadCompanion;
  writeFileSync(collection, JSON.stringify(original));
  assert.match(cli(["--doctor"]), /hadCompanion=unknown.*"missed"/s);
  account.april.hadCompanion = false;
  writeFileSync(collection, JSON.stringify(original));
  const april = cli(["--current", "--season", "april"]);
  assert.match(april, /April 2026 \(saved seed, marked active\).*turtle/s);
  assert.match(april, /won't unlock a "missed" card/);
  assert.match(cli(["--species", "penguin", "--hat", "tinyduck", "--dry-run"]), /penguin .*hat:tinyduck/s);
  assert.equal(readFileSync(collection, "utf8"), JSON.stringify(original));
  const saved = cli(["--season", "april", "--species", "dragon", "--shiny", "--peak", "wisdom", "--dump", "chaos"]);
  assert.match(saved, /April seed saved/);
  assert.match(saved, /"missed"/);
  assert.equal(JSON.parse(readFileSync(collection)).accounts["test-user"].april.hadCompanion, false);
  assert.match(cli(["--current", "--season", "april"]), /dragon.*shiny/s);
  cli(["--from-legacy"]);
  cli(["--restore"]);
  assert.deepEqual(JSON.parse(readFileSync(collection)), original);
  assert.deepEqual(readFileSync(login), before[0]);
  assert.deepEqual(readFileSync(binary), fixture);
  const later = Buffer.from(fixture);
  later.write("2.1.999", later.indexOf("2.1.352"));
  writeFileSync(binary, later);
  assert.match(cli(["--doctor"]), /2\.1\.999.*untested/s);
  assert.match(cli(["--season", "winter", "--species", "yeti", "--dry-run"]), /yeti \/.*Nothing saved/s);
  assert.deepEqual(readFileSync(binary), later);
  later.write("changed", later.indexOf(WINTER_SALT));
  writeFileSync(binary, later);
  assert.match(cli(["--season", "winter", "--species", "yeti", "--apply"], false), /Winter salt/);
  assert.deepEqual(readFileSync(binary), later);
  writeFileSync(binary, Buffer.alloc(1_000_001));
  cli(["--current"], false);
  assert.deepEqual(readFileSync(binary), Buffer.alloc(1_000_001));
  assert.equal(readFileSync(binary + ".backup", "utf8"), "not a trusted backup");
  console.log(`Isolated CLI checks passed on ${process.execPath}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
