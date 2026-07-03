export { runAudit, classifyUntrackedFile, isClean, formatBytes, DEFAULT_MAX_SIZE } from "./audit";
export { applyFix } from "./fix";
export { formatAuditJson, formatAuditText, formatFixJson, formatFixText } from "./format";
export { getRepoRoot, getTrackedIgnoredFiles, getUntrackedFiles, unstageFile, NotAGitRepoError, GitCommandError } from "./git";
export { DEFAULT_JUNK_RULES } from "./rules";
export type { AuditOptions, AuditResult, FixResult, UntrackedFinding, JunkRule } from "./types";
