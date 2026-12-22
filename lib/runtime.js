import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "fs";
import { execFileSync } from "child_process";
import { basename, dirname, join, isAbsolute, resolve } from "path";
import { homedir, platform } from "os";

const MIN_BINARY_SIZE = 1_000_000;
const MAX_WRAPPER_SIZE = 64 * 1024;
const MAX_RESOLVE_DEPTH = 4;
const SHELL_EXEC_PATTERN = /^\s*exec\s+(?:"([^"]+)"|'([^']+)'|([^\s]+))(?:\s|$)/m;

function isRealBinary(candidatePath) {
  try {
    const stats = statSync(candidatePath);
    return stats.isFile() && stats.size > MIN_BINARY_SIZE;
  } catch {
    return false;
  }
}

export function getClaudeConfigDir() {
  return process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
}

export function getClaudeBinaryOverride() {
  return process.env.CLAUDE_BINARY_PATH?.trim() || null;
}

function expandShellPath(pathExpression) {
  if (!pathExpression) return null;

  const expanded = pathExpression
    .replace(/\$\{([^}]+)\}/g, (_, name) => process.env[name] ?? "")
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (_, name) => process.env[name] ?? "");

  if (expanded === "~") return homedir();
  if (expanded.startsWith("~/")) return join(homedir(), expanded.slice(2));
  return isAbsolute(expanded) ? expanded : null;
}

export function resolveClaudeExecutable(candidatePath, depth = 0, visited = new Set()) {
  if (!candidatePath || depth > MAX_RESOLVE_DEPTH) return null;

  const trimmedPath = candidatePath.trim();
  if (!trimmedPath) return null;

  let resolvedPath;
  try {
    resolvedPath = realpathSync(trimmedPath);
  } catch {
    resolvedPath = trimmedPath;
  }

  if (visited.has(resolvedPath)) return null;
  visited.add(resolvedPath);

  if (!existsSync(resolvedPath)) return null;
  if (isRealBinary(resolvedPath)) return resolvedPath;

  try {
    const stats = statSync(resolvedPath);
    if (!stats.isFile() || stats.size > MAX_WRAPPER_SIZE) return null;

    const script = readFileSync(resolvedPath, "utf-8");
    const execMatch = script.match(SHELL_EXEC_PATTERN);
    if (!execMatch) return null;

    const execTarget = expandShellPath(execMatch[1] ?? execMatch[2] ?? execMatch[3]);
    if (!execTarget) return null;

    return resolveClaudeExecutable(execTarget, depth + 1, visited);
  } catch {
    return null;
  }
}

function getPathCandidates() {
  const isWin = platform() === "win32";

  try {
    const command = isWin ? "where.exe" : "which";
    const args = isWin ? ["claude"] : ["-a", "claude"];
    return execFileSync(command, args, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    })
      .split("\n")
      .map((entry) => entry.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function getVersionCandidates() {
  const isWin = platform() === "win32";
  const versionsDirs = [
    join(homedir(), ".local", "share", "claude", "versions"),
    ...(isWin ? [join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "Claude", "versions")] : []),
  ];

  const candidates = [];
  for (const entry of versionsDirs) {
    if (!existsSync(entry)) continue;

    try {
      const stats = statSync(entry);
      if (stats.isFile()) {
        candidates.push(entry);
        continue;
      }

      const versions = readdirSync(entry)
        .filter((file) => /^\d+\.\d+\.\d+$/.test(file))
        .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
      candidates.push(...versions.map(version => join(entry, version)));
    } catch {}
  }

  return candidates;
}

export function findBinaryPath() {
  const override = getClaudeBinaryOverride();
  if (override) return resolveClaudeExecutable(override);
  for (const candidate of [...getPathCandidates(), ...getVersionCandidates()]) {
    const resolved = resolveClaudeExecutable(candidate);
    if (resolved) return resolved;
  }
  return null;
}

// Installed writes must follow the command the user actually selected. A
// fallback version or a path guessed from a wrapper is fine for inspection only.
export function activeLauncherPath() {
  const command = getClaudeBinaryOverride() || getPathCandidates()[0];
  if (!command) return null;
  const path = resolve(command);
  return join(realpathSync(dirname(path)), basename(path));
}

export function activeBinaryPath() {
  const command = activeLauncherPath();
  return command ? realpathSync(command) : null;
}

export function findConfigPath() {
  const dir = getClaudeConfigDir();
  const candidates = [
    join(dir, ".config.json"),
    process.env.CLAUDE_CONFIG_DIR ? join(dir, ".claude.json") : join(homedir(), ".claude.json"),
  ];
  return candidates.find(path => existsSync(path)) ?? null;
}
