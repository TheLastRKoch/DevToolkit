---
name: version-bump
description: Maintain the repository VERSION file (MAJOR.MINOR.PATCH). Use when the user asks to bump the version for a major change (breaking change) or a bug fix, to record a release version, or to keep VERSION, package.json, and package-lock.json in sync. Also use when the user says "bump version", "version bump", or "update VERSION".
---

# Version bump

The repository keeps its release version in the root `VERSION` file as
`MAJOR.MINOR.PATCH` (no `v` prefix). `package.json` mirrors it in its
top-level `version`, and `package-lock.json` records the same value for the
root package.

## Rules

| Kind    | Used for                          | Change                                        |
|---------|-----------------------------------|-----------------------------------------------|
| `major` | breaking or major change          | `MAJOR + 1`, reset `MINOR` and `PATCH` to `0` |
| `fix`   | bug fix or small non-breaking fix | `PATCH + 1`, keep `MAJOR` and `MINOR`         |

There is no separate feature/minor bump in this scheme. If a request implies
one, say so and ask whether to apply `major` or `fix`.

Only increment; never decrement, and never hand-edit a component the rules do
not cover.

## Steps

1. Decide the kind. If the request does not make `major` vs `fix` clear, ask
   before changing anything.
2. From the repository root, run:

   ```bash
   python3 .github/skills/version-bump/bump_version.py major
   # or
   python3 .github/skills/version-bump/bump_version.py fix
   ```

   The script:
   - reads and validates `VERSION`, failing on anything but `MAJOR.MINOR.PATCH`
   - initializes `VERSION` at `0.0.0` first when the file is missing
   - applies the rule and writes the file with a trailing newline
   - updates the top-level `version` in `package.json` when it is a string
   - updates the root `version` fields in `package-lock.json` when present
     (missing files and non-string versions are skipped and reported)

3. Verify:
   - `cat VERSION` shows the expected new version.
   - `git diff -- VERSION package.json package-lock.json` shows only version
     lines (dependency entries in `package-lock.json` must be unchanged).
4. Report the previous and new versions plus the files changed, and suggest a
   commit subject such as `Release vX.Y.Z`.

Do not commit, tag, or push as part of this skill unless the user asks.

## Recovering from a mismatch

If `VERSION`, `package.json`, and the `package-lock.json` root version
disagree before a bump, stop and show the values. Treat `VERSION` as the
source of truth, ask whether to realign the manifests to it, and only then
apply the bump.
