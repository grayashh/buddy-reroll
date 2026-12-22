import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, linkSync, lstatSync, openSync, readFileSync, readSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { findBinaryPath } from "./runtime.js";
import { readStoredSalt } from "./hooks.js";
import { WINTER_PREFIX } from "./companion.js";

export const WINTER_SALT = "friend-2026-1201-11294";
const APRIL_SALT = "friend-2026-401";
// This is a diagnostic boundary, never an upper bound on compatible patches.
const LAST_TESTED_PATCH = 355;
const patchNumber = version => Number(/^2\.1\.([1-9]\d*)$/.exec(version)?.[1]);

export function winterBuildNotice(version) {
  return patchNumber(version) > LAST_TESTED_PATCH
    ? `Claude Code ${version} matches the Winter format. This patch is untested. Check the result in /buddy.`
    : null;
}

export function locateWinter(data, legacySalt = null) {
  const banner = " (Claude Code)";
  const end = data.indexOf(banner);
  const version = end < 0 ? null : data.toString("latin1", Math.max(0, end - 32), end).match(/[\d.]+$/)?.[0];
  const patch = patchNumber(version);
  if (!Number.isSafeInteger(patch) || !(patch === 347 || patch === 348 || patch >= 351) ||
      data.indexOf(banner, end + 1) !== -1) {
    throw new Error(`Unsupported Claude Code build${version ? " " + version : ""}. Expected 2.1.347, 2.1.348 or a compatible 2.1.x patch from 2.1.351 onward.`);
  }
  for (const marker of ["cc-plugin-buddy", "buddies.json", "winter-2026", "april-2026"]) {
    if (!data.includes(marker)) throw new Error(`Claude Code ${version} is missing the ${marker} marker. No changes made.`);
  }

  // 0.3.x could replace the first 15 bytes of the 22-byte Winter salt on a
  // second startup. Recognize only the exact stored value with its intact tail.
  const legacy = legacySalt && /^[\w-]{15}$/.test(legacySalt) ? legacySalt : null;
  const damaged = legacy && legacy + WINTER_SALT.slice(APRIL_SALT.length);
  const candidates = [WINTER_SALT, WINTER_PREFIX];
  if (damaged && damaged !== WINTER_SALT) candidates.push(damaged);
  const hits = [];
  for (const marker of candidates) {
    const offset = data.indexOf(marker);
    if (offset < 0) continue;
    if (data.indexOf(marker, offset + 1) !== -1) throw new Error("Ambiguous Winter salt.");
    hits.push(offset);
  }
  if (hits.length !== 1) throw new Error("Missing or ambiguous Winter salt. Use a clean supported Claude Code installation.");
  const offset = hits[0];
  const salt = data.toString("latin1", offset, offset + WINTER_SALT.length);
  if (salt !== WINTER_SALT && salt !== damaged && !/^buddy-reroll-w[0-9a-f]{8}$/.test(salt)) {
    throw new Error("Unrecognized Winter salt.");
  }
  const firstApril = data.indexOf(APRIL_SALT);
  if (firstApril !== -1 && data.indexOf(APRIL_SALT, firstApril + 1) !== -1) {
    throw new Error("Ambiguous April marker. No changes made.");
  }
  const april = firstApril !== -1 ? APRIL_SALT : legacy;
  // A legacy-patched winter string starts with the old April replacement.
  // Require another occurrence outside that range for the actual April slot.
  if (!april || !(data.subarray(0, offset).includes(april) || data.subarray(offset + salt.length).includes(april))) {
    throw new Error("Missing April marker. Use a clean supported Claude Code installation.");
  }
  return { version, salt, offset, legacyPatch: salt === damaged || april !== APRIL_SALT };
}

export const digest = (data) => createHash("sha256").update(data).digest("hex");

export function inspectWinter(path = findBinaryPath()) {
  if (!path) throw new Error("Cannot find Claude Code. Check CLAUDE_BINARY_PATH.");
  const data = readFileSync(path);
  const header = data.toString("hex", 0, 4);
  if (!["cffaedfe", "feedfacf", "7f454c46"].includes(header) && !header.startsWith("4d5a")) {
    throw new Error("Winter needs a native Claude Code executable. Check CLAUDE_BINARY_PATH.");
  }
  const legacy = data.includes(APRIL_SALT) && (data.includes(WINTER_SALT) || data.includes(WINTER_PREFIX))
    ? null : readStoredSalt();
  return { path, ...locateWinter(data, legacy), digest: digest(data) };
}

export function readWinterCopy(path) {
  const { salt } = inspectWinter(path);
  if (!/^buddy-reroll-w[0-9a-f]{8}$/.test(salt)) throw new Error("Use a Winter copy exported by buddy-reroll.");
  return salt;
}

// Suggest a name without reserving it. Even a dangling symlink owns its name.
// exportWinter rechecks at save time and linkSync handles a last-minute race.
export function suggestOutput(output = process.platform === "win32" ? "./claude-buddy.exe" : "./claude-buddy") {
  const ext = extname(output);
  const base = output.slice(0, output.length - ext.length);
  let candidate = output;
  for (let n = 2; lstatSync(candidate, { throwIfNoEntry: false }); n++) {
    candidate = `${base}-${n}${ext}`;
  }
  return candidate;
}

export function checkOutput(output) {
  if (!output?.trim()) throw new Error("Choose a new path for --output.");
  const suggested = suggestOutput(output);
  if (suggested !== output) throw new Error(`Refusing to overwrite ${output}. Try --output ${suggested} or --dry-run.`);
}

// Create an independent, user-only executable. No rename over an installation,
// no changes to the .app, its symlinks, the login, or the collection.
export function exportWinter(source, salt, output) {
  checkOutput(output);
  if (!/^buddy-reroll-w[0-9a-f]{8}$/.test(salt)) throw new Error("Invalid Winter salt.");
  const data = readFileSync(source.path);
  const slot = data.subarray(source.offset, source.offset + salt.length);
  if (digest(data) !== source.digest || !slot.equals(Buffer.from(source.salt))) {
    throw new Error("Claude Code changed during the search. Retry with the new version.");
  }
  slot.write(salt, "ascii");
  const dest = resolve(output);
  const temp = dest + "." + randomUUID() + ".tmp";
  const fd = openSync(temp, "wx", 0o700);
  try {
    try {
      writeFileSync(fd, data);
    } finally {
      closeSync(fd);
    }
    if (process.platform === "darwin") {
      const options = { stdio: "pipe", timeout: 60_000 };
      execFileSync("/usr/bin/codesign", ["--force", "--sign", "-", temp], options);
      execFileSync("/usr/bin/codesign", ["--verify", "--strict", temp], options);
    }
    const check = openSync(temp, "r");
    try {
      const bytes = Buffer.alloc(salt.length);
      readSync(check, bytes, 0, bytes.length, source.offset);
      if (!bytes.equals(Buffer.from(salt))) throw new Error("Could not verify the Winter copy.");
    } finally {
      closeSync(check);
    }
    linkSync(temp, dest);
    return dest;
  } finally {
    unlinkSync(temp);
  }
}
