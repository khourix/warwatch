#!/usr/bin/env python3
"""Read the live lane's own account of itself (GET /health) and say whether it passes the trial of docs: up at least 99% of the
day, inside Cloudflare's free limits, and which feeds did not keep their pace. Standard library only.

    python3 live/trial.py https://kestrel-live.<account>.workers.dev            the last whole day (or the hours so far)
    python3 live/trial.py https://... --first                                    wait up to 3 minutes for a first round of reads"""
import json
import sys
import time
import urllib.request

ROUNDS = 5760          # one each 15 seconds
LIMITS = {"rows": 100_000, "calls": 100_000}   # Cloudflare's free plan, a day (read 24 Dec 2026)
AWAKE_GBS, FREE_GBS = 86_400 * 0.128, 13_000   # the object is awake all day, whatever it does


def health(url):
    req = urllib.request.Request(url.rstrip("/") + "/health", headers={"User-Agent": "Mozilla/5.0 (live-lane trial)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def report(h, first=False):
    """The lines to print, and whether it passes. first: only the first reads are judged."""
    out, ok = [f"lane {h['lane']}, awake since {h['awake']}, started {h['starts']} time(s), last round {h['round']}"], bool(h["ok"])
    if not ok:
        out.append("FAIL  no round in the last minute")
    on = [f for f in h["feeds"] if f["status"] != "off"]
    bad = [f for f in h["feeds"] if f["status"] != "live"]
    out.append(f"{sum(f['status'] == 'live' for f in on)} of {len(on)} feeds live now")
    out += [f"  {f['status']:5} {f['id']:10} {f.get('err') or ''}" for f in bad]
    for name, s in h["streams"].items():
        out.append(f"  stream {name}: {'open' if s['open'] else 'closed'}, {s['heard']} messages{', ' + s['err'] if s.get('err') else ''}"
                   f"{', fell ' + str(s['falls']) + ' time(s)' if s.get('falls') else ''}")
    if first:
        return out, ok
    days = sorted(h["days"])
    if len(days) < 2:
        return out + ["not yet: the trial needs one whole day, from midnight to midnight UTC"], False
    d = h["days"][days[-2]]
    up = d["rounds"] / ROUNDS
    used = {"rows": d["load"].get("rows", 0), "calls": d["load"].get("calls", 0) + d["load"].get("heard", 0) / 20}
    out.append(f"{days[-2]}: {d['rounds']} of {ROUNDS} rounds ({up:.1%}), longest silence {d['gap']} s, {d['load'].get('asked', 0)} requests to the sources")
    if up < 0.99:
        ok = False
        out.append("FAIL  up less than 99% of the day")
    for k, v in used.items():
        out.append(f"  {k}: {v:,.0f} of {LIMITS[k]:,} a day ({v / LIMITS[k]:.0%})")
        if v > LIMITS[k]:
            ok = False
            out.append(f"FAIL  over the free limit for {k}")
    out.append(f"  time awake: {AWAKE_GBS:,.0f} of {FREE_GBS:,} GB-seconds a day at most ({AWAKE_GBS / FREE_GBS:.0%})")
    slow = {f: v for f, v in d["live"].items() if v < 0.95}
    out += [f"  {f}: live {v:.0%} of the day" for f, v in sorted(slow.items(), key=lambda x: x[1])]
    return out, ok


def main(argv):
    if not argv or not argv[0].startswith("https://"):
        print(__doc__)
        return 2
    first = "--first" in argv
    for i in range(18 if first else 1):
        if first:
            time.sleep(10)
        try:
            h = health(argv[0])
        except OSError as e:          # a new address takes a moment to exist
            print(f"no answer yet: {type(e).__name__}")
            continue
        waiting = not h["ok"] or any(f["status"] == "down" and not f.get("err") for f in h["feeds"])
        if first and waiting and i < 17:
            continue
        lines, ok = report(h, first)
        print("\n".join(lines))
        return 0 if ok else 1
    print("FAIL  the lane never answered")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
