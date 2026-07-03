import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAudit, isClean, DEFAULT_MAX_SIZE } from "../src/audit";
import { applyFix } from "../src/fix";
import { getRepoRoot, NotAGitRepoError } from "../src/git";
import { main } from "../src/cli";
import {
  createTempRepo,
  gitAdd,
  gitCommit,
  removeTempRepo,
  run,
  writeFile,
  writeFileOfSize,
} from "./helpers";

describe("runAudit", () => {
  let repoDir: string;

  beforeEach(() => {
    repoDir = createTempRepo();
  });

  afterEach(() => {
    removeTempRepo(repoDir);
  });

  it("reports a clean repo as clean", () => {
    writeFile(repoDir, "README.md", "# hello\n");
    gitAdd(repoDir, "README.md");
    gitCommit(repoDir, "initial commit");

    const result = runAudit(repoDir);

    expect(result.trackedIgnored).toEqual([]);
    expect(result.untrackedJunk).toEqual([]);
    expect(isClean(result)).toBe(true);
  });

  it("flags a file that was committed before .gitignore excluded it", () => {
    writeFile(repoDir, "config/secrets.env", "API_KEY=xyz\n");
    gitAdd(repoDir, "config/secrets.env");
    gitCommit(repoDir, "add secrets file (oops)");

    writeFile(repoDir, ".gitignore", "config/secrets.env\n");
    gitAdd(repoDir, ".gitignore");
    gitCommit(repoDir, "add gitignore");

    const result = runAudit(repoDir);

    expect(result.trackedIgnored).toEqual(["config/secrets.env"]);
    expect(isClean(result)).toBe(false);
  });

  it("flags an untracked node_modules folder as junk with the right pattern", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");

    writeFile(repoDir, "node_modules/left-pad/index.js", "module.exports = () => {};\n");

    const result = runAudit(repoDir);

    expect(result.untrackedJunk).toHaveLength(1);
    expect(result.untrackedJunk[0].path).toBe("node_modules/left-pad/index.js");
    expect(result.untrackedJunk[0].patterns).toContain("node_modules/");
  });

  it("flags an oversized untracked file using the configured threshold", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");

    // Use a tiny threshold instead of a real 5MB+ file so the test stays fast.
    writeFileOfSize(repoDir, "dump.bin", 2048);

    const clean = runAudit(repoDir, { maxSize: 4096 });
    expect(clean.untrackedJunk).toEqual([]);

    const flagged = runAudit(repoDir, { maxSize: 1024 });
    expect(flagged.untrackedJunk).toHaveLength(1);
    expect(flagged.untrackedJunk[0].path).toBe("dump.bin");
    expect(flagged.untrackedJunk[0].size).toBe(2048);
    expect(flagged.untrackedJunk[0].patterns).toEqual([]);
  });

  it("does not flag untracked files that are already covered by .gitignore", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");

    writeFile(repoDir, ".gitignore", "node_modules/\n");
    gitAdd(repoDir, ".gitignore");
    gitCommit(repoDir, "add gitignore");

    writeFile(repoDir, "node_modules/left-pad/index.js", "module.exports = () => {};\n");

    const result = runAudit(repoDir);
    expect(result.untrackedJunk).toEqual([]);
  });

  it("throws NotAGitRepoError outside of a git working tree", () => {
    const nonRepoDir = fs.mkdtempSync(path.join(repoDir, "..", "gitjunk-nonrepo-"));
    try {
      expect(() => getRepoRoot(nonRepoDir)).toThrow(NotAGitRepoError);
      expect(() => runAudit(nonRepoDir)).toThrow(NotAGitRepoError);
    } finally {
      fs.rmSync(nonRepoDir, { recursive: true, force: true });
    }
  });
});

describe("applyFix", () => {
  let repoDir: string;

  beforeEach(() => {
    repoDir = createTempRepo();
  });

  afterEach(() => {
    removeTempRepo(repoDir);
  });

  it("unstages tracked-but-gitignored files without touching the working tree copy", () => {
    writeFile(repoDir, "build/output.js", "console.log(1);\n");
    gitAdd(repoDir, "build/output.js");
    gitCommit(repoDir, "commit build output (oops)");

    writeFile(repoDir, ".gitignore", "build/\n");
    gitAdd(repoDir, ".gitignore");
    gitCommit(repoDir, "add gitignore");

    const before = runAudit(repoDir);
    expect(before.trackedIgnored).toEqual(["build/output.js"]);

    const fixResult = applyFix(before);

    expect(fixResult.unstaged).toEqual(["build/output.js"]);
    expect(fixResult.unstageErrors).toEqual([]);

    // File still exists on disk.
    expect(fs.existsSync(path.join(repoDir, "build/output.js"))).toBe(true);

    // No longer in the index.
    const lsFiles = run(repoDir, ["ls-files", "build/output.js"]).trim();
    expect(lsFiles).toBe("");

    // Re-auditing shows it's clean now (it's untracked but still matches
    // .gitignore, so it won't show up as untracked junk either).
    const after = runAudit(repoDir);
    expect(after.trackedIgnored).toEqual([]);
  });

  it("appends missing gitignore patterns for detected junk without deleting anything", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");

    writeFile(repoDir, ".gitignore", "*.log\n");
    gitAdd(repoDir, ".gitignore");
    gitCommit(repoDir, "add partial gitignore");

    writeFile(repoDir, "node_modules/left-pad/index.js", "module.exports = () => {};\n");
    writeFile(repoDir, ".DS_Store", "junk");

    const before = runAudit(repoDir);
    const fixResult = applyFix(before);

    expect(fixResult.gitignoreAdded.sort()).toEqual([".DS_Store", "node_modules/"]);
    expect(fixResult.gitignoreChanged).toBe(true);

    const gitignoreContent = fs.readFileSync(path.join(repoDir, ".gitignore"), "utf8");
    expect(gitignoreContent).toContain("*.log");
    expect(gitignoreContent).toContain("node_modules/");
    expect(gitignoreContent).toContain(".DS_Store");

    // Files themselves are untouched.
    expect(fs.existsSync(path.join(repoDir, "node_modules/left-pad/index.js"))).toBe(true);
    expect(fs.existsSync(path.join(repoDir, ".DS_Store"))).toBe(true);
  });

  it("does not duplicate patterns already present in .gitignore", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");

    // A negated rule carves out one specific *.log file from an otherwise
    // blanket *.log ignore, so it still shows up as untracked junk even
    // though the implied "*.log" pattern is already sitting in .gitignore.
    writeFile(repoDir, ".gitignore", "*.log\n!keep.log\n");
    gitAdd(repoDir, ".gitignore");
    gitCommit(repoDir, "add gitignore");

    writeFile(repoDir, "keep.log", "trace\n");

    const before = runAudit(repoDir);
    expect(before.untrackedJunk.map((f) => f.path)).toEqual(["keep.log"]);

    const fixResult = applyFix(before);

    expect(fixResult.gitignoreAdded).toEqual([]);
    expect(fixResult.gitignoreSkipped).toEqual(["*.log"]);
    expect(fixResult.gitignoreChanged).toBe(false);
  });

  it("does not add a gitignore pattern for size-only findings", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");

    writeFileOfSize(repoDir, "dump.bin", 2048);

    const before = runAudit(repoDir, { maxSize: 1024 });
    const fixResult = applyFix(before);

    expect(fixResult.gitignoreAdded).toEqual([]);
    expect(fixResult.gitignoreChanged).toBe(false);
    expect(fs.existsSync(path.join(repoDir, "dump.bin"))).toBe(true);
  });
});

describe("CLI (main)", () => {
  let repoDir: string;
  let originalCwd: string;
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    repoDir = createTempRepo();
    originalCwd = process.cwd();
    process.chdir(repoDir);
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.chdir(originalCwd);
    logSpy.mockRestore();
    errorSpy.mockRestore();
    removeTempRepo(repoDir);
  });

  it("exits 0 on a clean repo", () => {
    writeFile(repoDir, "README.md", "hello\n");
    gitAdd(repoDir, "README.md");
    gitCommit(repoDir, "initial commit");

    const code = main([]);
    expect(code).toBe(0);
  });

  it("exits 1 and prints JSON findings when junk is present", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");
    writeFile(repoDir, "node_modules/left-pad/index.js", "module.exports = () => {};\n");

    const code = main(["--json"]);
    expect(code).toBe(1);

    const output = logSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(output);
    expect(parsed.clean).toBe(false);
    expect(parsed.untrackedJunk).toHaveLength(1);
  });

  it("respects --max-size", () => {
    writeFile(repoDir, "package.json", "{}\n");
    gitAdd(repoDir, "package.json");
    gitCommit(repoDir, "initial commit");
    writeFileOfSize(repoDir, "dump.bin", 2048);

    const cleanCode = main(["--json", "--max-size", "4096"]);
    expect(cleanCode).toBe(0);

    const flaggedCode = main(["--json", "--max-size", "1024"]);
    expect(flaggedCode).toBe(1);
  });

  it("applies --fix end to end", () => {
    writeFile(repoDir, "build/output.js", "console.log(1);\n");
    gitAdd(repoDir, "build/output.js");
    gitCommit(repoDir, "commit build output (oops)");
    writeFile(repoDir, ".gitignore", "build/\n");
    gitAdd(repoDir, ".gitignore");
    gitCommit(repoDir, "add gitignore");

    const code = main(["--fix", "--json"]);
    expect(code).toBe(0);

    const output = logSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(output);
    expect(parsed.unstaged).toEqual(["build/output.js"]);

    const lsFiles = run(repoDir, ["ls-files", "build/output.js"]).trim();
    expect(lsFiles).toBe("");
  });

  it("exits 2 with a clear error outside a git repo", () => {
    const nonRepoDir = fs.mkdtempSync(path.join(repoDir, "..", "gitjunk-nonrepo-cli-"));
    process.chdir(nonRepoDir);
    try {
      const code = main([]);
      expect(code).toBe(2);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      fs.rmSync(nonRepoDir, { recursive: true, force: true });
    }
  });
});

it("exposes the default large-file threshold as 5 MiB", () => {
  expect(DEFAULT_MAX_SIZE).toBe(5 * 1024 * 1024);
});
