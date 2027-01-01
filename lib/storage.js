import {
  closeSync, existsSync, fchmodSync, linkSync, lstatSync, openSync, readFileSync, renameSync,
  unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { findConfigPath, getClaudeConfigDir } from "./runtime.js";

export function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function readJson(path) {
  const raw = readFileSync(path, "utf8");
  let data;
  try { data = JSON.parse(raw); } catch {}
  if (!isRecord(data)) throw new Error(`Invalid JSON object in ${path}. No changes made.`);
  return { raw, data };
}

// Stage beside the destination. Never follow an existing .tmp or overwrite a
// backup. Recheck the snapshot just before publishing a replacement.
export function saveText(path, value, previous, mode = 0o600) {
  const temp = `${path}.${randomUUID()}.tmp`;
  const fd = openSync(temp, "wx", mode);
  try {
    try {
      writeFileSync(fd, value);
      if (mode !== 0o600) fchmodSync(fd, mode);
    } finally {
      closeSync(fd);
    }
    if (previous === undefined) {
      linkSync(temp, path);
    } else {
      if (!lstatSync(path).isFile() || readFileSync(path, "utf8") !== previous) {
        throw new Error(`File changed or is a symlink: ${path}. Retry with Claude Code closed.`);
      }
      renameSync(temp, path);
      return;
    }
  } finally {
    try { unlinkSync(temp); } catch (err) { if (err.code !== "ENOENT") throw err; }
  }
}

export function saveJson(path, data, previous) {
  saveText(path, JSON.stringify(data, null, 2) + "\n", previous);
}

export function isSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
}

export const NO_APRIL_SEED = "No valid saved April seed for this account. Check /buddy in Claude Code.";

export function loadProfile() {
  const configPath = findConfigPath();
  if (!configPath) throw new Error("Claude config missing. Sign in to Claude Code or check CLAUDE_CONFIG_DIR.");
  const accountId = readJson(configPath).data.oauthAccount?.accountUuid;
  if (typeof accountId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(accountId)) {
    throw new Error("No Claude account UUID. Sign in to Claude Code first.");
  }

  const directory = join(getClaudeConfigDir(), "cc-plugin-buddy");
  const path = join(directory, "buddies.json");
  if (!existsSync(path)) throw new Error(`No collection at ${path}. Open /buddy in Claude Code first.`);
  const { raw, data } = readJson(path);
  if (!isRecord(data.accounts) || !Object.hasOwn(data.accounts, accountId) || !isRecord(data.accounts[accountId])) {
    throw new Error("No collection for the signed-in account. Open /buddy in Claude Code first.");
  }
  const account = data.accounts[accountId];
  const backupPath = join(directory, `.buddy-reroll-april-${accountId}.json`);
  // A valid seed supports preview and reroll. Only /buddy confirms card availability.
  const april = isRecord(account.april) && isSeed(account.april.seed);
  const winter = isRecord(account.hatches) && isRecord(account.hatches["winter-2026"]);
  const active = ["april-2026", "winter-2026"].includes(account.active) ? account.active.split("-")[0] : null;
  return { configPath, accountId, path, backupPath, raw, data, account, april, winter, active };
}

export function assertUnchanged(profile) {
  const fresh = loadProfile();
  if (fresh.accountId !== profile.accountId || fresh.path !== profile.path || fresh.raw !== profile.raw) {
    throw new Error("Account or Buddy collection changed. Recheck --current and try again.");
  }
  return fresh;
}

export function saveApril(profile, seed, { restore = false } = {}) {
  if (!profile.april) throw new Error(NO_APRIL_SEED);
  const { path, backupPath, accountId } = profile;
  const lock = path + ".buddy-reroll.lock";
  const fd = openSync(lock, "wx", 0o600);
  try {
    const fresh = assertUnchanged(profile);
    const current = fresh.account.april.seed;
    if (restore || existsSync(backupPath)) {
      if (!existsSync(backupPath)) throw new Error("No April backup for this account.");
      const backup = readJson(backupPath).data;
      if (backup.accountId !== accountId || !isSeed(backup.seed)) throw new Error("Invalid April backup.");
      if (restore) seed = backup.seed;
    }
    if (!isSeed(seed)) throw new Error("Invalid April seed.");
    if (seed === current) return seed;
    if (!existsSync(backupPath)) saveJson(backupPath, { accountId, seed: current });
    fresh.account.april.seed = seed;
    saveJson(path, fresh.data, fresh.raw);
    return seed;
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}
