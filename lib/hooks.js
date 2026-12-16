import { existsSync } from "node:fs";
import { join } from "node:path";
import { getClaudeConfigDir } from "./runtime.js";
import { isRecord, readJson, saveJson } from "./storage.js";

const HOOK_COMMAND = "npx buddy-reroll --apply-hook";
const isOurs = (hook) => hook === HOOK_COMMAND || (hook?.type === "command" && hook.command === HOOK_COMMAND);

export function getSettingsPath() {
  return join(getClaudeConfigDir(), "settings.json");
}

function withoutLegacyHook(path) {
  if (!existsSync(path)) return null;
  const { data, raw } = readJson(path);
  const entries = data.hooks?.SessionStart;
  if (entries === undefined) return null;
  if (!isRecord(data.hooks) || !Array.isArray(entries)) throw new Error("Invalid SessionStart settings.");
  let found = false;
  const kept = [];
  for (const entry of entries) {
    if (isOurs(entry)) { found = true; continue; }
    if (Array.isArray(entry?.hooks) && entry.hooks.some(isOurs)) {
      found = true;
      const hooks = entry.hooks.filter(h => !isOurs(h));
      if (hooks.length) kept.push({ ...entry, hooks });
    } else {
      kept.push(entry);
    }
  }
  if (!found) return null;
  if (kept.length) data.hooks.SessionStart = kept;
  else delete data.hooks.SessionStart;
  if (!Object.keys(data.hooks).length) delete data.hooks;
  return { data, raw };
}

export function isHookInstalled(path = getSettingsPath()) {
  return withoutLegacyHook(path) !== null;
}

export function removeHook(path = getSettingsPath()) {
  const change = withoutLegacyHook(path);
  if (!change) return false;
  saveJson(path, change.data, change.raw);
  return true;
}

export function readStoredSalt() {
  const path = join(getClaudeConfigDir(), ".buddy-reroll.json");
  if (!existsSync(path)) return null;
  const { salt } = readJson(path).data;
  if (typeof salt !== "string" || !/^[A-Za-z0-9_-]{15}$/.test(salt)) throw new Error("Invalid legacy buddy salt.");
  return salt;
}
