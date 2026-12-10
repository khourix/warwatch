#!/usr/bin/env python3
"""Prove tools/check-agent-text.py catches what it claims: plant a violation, expect FAIL.

Run: python3 tools/prove-agent-text.py

Each proof runs in a throwaway git worktree of HEAD, so the working tree is never touched. The two
GitHub checks read a local HTTP server that answers like the API, so no network and no real repo.
Prints one line per check with the planted violation and the verdict it got.
"""
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip()


def put(wt, path, text):
    full = os.path.join(wt, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "a", encoding="utf-8") as f:
        f.write(text)


# Composed, not written out: this file is scanned by the very check it proves, so a literal
# here would be a hit on the real tree.
AWS_KEY = "AKIA" + "IOSFODNN7EXAMPLE"
HOME_PATH = "/Users/" + "example/Documents/plan.md"

PLANTED = {
    "agents-md": ("a seventh section at the end of AGENTS.md", lambda wt: put(wt, "AGENTS.md", "\n## 7. Extra\n")),
    "no-secrets": ("an AWS key id in a text file", lambda wt: put(wt, "notes/leak.txt", AWS_KEY + "\n")),
    "secret-names": ("a name in secret-names.txt that no workflow uses",
                     lambda wt: put(wt, ".github/secret-names.txt", "UNUSED_KEY\n")),
    "private-paths": ("a home path in a markdown file",
                      lambda wt: put(wt, "notes/local.md", "See " + HOME_PATH + "\n")),
    "live-stdlib": ("a third-party import at module level of the live build",
                    lambda wt: put(wt, "warwatch/share.py", "import requests\n")),
    "hardcoded-counts": ("a hand-written signal count",
                         lambda wt: put(wt, "warwatch/share.py", 'SIGNAL_LINE = "980 public signals, 893 scored"\n')),
}

GITHUB_ANSWERS = {
    "repo-public": ("the API says the repo is private", '{"visibility": "private"}'),
    "llm-forecast-off": ("the API says llm-forecast is active", '{"state": "active"}'),
}

SERVER = [""]


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        for name, (_, body) in GITHUB_ANSWERS.items():
            hit = (name == "repo-public" and self.path.rstrip("/").endswith("khourix/warwatch")) or \
                  (name == "llm-forecast-off" and self.path.endswith("llm-forecast.yml"))
            if hit:
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body.encode())
                return
        self.send_response(404)
        self.end_headers()

    def log_message(self, fmt, *args):
        pass


def run(wt, args, env=None):
    return subprocess.run([sys.executable, os.path.join(wt, "tools", "check-agent-text.py")] + args,
                          cwd=wt, capture_output=True, text=True, timeout=600, env=dict(os.environ, **(env or {})))


def verdict_of(out):
    line = next((l for l in out.splitlines() if l.startswith(("PASS", "FAIL", "SKIP"))), "")
    return (line.split()[0] if line else "NO LINE"), line[6:].strip()


def reset(wt):
    subprocess.run(["git", "checkout", "--", "."], cwd=wt, check=True)
    subprocess.run(["git", "clean", "-qfd"], cwd=wt, check=True)
    seed(wt)


def seed(wt):
    """HEAD may predate the tool; prove the files as they are in the working tree."""
    for rel in ("tools", ".github/secret-names.txt"):
        src, dst = os.path.join(ROOT, rel), os.path.join(wt, rel)
        if os.path.isdir(src):
            shutil.copytree(src, dst, dirs_exist_ok=True)
        else:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(src, dst)


def main():
    srv = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    SERVER[0] = f"http://127.0.0.1:{srv.server_port}"
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    tmp = tempfile.mkdtemp(prefix="prove-agent-text-")
    wt = os.path.join(tmp, "wt")
    subprocess.run(["git", "worktree", "add", "--detach", wt, "HEAD"], cwd=ROOT,
                   capture_output=True, text=True, check=True)
    seed(wt)
    bad = []
    try:
        names = [l.split()[0] for l in run(wt, ["--list"]).stdout.strip().splitlines()]
        assert len(names) == len(PLANTED) + len(GITHUB_ANSWERS), f"proof does not cover every check: {names}"

        print("planted violation, then one check:\n")
        for name in names:
            reset(wt)
            if name in PLANTED:
                what, plant = PLANTED[name]
                plant(wt)
                res = run(wt, ["--only", name])
            else:
                what, body = GITHUB_ANSWERS[name]
                res = run(wt, ["--only", name, "--github"],
                          env={"CHECK_AGENT_TEXT_API": SERVER[0], "CHECK_AGENT_TEXT_REPO": "khourix/warwatch"})
            verdict, detail = verdict_of(res.stdout)
            ok = res.returncode != 0 and verdict == "FAIL"
            print(f"{'caught' if ok else 'MISSED'}  {name:18} {what:44} -> {verdict}  {detail[:80]}")
            if not ok:
                bad.append(name)

        reset(wt)
        print("\nthe real tree, every check:")
        real = run(wt, ["--github"])
        print(real.stdout.strip())
        if real.returncode != 0:
            bad.append("real tree")
        print(f"\nproof: {'FAIL' if bad else 'PASS'} ({len(names)} checks, {len(bad)} not proven)")
        return 1 if bad else 0
    finally:
        subprocess.run(["git", "worktree", "remove", "--force", wt], cwd=ROOT, capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)
        srv.shutdown()


if __name__ == "__main__":
    sys.exit(main())
