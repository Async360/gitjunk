#!/usr/bin/env node
import { runAudit, isClean } from "./audit";
import { applyFix } from "./fix";
import {
  formatAuditJson,
  formatAuditText,
  formatFixJson,
  formatFixText,
} from "./format";
import { NotAGitRepoError, GitCommandError } from "./git";

const HELP = `gitjunk - audit a git repo for tracked-but-gitignored files and untracked junk

Usage:
  gitjunk [options]

Options:
  --fix              Apply safe, automatic fixes:
                        - git rm --cached each tracked-but-gitignored file
                        - append missing patterns to .gitignore for detected junk
                      Never deletes files.
  --max-size <bytes>  Large-file threshold for the untracked-junk check.
                      Defaults to 5242880 (5 MiB).
  --json              Emit machine-readable JSON instead of text.
  -h, --help          Show this help message.

Exit codes:
  0  clean, or --fix completed with no errors
  1  findings reported (report mode), or --fix hit an error unstaging a file
  2  not run inside a git working tree, or a git command failed
`;

interface ParsedArgs {
  fix: boolean;
  json: boolean;
  maxSize?: number;
  help: boolean;
}

function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = { fix: false, json: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--fix":
        parsed.fix = true;
        break;
      case "--json":
        parsed.json = true;
        break;
      case "-h":
      case "--help":
        parsed.help = true;
        break;
      case "--max-size": {
        const value = argv[i + 1];
        if (value === undefined || Number.isNaN(Number(value))) {
          throw new Error("--max-size requires a numeric byte value");
        }
        parsed.maxSize = Number(value);
        i += 1;
        break;
      }
      default:
        if (arg.startsWith("--max-size=")) {
          const value = arg.slice("--max-size=".length);
          if (Number.isNaN(Number(value))) {
            throw new Error("--max-size requires a numeric byte value");
          }
          parsed.maxSize = Number(value);
        } else {
          throw new Error(`Unknown argument: ${arg}`);
        }
    }
  }

  return parsed;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  let args: ParsedArgs;
  try {
    args = parseArgs(argv);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    console.error("\nRun with --help for usage.");
    return 2;
  }

  if (args.help) {
    console.log(HELP);
    return 0;
  }

  try {
    const result = runAudit(process.cwd(), {
      maxSize: args.maxSize,
    });

    if (args.fix) {
      const fixResult = applyFix(result);
      console.log(args.json ? formatFixJson(fixResult) : formatFixText(fixResult));
      return fixResult.unstageErrors.length > 0 ? 1 : 0;
    }

    console.log(args.json ? formatAuditJson(result) : formatAuditText(result));
    return isClean(result) ? 0 : 1;
  } catch (err) {
    if (err instanceof NotAGitRepoError || err instanceof GitCommandError) {
      console.error(`gitjunk: ${err.message}`);
      return 2;
    }
    throw err;
  }
}

if (require.main === module) {
  process.exit(main());
}
