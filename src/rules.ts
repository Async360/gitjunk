import type { JunkRule } from "./types";

function segments(relativePath: string): string[] {
  return relativePath.split("/");
}

function basename(relativePath: string): string {
  const parts = segments(relativePath);
  return parts[parts.length - 1];
}

/** Matches when any path component (a directory the file lives under, or the
 * file itself) equals `name`. Covers both "node_modules/foo.js" and the
 * (rare, git normally won't report it) bare directory entry itself. */
function dirRule(name: string): JunkRule {
  return {
    reason: `inside a ${name}/ directory`,
    pattern: `${name}/`,
    test: (relativePath: string) => segments(relativePath).includes(name),
  };
}

function exactFileRule(name: string): JunkRule {
  return {
    reason: `matches ${name}`,
    pattern: name,
    test: (relativePath: string) => basename(relativePath) === name,
  };
}

function extensionRule(extension: string): JunkRule {
  const suffix = extension.startsWith(".") ? extension : `.${extension}`;
  return {
    reason: `matches *${suffix}`,
    pattern: `*${suffix}`,
    test: (relativePath: string) => basename(relativePath).endsWith(suffix),
  };
}

/**
 * The default set of "this is almost certainly junk" heuristics. Each rule
 * carries the canonical .gitignore pattern that would suppress it, so --fix
 * can offer to append exactly that pattern.
 */
export const DEFAULT_JUNK_RULES: JunkRule[] = [
  dirRule("node_modules"),
  dirRule("dist"),
  dirRule("build"),
  dirRule("__pycache__"),
  dirRule("venv"),
  dirRule(".venv"),
  exactFileRule(".env"),
  exactFileRule(".DS_Store"),
  extensionRule(".log"),
  extensionRule(".pyc"),
  extensionRule(".class"),
  extensionRule(".o"),
];
