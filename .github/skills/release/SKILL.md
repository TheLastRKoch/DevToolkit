---
name: release
description: "Cut a full release for this repository in one run: bump VERSION (major or fix, via the version-bump skill), open a PR from dev to main, merge it, tag the merge commit as X.Y.Z, and publish a GitHub release with generated notes. Use when the user asks to release, cut a version, ship dev to main, or publish a GitHub release."
---

# Release

One invocation runs the whole flow: version bump → PR `dev` → `main` → merge →
tag the main merge commit → GitHub release. Tags use `X.Y.Z` (no `v` prefix),
matching the existing `1.0.0` tag; the new version must be **strictly greater**
than the latest tag.

## Steps

1. Decide the bump kind: `major` for breaking/major changes, `fix` for bug
   fixes. If the request is ambiguous, ask before running anything.
2. Preview without side effects:

   ```bash
   python3 .github/skills/release/release.py major --dry-run
   ```

3. Run the release:

   ```bash
   python3 .github/skills/release/release.py major
   # or
   python3 .github/skills/release/release.py fix
   ```

4. Report the PR URL, the tag and target commit, and the release URL.

## What the script enforces before doing anything

- current branch is `dev` and the working tree is clean
- `dev` matches `origin/dev` (after `git fetch --tags`)
- `VERSION` exists, is `MAJOR.MINOR.PATCH`, and matches `package.json`'s
  top-level `version`
- the new version is greater than the highest existing `X.Y.Z` tag, and the tag
  does not already exist
- `npm` is available

Then it bumps `VERSION`, `package.json`, and `package-lock.json` through
`.github/skills/version-bump/bump_version.py`, runs `npm test`, commits
`Release X.Y.Z`, pushes `dev`, opens the release PR, waits for checks
(`gh pr checks --watch --fail-fast`), merges with `--merge`, tags
`origin/main`, pushes the tag, and runs
`gh release create X.Y.Z --verify-tag --title X.Y.Z --generate-notes`.

## Failure handling

The script stops at the first failure and reports the failing step; it never
force-pushes and never rewrites a tag.

- Tests fail → nothing is committed or pushed.
- PR checks fail → the PR is left open; fix and re-run.
- Merge fails → the PR is left open.
- Tag pushed but release creation failed → re-run only
  `gh release create X.Y.Z --verify-tag --title X.Y.Z --generate-notes`.
- An open `dev` → `main` PR already exists → merge or close it first.

## Known state to reconcile

The repository currently has tag `1.0.0` and `package.json` version `1.0.0`
while `VERSION` is `1.2.0`. The release is refused until those are realigned,
and the bumped version must also be greater than the latest tag. Reconcile it
(for example, decide whether `VERSION` or the tag history is authoritative,
commit the corrected `VERSION`/`package.json`, then run the release to produce
the next `fix` or `major` version). Do not bypass this guard by editing tags.

## Notes

- `gh` calls and `git push` automatically retry without `GH_TOKEN`/`GITHUB_TOKEN`
  when they would shadow a working login (gh: "Bad credentials", git: "Invalid
  username or token").
- The version bump commits directly to `dev` (the release PR then carries it to
  `main`), which keeps the PR self-contained.
