import { execFileSync } from "node:child_process";

export class NotAGitRepoError extends Error {
  constructor(cwd: string) {
    super(`"${cwd}" does not appear to be inside a git working tree.`);
    this.name = "NotAGitRepoError";
  }
}

export class GitCommandError extends Error {
  constructor(command: string[], stderr: string) {
    super(`git ${command.join(" ")} failed: ${stderr.trim()}`);
    this.name = "GitCommandError";
  }
}

function runGit(args: string[], cwd: string): string {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const anyErr = err as { stderr?: Buffer | string; message?: string };
    const stderr =
      typeof anyErr.stderr === "string"
        ? anyErr.stderr
        : anyErr.stderr?.toString("utf8") ?? anyErr.message ?? String(err);
    throw new GitCommandError(args, stderr);
  }
}

/** Splits git's NUL-terminated -z output into a clean array of paths. */
function splitNulSeparated(output: string): string[] {
  return output.split("\0").filter((entry) => entry.length > 0);
}

/**
 * Resolves the top-level directory of the git working tree containing `cwd`.
 * Throws NotAGitRepoError if `cwd` is not inside a git working tree.
 */
export function getRepoRoot(cwd: string): string {
  try {
    const out = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return out.trim();
  } catch {
    throw new NotAGitRepoError(cwd);
  }
}

/**
 * Files that are tracked by git (already committed to the index) but that
 * also match the repo's current .gitignore rules. This is exactly what
 * `git ls-files -ci --exclude-standard` reports: cached (tracked) files
 * that are also ignored.
 */
export function getTrackedIgnoredFiles(repoRoot: string): string[] {
  const out = runGit(
    ["ls-files", "-ci", "--exclude-standard", "-z"],
    repoRoot
  );
  return splitNulSeparated(out);
}

/**
 * Untracked files that are NOT already covered by .gitignore (or any other
 * exclude mechanism git knows about). These are candidates for the junk
 * heuristics layered on top in rules.ts.
 */
export function getUntrackedFiles(repoRoot: string): string[] {
  const out = runGit(
    ["ls-files", "--others", "--exclude-standard", "-z"],
    repoRoot
  );
  return splitNulSeparated(out);
}

/**
 * Removes a file from the index only (`git rm --cached`), leaving the
 * working tree copy untouched. Path is relative to repoRoot.
 */
export function unstageFile(repoRoot: string, relativePath: string): void {
  runGit(["rm", "--cached", "--quiet", "--", relativePath], repoRoot);
}
