#!/usr/bin/env python3
"""Check change scope, not the truth of claimed owner approval."""
import argparse
import re
import subprocess
import sys

PUBLIC = {"NEXUS.user.js", "NEXUS.meta.js"}
PRIVATE = {"relay/creator-module.enc.json", "relay/creator-release.json"}

def check(paths, message):
    paths = set(paths)
    if not paths & PUBLIC:
        return []
    if paths & PRIVATE:
        return ["Do not mix Main and encrypted Secret release files in one commit."]
    scopes = re.findall(r"^NEXUS-Scope: (public|secret-host)\s*$", message, re.M)
    if len(scopes) != 1:
        return ["Main changes require exactly one NEXUS-Scope: public or secret-host trailer."]
    if scopes[0] == "secret-host":
        if not re.search(r"^NEXUS-Main-Approval: explicit-owner-approval\s*$", message, re.M):
            return ["Secret-host changes require explicit owner approval, recorded in the commit trailer."]
    elif re.search(r"(?i)\b(secret|auto[ -]?heal|creator[ -]?module|private[ -]?(?:module|feature|heal|aim)|hot[ -]?reload)\b", message.splitlines()[0]):
        return ["Commit subject indicates Secret work; public scope is not appropriate."]
    return []

def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()

def self_test():
    cases = [
        (["relay/creator-module.enc.json"], "Secret", True),
        (["relay/creator-release.json"], "Release", True),
        (["README.md"], "Docs", True),
        (["NEXUS.user.js"], "Fix", False),
        (["NEXUS.meta.js"], "Public feature\n\nNEXUS-Scope: public", True),
        (["NEXUS.user.js"], "Fix Auto Heal\n\nNEXUS-Scope: public", False),
        (["NEXUS.user.js"], "Secret host\n\nNEXUS-Scope: secret-host", False),
        (["NEXUS.user.js"], "Secret host\n\nNEXUS-Scope: secret-host\nNEXUS-Main-Approval: explicit-owner-approval", True),
        (["NEXUS.user.js","relay/creator-release.json"], "Mixed\n\nNEXUS-Scope: secret-host\nNEXUS-Main-Approval: explicit-owner-approval", False),
        (["NEXUS.user.js"], "Fix\n\nNEXUS-Scope: public\nNEXUS-Scope: secret-host", False),
    ]
    for paths, message, expected in cases:
        assert (not check(paths, message)) == expected, (paths, message)
    print(f"{len(cases)} policy self-tests passed.")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base")
    parser.add_argument("--head")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    if not args.base and not args.head:
        return 0
    if not args.base or not args.head:
        parser.error("Provide both base and head.")
    if not all(re.fullmatch(r"[a-fA-F0-9]{40}", x) for x in (args.base,args.head)):
        parser.error("Expected full commit SHAs.")
    if args.base == "0"*40:
        # New branch with no prior ref: check only its tip, not all history.
        commits = [args.head]
    else:
        commits = git("rev-list", "--reverse", args.base+".."+args.head).splitlines()
    failures = []
    for sha in commits:
        # Compare each commit to its first parent, including merge commits.
        parents = git("rev-list", "--parents", "-n", "1", sha).split()
        if len(parents) > 1:
            paths = git("diff", "--name-only", "--no-renames", parents[1], sha).splitlines()
        else:
            paths = git("diff-tree", "--root", "--no-commit-id", "--name-only", "-r", sha).splitlines()
        message = git("show", "-s", "--format=%B", sha)
        for error in check(paths, message):
            failures.append(f"{sha[:12]}: {error}")
    for error in failures:
        print(error, file=sys.stderr)
    print(f"Checked {len(commits)} commits; {len(failures)} violations.")
    return int(bool(failures))

if __name__ == "__main__":
    sys.exit(main())
