export interface JunkRule {
  /** Human readable reason shown in reports, e.g. "matches node_modules/" */
  reason: string;
  /** The literal pattern that would be appended to .gitignore for this rule. */
  pattern: string;
  /** Returns true if the given repo-relative posix path matches this rule. */
  test(relativePath: string): boolean;
}

export interface UntrackedFinding {
  path: string;
  /** Human readable reasons this file was flagged (pattern match and/or size). */
  reasons: string[];
  /** .gitignore patterns implicated by this finding (may be empty for size-only findings). */
  patterns: string[];
  /** File size in bytes, present when the large-file heuristic contributed to the finding. */
  size?: number;
}

export interface AuditOptions {
  /** Large file threshold in bytes. Defaults to 5 MiB. */
  maxSize: number;
}

export interface AuditResult {
  repoRoot: string;
  trackedIgnored: string[];
  untrackedJunk: UntrackedFinding[];
  maxSize: number;
}

export interface FixResult {
  /** Files successfully removed from the index via `git rm --cached`. */
  unstaged: string[];
  /** Files we tried to unstage but failed on, with the error message. */
  unstageErrors: { path: string; error: string }[];
  /** Gitignore patterns newly appended. */
  gitignoreAdded: string[];
  /** Gitignore patterns that were already present and left alone. */
  gitignoreSkipped: string[];
  /** Path to the .gitignore file that was written to (even if nothing changed). */
  gitignorePath: string;
  /** True if .gitignore was actually modified on disk. */
  gitignoreChanged: boolean;
}
