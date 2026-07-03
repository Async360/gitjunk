import { formatBytes } from "./audit";
import type { AuditResult, FixResult } from "./types";

export function formatAuditJson(result: AuditResult): string {
  return JSON.stringify(
    {
      repoRoot: result.repoRoot,
      maxSize: result.maxSize,
      trackedIgnored: result.trackedIgnored,
      untrackedJunk: result.untrackedJunk,
      clean: result.trackedIgnored.length === 0 && result.untrackedJunk.length === 0,
    },
    null,
    2
  );
}

export function formatAuditText(result: AuditResult): string {
  const lines: string[] = [];
  const { trackedIgnored, untrackedJunk } = result;

  lines.push(`gitjunk report for ${result.repoRoot}`);
  lines.push("");

  lines.push(`Tracked but gitignored (${trackedIgnored.length})`);
  if (trackedIgnored.length === 0) {
    lines.push("  none");
  } else {
    lines.push(
      "  These files are already committed to git, but your current .gitignore"
    );
    lines.push(
      "  rules would exclude them if they weren't already tracked. They were"
    );
    lines.push(
      "  probably committed before the .gitignore rule existed. Run with"
    );
    lines.push("  --fix to remove them from the index (git rm --cached).");
    lines.push("");
    for (const file of trackedIgnored) {
      lines.push(`  - ${file}`);
    }
  }
  lines.push("");

  lines.push(`Untracked junk (${untrackedJunk.length})`);
  if (untrackedJunk.length === 0) {
    lines.push("  none");
  } else {
    lines.push(
      "  These files are not tracked and not yet covered by .gitignore, but"
    );
    lines.push(
      "  look like build artifacts, OS cruft, or oversized files. Run with"
    );
    lines.push(
      "  --fix to add the matching patterns to .gitignore (files are never"
    );
    lines.push("  deleted).");
    lines.push("");
    for (const finding of untrackedJunk) {
      const sizeNote = finding.size !== undefined ? ` [${formatBytes(finding.size)}]` : "";
      lines.push(`  - ${finding.path}${sizeNote}`);
      lines.push(`      ${finding.reasons.join(", ")}`);
    }
  }
  lines.push("");

  const clean = trackedIgnored.length === 0 && untrackedJunk.length === 0;
  lines.push(clean ? "Clean. Nothing to report." : "Findings above. Run `gitjunk --fix` to remediate what's safe to automate.");

  return lines.join("\n");
}

export function formatFixJson(fixResult: FixResult): string {
  return JSON.stringify(fixResult, null, 2);
}

export function formatFixText(fixResult: FixResult): string {
  const lines: string[] = [];

  lines.push("gitjunk --fix");
  lines.push("");

  lines.push(`Unstaged ${fixResult.unstaged.length} file(s) (git rm --cached):`);
  if (fixResult.unstaged.length === 0) {
    lines.push("  none");
  } else {
    for (const file of fixResult.unstaged) {
      lines.push(`  - ${file}`);
    }
  }
  if (fixResult.unstageErrors.length > 0) {
    lines.push(`Failed to unstage ${fixResult.unstageErrors.length} file(s):`);
    for (const { path: file, error } of fixResult.unstageErrors) {
      lines.push(`  - ${file}: ${error}`);
    }
  }
  lines.push("");

  if (fixResult.gitignoreAdded.length > 0) {
    lines.push(`Added ${fixResult.gitignoreAdded.length} pattern(s) to ${fixResult.gitignorePath}:`);
    for (const pattern of fixResult.gitignoreAdded) {
      lines.push(`  + ${pattern}`);
    }
  } else {
    lines.push("No new .gitignore patterns needed.");
  }
  if (fixResult.gitignoreSkipped.length > 0) {
    lines.push(`Already present, left alone: ${fixResult.gitignoreSkipped.join(", ")}`);
  }
  lines.push("");
  lines.push("Note: no files were deleted. Working tree copies of unstaged files are untouched.");

  return lines.join("\n");
}
