import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/** Creates a fresh temp directory, initializes a git repo in it, and configures
 * a throwaway local identity so `git commit` works without touching global config. */
export function createTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gitjunk-test-"));
  run(dir, ["init", "--quiet", "--initial-branch=main"]);
  run(dir, ["config", "user.email", "test@example.com"]);
  run(dir, ["config", "user.name", "gitjunk tests"]);
  // Keep tests deterministic regardless of the host's global gitignore/attributes.
  run(dir, ["config", "core.excludesfile", ""]);
  return dir;
}

export function run(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

export function writeFile(repoDir: string, relativePath: string, content: string): void {
  const full = path.join(repoDir, relativePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

export function writeFileOfSize(repoDir: string, relativePath: string, sizeBytes: number): void {
  const full = path.join(repoDir, relativePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, Buffer.alloc(sizeBytes, "a"));
}

export function gitAdd(repoDir: string, relativePath: string): void {
  run(repoDir, ["add", "--", relativePath]);
}

export function gitCommit(repoDir: string, message: string): void {
  run(repoDir, ["commit", "--quiet", "-m", message]);
}

export function removeTempRepo(repoDir: string): void {
  fs.rmSync(repoDir, { recursive: true, force: true });
}
