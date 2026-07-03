import * as fs from "node:fs";
import * as path from "node:path";
import { unstageFile } from "./git";
import type { AuditResult, FixResult } from "./types";

const APPEND_HEADER = "# added by gitjunk --fix";

function readGitignoreLines(gitignorePath: string): string[] {
  if (!fs.existsSync(gitignorePath)) {
    return [];
  }
  return fs
    .readFileSync(gitignorePath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim());
}

/**
 * Applies the two safe, opt-in remediations:
 *  - unstages (git rm --cached) every file that is tracked but gitignored,
 *    leaving the working tree copy alone.
 *  - appends any missing .gitignore patterns implicated by the detected
 *    untracked junk. Never deletes or moves any file.
 */
export function applyFix(result: AuditResult): FixResult {
  const fixResult: FixResult = {
    unstaged: [],
    unstageErrors: [],
    gitignoreAdded: [],
    gitignoreSkipped: [],
    gitignorePath: path.join(result.repoRoot, ".gitignore"),
    gitignoreChanged: false,
  };

  for (const relativePath of result.trackedIgnored) {
    try {
      unstageFile(result.repoRoot, relativePath);
      fixResult.unstaged.push(relativePath);
    } catch (err) {
      fixResult.unstageErrors.push({
        path: relativePath,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const impliedPatterns: string[] = [];
  for (const finding of result.untrackedJunk) {
    for (const pattern of finding.patterns) {
      if (!impliedPatterns.includes(pattern)) {
        impliedPatterns.push(pattern);
      }
    }
  }

  if (impliedPatterns.length > 0) {
    const existingLines = readGitignoreLines(fixResult.gitignorePath);
    const existingSet = new Set(existingLines);

    const toAdd = impliedPatterns.filter((p) => !existingSet.has(p));
    const alreadyPresent = impliedPatterns.filter((p) => existingSet.has(p));
    fixResult.gitignoreSkipped = alreadyPresent;

    if (toAdd.length > 0) {
      const existingContent = fs.existsSync(fixResult.gitignorePath)
        ? fs.readFileSync(fixResult.gitignorePath, "utf8")
        : "";
      const needsLeadingNewline = existingContent.length > 0 && !existingContent.endsWith("\n");
      const needsHeader = !existingLines.includes(APPEND_HEADER);

      const linesToAppend: string[] = [];
      if (needsHeader) {
        linesToAppend.push(APPEND_HEADER);
      }
      linesToAppend.push(...toAdd);

      const suffix = (needsLeadingNewline ? "\n" : "") + linesToAppend.join("\n") + "\n";
      fs.writeFileSync(fixResult.gitignorePath, existingContent + suffix, "utf8");

      fixResult.gitignoreAdded = toAdd;
      fixResult.gitignoreChanged = true;
    }
  }

  return fixResult;
}
