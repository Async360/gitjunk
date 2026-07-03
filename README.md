# gitjunk

A CLI that audits a git repository for two extremely common mistakes:

1. **Tracked-but-gitignored files** — files that are already committed to
   git, but that your current `.gitignore` would now exclude if they weren't
   already tracked. This is the classic "oops, `node_modules/`, `.env`, or a
   `build/` folder got committed before the `.gitignore` rule existed" bug.
   Adding the rule to `.gitignore` afterwards does *nothing* for files git is
   already tracking — they keep showing up in every `git status`, every diff,
   every `git add .`, forever, until someone explicitly untracks them.

2. **Untracked junk** — files that aren't tracked and aren't yet covered by
   `.gitignore`, but look like build artifacts, OS cruft, dependency folders,
   or oversized files. These are the ones about to become problem #1 the
   moment someone runs `git add .`.

`gitjunk` is report-first and safe by default. It never deletes anything.
Run it plain to see what's wrong; run it with `--fix` to apply the two
remediations that are safe to automate.

## Why not just grep `.gitignore` patterns myself?

Because gitignore semantics are genuinely subtle — negation patterns,
directory-only rules, per-directory `.gitignore` files, `.git/info/exclude`,
global excludes files, anchored vs. unanchored patterns. Reimplementing that
matching logic is a great way to introduce silent false positives/negatives.

`gitjunk` doesn't reimplement any of it. It shells out to the real `git`
binary and asks it directly:

- `git ls-files -ci --exclude-standard` — every file git considers **c**ached
  (tracked) *and* **i**gnored at the same time. That intersection is exactly
  section 1.
- `git ls-files --others --exclude-standard` — every untracked file that
  git's own ignore rules do **not** already exclude. `gitjunk`'s own
  heuristics (name/directory/extension patterns, file size) run only on top
  of that already-correct list, for section 2.

## Install

```sh
npm install -g gitjunk
```

or run it without installing:

```sh
npx gitjunk
```

## Usage

Run inside any git working tree (or a subdirectory of one — `gitjunk`
resolves the repo root itself via `git rev-parse --show-toplevel`):

```sh
gitjunk
```

### Example: report mode

```
$ gitjunk
gitjunk report for /Users/dev/projects/myapp

Tracked but gitignored (2)
  These files are already committed to git, but your current .gitignore
  rules would exclude them if they weren't already tracked. They were
  probably committed before the .gitignore rule existed. Run with
  --fix to remove them from the index (git rm --cached).

  - .env
  - server/dist/bundle.js

Untracked junk (3)
  These files are not tracked and not yet covered by .gitignore, but
  look like build artifacts, OS cruft, or oversized files. Run with
  --fix to add the matching patterns to .gitignore (files are never
  deleted).

  - .DS_Store
      matches .DS_Store
  - node_modules/left-pad/index.js
      inside a node_modules/ directory
  - vendor/dump.sql [42.1MB]
      larger than 5.0MB (42.1MB)

Findings above. Run `gitjunk --fix` to remediate what's safe to automate.
```

Exit code is `1` whenever either section has findings, `0` on a clean repo —
handy for CI or a pre-commit hook.

### Example: `--fix`

```
$ gitjunk --fix
gitjunk --fix

Unstaged 2 file(s) (git rm --cached):
  - .env
  - server/dist/bundle.js

Added 2 pattern(s) to /Users/dev/projects/myapp/.gitignore:
  + .DS_Store
  + node_modules/

Note: no files were deleted. Working tree copies of unstaged files are untouched.
```

Notice `vendor/dump.sql` (the large file) got no `.gitignore` entry — there's
no sane universal pattern for "this one specific large file," so large-file
findings are reported but never auto-added to `.gitignore`. You decide
whether that file belongs in the repo at all.

After `--fix`, `.env` and `server/dist/bundle.js` still exist on disk exactly
as before — `git rm --cached` only removes them from the index. `git status`
will now show them as untracked (and, since they match `.gitignore`, they
won't clutter `git status` at all — that's the whole point).

### Other flags

```
gitjunk --max-size 1048576   # override the large-file threshold (bytes); default is 5242880 (5 MiB)
gitjunk --json                # machine-readable output, works with or without --fix
gitjunk --help
```

## Junk heuristics

Untracked files are flagged when they match any of:

- directory components: `node_modules/`, `dist/`, `build/`, `__pycache__/`,
  `venv/`, `.venv/`
- exact filenames: `.env`, `.DS_Store`
- extensions: `*.log`, `*.pyc`, `*.class`, `*.o`
- size: larger than the configured threshold (default 5 MiB), regardless of
  name

A file can be flagged for more than one reason (e.g. a huge file that also
happens to live in a `dist/` folder); `gitjunk` reports every matching reason.

## Safety notes — what `--fix` does and does not do

`--fix` is intentionally narrow:

- **Does:** run `git rm --cached -- <file>` for every file found in the
  "tracked but gitignored" section. This only touches the git index. The
  working tree copy of the file is left exactly as it was.
- **Does:** append missing `.gitignore` patterns for untracked junk findings
  that came from a name/directory/extension match, deduplicated against
  whatever `.gitignore` already contains.
- **Does not:** delete, move, or modify any file's contents, ever.
- **Does not:** add a `.gitignore` pattern for a finding that was flagged
  purely by size — there's no generic pattern to add for "this specific big
  file," and guessing one (e.g. by extension) risks silently hiding future
  files you didn't intend to ignore.
- **Does not:** touch files outside the two detected categories. `gitjunk`
  never runs a broad `git add`, `git commit`, or `git clean`.

Because `git rm --cached` stages a removal, you'll still want to `git commit`
afterwards to make the untracking permanent — `gitjunk` deliberately stops
short of committing anything on your behalf.

## Exit codes

| Code | Meaning |
| ---- | ------- |
| `0`  | clean repo (report mode), or `--fix` completed with no errors |
| `1`  | findings reported (report mode), or `--fix` failed to unstage a file |
| `2`  | not run inside a git working tree, or the underlying git command failed |

## Development

```sh
npm install
npm run build   # compiles src/ -> dist/ with tsc
npm test        # vitest; spins up real temporary git repos per test
```

The test suite is integration-style on purpose: since correctness here comes
entirely from matching git's own gitignore behavior, the tests create real
temporary repos with real `git init`/`add`/`commit` calls and assert against
actual `git` output rather than mocking it.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Async360.
