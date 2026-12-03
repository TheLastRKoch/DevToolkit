#!/usr/bin/env python3
"""Cut a release: bump VERSION, PR dev -> main, merge, tag, GitHub release.

Flow (all steps run by default):

1. Validate: on dev, clean tree, dev == origin/dev, VERSION/package.json agree,
   new version is strictly greater than the latest tag, tag does not exist.
2. Bump VERSION and package.json via the version-bump skill.
3. Run the test suite (npm test).
4. Commit "Release X.Y.Z" and push to dev.
5. Open a PR dev -> main and wait for its checks.
6. Merge the PR, then tag the resulting main merge commit as X.Y.Z.
7. Publish a GitHub release for that tag with generated notes.

Use --dry-run to print the plan without changing or pushing anything.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SEMVER_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")
BAD_CREDENTIALS = "Bad credentials"

# Importing the version-bump helper must not leave __pycache__ in the skill dir.
sys.dont_write_bytecode = True


def fail(message: str) -> None:
    raise SystemExit(f"error: {message}")


def git(root: Path, *args: str, check: bool = True) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True
    )
    if check and result.returncode != 0:
        fail(f"git {' '.join(args)} failed: {result.stderr.strip() or result.stdout.strip()}")
    return result.stdout.strip()


def gh(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    result = subprocess.run(["gh", *args], cwd=root, capture_output=True, text=True, env=env)
    if result.returncode != 0 and BAD_CREDENTIALS in (result.stdout + result.stderr):
        # An invalid GH_TOKEN shadows a working keyring login in some setups.
        env.pop("GH_TOKEN", None)
        env.pop("GITHUB_TOKEN", None)
        result = subprocess.run(
            ["gh", *args], cwd=root, capture_output=True, text=True, env=env
        )
    return result


def require_gh_ok(root: Path, *args: str) -> str:
    result = gh(root, *args)
    if result.returncode != 0:
        fail(f"gh {' '.join(args)} failed: {result.stderr.strip() or result.stdout.strip()}")
    return result.stdout.strip()


def push(root: Path, *refs: str) -> None:
    env = os.environ.copy()
    command = ["git", "-C", str(root), "push", "origin", *refs]
    result = subprocess.run(command, capture_output=True, text=True, env=env)
    if result.returncode != 0 and (
        "Invalid username or token" in result.stderr
        or "Authentication failed" in result.stderr
    ):
        # An invalid GH_TOKEN also breaks git through gh's credential helper.
        env.pop("GH_TOKEN", None)
        env.pop("GITHUB_TOKEN", None)
        result = subprocess.run(command, capture_output=True, text=True, env=env)
    if result.returncode != 0:
        fail(f"git push {' '.join(refs)} failed: {result.stderr.strip()}")


def load_bump_module(root: Path):
    path = root / ".github/skills/version-bump/bump_version.py"
    if not path.is_file():
        fail(f"missing {path}; the version-bump skill must be installed")
    spec = importlib.util.spec_from_file_location("bump_version", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


def parse_version(text: str) -> tuple[int, int, int]:
    match = SEMVER_RE.match(text.strip())
    if not match:
        fail(f"expected MAJOR.MINOR.PATCH, got {text.strip()!r}")
    return tuple(int(part) for part in match.groups())


def latest_tag(root: Path) -> tuple[int, int, int] | None:
    versions: list[tuple[int, int, int]] = []
    for tag in git(root, "tag", "--list").splitlines():
        match = SEMVER_RE.match(tag.strip())
        if match:
            versions.append(tuple(int(part) for part in match.groups()))
    return max(versions) if versions else None


def project_version(root: Path) -> tuple[int, int, int] | None:
    path = root / "package.json"
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fail(f"cannot parse {path}: {exc}")
    value = data.get("version")
    if not isinstance(value, str):
        return None
    return parse_version(value)


def preflight(root: Path, kind: str, dry_run: bool) -> tuple[str, str]:
    if not (root / ".git").exists():
        fail(f"{root} is not a git repository")
    for tool in ("git", "gh", "npm"):
        if shutil.which(tool) is None:
            fail(f"{tool} is required")

    branch = git(root, "rev-parse", "--abbrev-ref", "HEAD")
    if branch != "dev":
        fail(f"releases start from dev; current branch is {branch}")

    dirty = git(root, "status", "--porcelain")
    if dirty:
        fail("working tree is not clean; commit or stash these changes first:\n" + dirty)

    if not dry_run:
        git(root, "fetch", "origin", "--tags")
        local = git(root, "rev-parse", "HEAD")
        remote = git(root, "rev-parse", "origin/dev")
        if local != remote:
            fail("dev is not in sync with origin/dev; pull or push before releasing")

    version_path = root / "VERSION"
    if not version_path.is_file():
        fail("VERSION file is missing; initialize it before releasing")
    current = parse_version(version_path.read_text(encoding="utf-8"))
    synced = project_version(root)
    if synced is not None and synced != current:
        fail(
            f"VERSION is {'.'.join(map(str, current))} but package.json is "
            f"{'.'.join(map(str, synced))}; realign them first"
        )

    bump_module = load_bump_module(root)
    new = bump_module.bump(current, kind)
    new_version = ".".join(str(part) for part in new)
    latest = latest_tag(root)
    if latest is not None and new <= latest:
        fail(
            f"new version {new_version} is not greater than the latest tag "
            f"{'.'.join(map(str, latest))}; fix VERSION first (for example, set "
            f"VERSION to the latest tag, then re-run the release)"
        )
    if git(root, "tag", "--list", new_version):
        fail(f"tag {new_version} already exists")
    return new_version, branch


def run_release(root: Path, kind: str) -> None:
    new_version, _ = preflight(root, kind, dry_run=False)

    bump_script = root / ".github/skills/version-bump/bump_version.py"
    result = subprocess.run(
        [sys.executable, str(bump_script), kind], cwd=root, capture_output=True, text=True
    )
    if result.returncode != 0:
        fail(f"version bump failed: {result.stderr.strip() or result.stdout.strip()}")
    print(result.stdout.strip())

    tests = subprocess.run(
        ["npm", "test", "--silent"], cwd=root, capture_output=True, text=True
    )
    if tests.returncode != 0:
        fail("tests failed, release aborted:\n" + (tests.stdout + tests.stderr)[-2000:])

    paths = [
        name
        for name in ("VERSION", "package.json", "package-lock.json")
        if (root / name).exists()
    ]
    git(root, "add", *paths)
    git(root, "commit", "-m", f"Release {new_version}")

    push(root, "dev")

    existing = gh(root, "pr", "view", "dev", "--json", "number,state", "--jq", ".number,.state")
    if existing.returncode == 0 and "OPEN" in existing.stdout.upper():
        fail("an open PR from dev already exists; merge or close it before releasing")

    body = (
        f"Release {new_version}.\n\n"
        f"- VERSION and package.json bumped to {new_version}\n"
        f"- Test suite passed before merge\n"
    )
    created = require_gh_ok(
        root,
        "pr",
        "create",
        "--base",
        "main",
        "--head",
        "dev",
        "--title",
        f"Release {new_version}",
        "--body",
        body,
    )
    number = require_gh_ok(root, "pr", "view", "dev", "--json", "number", "--jq", ".number")

    checks = gh(root, "pr", "checks", number, "--watch", "--fail-fast", "--interval", "10")
    if checks.returncode != 0 and "no checks" not in (checks.stdout + checks.stderr).lower():
        fail("PR checks failed; the PR is left open for inspection:\n" + checks.stdout + checks.stderr)

    merged = gh(root, "pr", "merge", number, "--merge")
    if merged.returncode != 0:
        fail("merging the release PR failed; it is left open:\n" + merged.stderr.strip())

    git(root, "fetch", "origin", "main", "--tags")
    target = git(root, "rev-parse", "origin/main")
    git(root, "tag", new_version, target)
    push(root, new_version)

    release_url = require_gh_ok(
        root,
        "release",
        "create",
        new_version,
        "--verify-tag",
        "--title",
        new_version,
        "--generate-notes",
    )

    print("\nRelease complete")
    print(f"  PR:      {created}")
    print(f"  Tag:     {new_version} -> {target[:12]}")
    print(f"  Release: {release_url}")


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("kind", choices=("major", "fix"), help="version bump kind")
    parser.add_argument("--root", default=".", help="repository root (default: current directory)")
    parser.add_argument("--dry-run", action="store_true", help="print the plan and exit")
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    if args.dry_run:
        new_version, _ = preflight(root, args.kind, dry_run=True)
        print("Dry run: no changes made")
        print(f"  1. bump VERSION per {args.kind} -> {new_version} (package.json synced)")
        print("  2. npm test")
        print(f'  3. commit "Release {new_version}" and push dev')
        print(f"  4. open PR dev -> main titled Release {new_version}")
        print("  5. wait for checks, merge with --merge")
        print(f"  6. tag origin/main as {new_version} and push the tag")
        print(f"  7. gh release create {new_version} --generate-notes")
        return 0

    run_release(root, args.kind)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
