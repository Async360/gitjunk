import * as fs from "node:fs";
import * as path from "node:path";
import { getRepoRoot, getTrackedIgnoredFiles, getUntrackedFiles } from "./git";
import { DEFAULT_JUNK_RULES } from "./rules";
import type { AuditOptions, AuditResult, UntrackedFinding } from "./types";

export const DEFAULT_MAX_SIZE = 5 * 1024 * 1024; // 5 MiB

/**
 * Applies the junk heuristics (name/dir/extension patterns, plus the
 * large-file threshold) to a single untracked, not-yet-ignored file.
 * Returns null if the file doesn't look like junk.
 */
export function classifyUntrackedFile(
  repoRoot: string,
  relativePath: string,
  maxSize: number
): UntrackedFinding | null {
  const reasons: string[] = [];
  const patterns: string[] = [];

  for (const rule of DEFAULT_JUNK_RULES) {
    if (rule.test(relativePath)) {
      reasons.push(rule.reason);
      if (!patterns.includes(rule.pattern)) {
        patterns.push(rule.pattern);
      }
    }
  }

  let size: number | undefined;
  const absolutePath = path.join(repoRoot, relativePath);
  try {
    const stat = fs.statSync(absolutePath);
    if (stat.isFile() && stat.size > maxSize) {
      size = stat.size;
      reasons.push(`larger than ${formatBytes(maxSize)} (${formatBytes(stat.size)})`);
    }
  } catch {
    // File may have been removed between listing and stat-ing; ignore.
  }

  if (reasons.length === 0) {
    return null;
  }

  const finding: UntrackedFinding = { path: relativePath, reasons, patterns };
  if (size !== undefined) {
    finding.size = size;
  }
  return finding;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const formatted = value >= 10 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted}${units[unitIndex]}`;
}

/**
 * Runs the full audit against the git repository containing `cwd`. Delegates
 * every gitignore-matching decision to the real git binary; only the
 * "is this untracked file junk" classification is our own logic.
 */
export function runAudit(cwd: string, options: Partial<AuditOptions> = {}): AuditResult {
  const maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;
  const repoRoot = getRepoRoot(cwd);

  const trackedIgnored = getTrackedIgnoredFiles(repoRoot).sort();

  const untrackedCandidates = getUntrackedFiles(repoRoot);
  const untrackedJunk: UntrackedFinding[] = [];
  for (const relativePath of untrackedCandidates) {
    const finding = classifyUntrackedFile(repoRoot, relativePath, maxSize);
    if (finding) {
      untrackedJunk.push(finding);
    }
  }
  untrackedJunk.sort((a, b) => a.path.localeCompare(b.path));

  return { repoRoot, trackedIgnored, untrackedJunk, maxSize };
}

export function isClean(result: AuditResult): boolean {
  return result.trackedIgnored.length === 0 && result.untrackedJunk.length === 0;
}
