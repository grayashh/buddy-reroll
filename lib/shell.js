import { lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { saveText } from "./storage.js";

const marker = "# >>> buddy-reroll winter >>>";
const end = "# <<< buddy-reroll winter <<<";
const quote = value => {
  if (/[\x00-\x1f\x7f]/.test(value)) throw new Error("Invalid shell integration path.");
  return "'" + value.replaceAll("'", "'\\''") + "'";
};

export function startupFile(shell = basename(process.env.SHELL ?? "")) {
  if (!["bash", "zsh"].includes(shell)) throw new Error("Winter auto requires Bash or Zsh.");
  if (shell === "zsh" && process.env.ZDOTDIR && process.env.ZDOTDIR !== homedir()) {
    throw new Error("Custom ZDOTDIR detected. Use the default shell profile for automatic updates.");
  }
  return join(homedir(), "." + shell + "rc");
}

// Run the enrolled global installation with its own runtime. Never resolve a
// project-local buddy-reroll, consume stdin, or swallow Claude's exit status.
export function shellBlock({ shell, command, runtime, cli }, statePath) {
  const lookup = shell === "zsh" ? "whence -p claude" : "type -P claude";
  return [
    "", marker,
    "if ! alias claude >/dev/null 2>&1 && ! typeset -f claude >/dev/null 2>&1; then",
    "  function claude {",
    `    if [[ -f ${quote(statePath)} && -x ${quote(runtime)} && -r ${quote(cli)} && "$(${lookup})" == ${quote(command)} ]]; then`,
    `      ${quote(runtime)} ${quote(cli)} auto sync </dev/null >/dev/null || :`,
    "    fi",
    '    command \'claude\' "$@"',
    "  }",
    "fi", end, "",
  ].join("\n");
}

export function editShell(path, block, remove = false) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.uid !== process.getuid() || info.nlink !== 1 || (info.mode & 0o6022))) {
    throw new Error(`Expected a private, user-owned startup file at ${path}.`);
  }
  const raw = info ? readFileSync(path, "utf8") : undefined;
  const text = raw ?? "";
  if (text.includes("\uFFFD") || text.includes("\0")) throw new Error(`Expected UTF-8 text in ${path}.`);
  const rest = text.replace(block, "");
  if (rest.includes(marker) || rest.includes(end)) throw new Error(`Modified buddy-reroll block in ${path}. Check it manually.`);
  const next = remove ? rest : rest + block;
  if (text !== next) saveText(path, next, raw, info ? info.mode & 0o777 : 0o600);
}
