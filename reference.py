"""Compare the batch CLI to full enumeration on deliberately small free domains.

Run with python3 -B reference.py. No third-party packages or external data.
"""
import json
import random
import subprocess
from hashlib import sha256
from pathlib import Path

SEED = 710204
PER_OUTCOME = 160  # per universe count, sampled separately for pass and fail


def intervals(slots):
    result = []
    for s in sorted(slots):
        if result and result[-1][1] + 1 == s:
            result[-1][1] = s
        else:
            result.append([s, s])
    return result


def enumerate_job(job):
    """Keep every legal prefix, including those with worse cost. No DP or pruning."""
    fixtures = job["fixtures"]
    free = set(range(1, job["universes"] * 512 + 1))
    for a, b in job["blocked"]:
        free.difference_update(range(a, b + 1))
    prefixes = [()]
    for i, f in enumerate(fixtures):
        choices = []
        for s in sorted(free):
            if f["lock"] and s != f["old"]:
                continue
            u = (s - 1) // 512 + 1
            if f["zone"] not in (0, u):
                continue
            if s + f["width"] - 1 > 512 * u:
                continue
            if free.issuperset(range(s, s + f["width"])):
                choices.append(s)
        extended = [p + (s,) for p in prefixes for s in choices
                    if not p or s - p[-1] >= fixtures[i - 1]["width"]]
        if not extended:
            # An earlier end can accommodate every extension of a later one.
            # The lexicographically least longest prefix is therefore greedy.
            return dict(ok=False, failed=i, starts=list(min(prefixes))), 0
        prefixes = extended

    def cost(plan):
        moves = [(f["weight"], abs(s - f["old"])) for s, f in zip(plan, fixtures)
                 if f["old"] and f["old"] != s]
        return sum(w for w, _ in moves), sum(d for _, d in moves)

    ranked = [(cost(p), p) for p in prefixes]
    best = min(ranked)[0]
    winners = [p for score, p in ranked if score == best]
    domains = [set(col) for col in zip(*winners)]
    forced = [f["id"] for f, d in zip(fixtures, domains) if f["old"] and f["old"] not in d]
    return dict(ok=True, effort=best[0], travel=best[1], count=str(len(winners)),
                starts=list(min(winners)), ranges=list(map(intervals, domains)),
                forced=forced), len(prefixes)


def fixture(name, old=0, weight=1, width=1, lock=False, zone=0):
    return dict(id=name, width=width, old=old, weight=weight, lock=lock, zone=zone)


def make_job(n, free, *fixtures):
    blocked = intervals(set(range(1, 512 * n + 1)) - set(free))
    return dict(universes=n, blocked=blocked, fixtures=list(fixtures))


def directed():
    a, b = fixture("A"), fixture("B")
    yield "split", make_job(2, [510, 512, 514], fixture("A", 511), fixture("B", 513))
    yield "join", make_job(2, range(511, 515), a, b)
    yield "swap", make_job(1, range(1, 5), fixture("A", 3), fixture("B", 2))
    yield "effort", make_job(1, [1, 510, 511, 512], fixture("A", 511), fixture("B", 510, 2))
    yield "travel", make_job(2, [1, 513], fixture("A", 512))
    yield "prefix", make_job(1, range(1, 5), a, fixture("B", 1, lock=True))
    yield "straddle", make_job(3, [1024, 1025], fixture("A", width=2))
    yield "zone", make_job(4, [1, 2048], fixture("A", 1, lock=True, zone=4))
    yield "whole", make_job(4, range(1, 2049), fixture("A", 1, 999, 512, zone=2),
                            fixture("B", 1537, width=512, lock=True))
    yield "empty", make_job(1, [], a)


def sample(rng, n):
    # An 8–14 slot window, often across a seam, with holes and a possible island.
    edge = rng.randrange(1, n) * 512 if n > 1 else rng.choice([8, 256, 504])
    free = {s for s in range(edge - rng.randint(3, 6), edge + rng.randint(5, 8))
            if rng.random() < .87}
    if rng.random() < .5:
        island = rng.randint(1, n * 512 - 1)
        free.update([island, island + 1])
    available = set(range(1, n * 512 + 1))
    fixtures = []
    for i in range(rng.randint(1, 5)):
        width = rng.choice([1, 1, 1, 2, 2, 3])
        old = 0
        if rng.random() < .68:
            # Old footprints may intersect new blocks but never each other.
            nearby = range(edge - 7, edge + 10 - width)
            choices = [s for s in nearby if (s - 1) % 512 + width <= 512
                       and available.issuperset(range(s, s + width))]
            if choices:
                old = rng.choice(choices)
                available.difference_update(range(old, old + width))
        lock = bool(old and rng.random() < .30)
        zone = rng.randint(1, n) if rng.random() < .25 else 0
        fixtures.append(fixture("F" + str(i), old, rng.choice([1, 1, 2, 3, 999]),
                                width, lock, zone))
    job = make_job(n, free, *fixtures)
    if job["blocked"] and rng.random() < .5:
        lo, hi = rng.choice(job["blocked"])
        job["blocked"].append([rng.randint(lo, hi), hi])
        rng.shuffle(job["blocked"])
    return job


def cases():
    for name, job in directed():
        yield name, job, *enumerate_job(job)
    for n in range(1, 5):
        rng = random.Random(SEED + n)
        quotas = [PER_OUTCOME, PER_OUTCOME]
        seen = set()
        while any(quotas):
            job = sample(rng, n)
            key = encode(job)
            if key in seen:
                continue
            seen.add(key)
            expected, count = enumerate_job(job)
            outcome = expected["ok"]
            if quotas[outcome]:
                quotas[outcome] -= 1
                yield None, job, expected, count


def encode(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False)


def check(expected, result):
    # Canonical JSON also distinguishes booleans, numbers and count strings.
    if encode(expected) != encode(result):
        raise AssertionError(f"expected {expected}, received {result}")


def corruptions():
    # Each patch changes an independently checkable property of a known case.
    yield "split", "missing forced", dict(forced=["A"])
    yield "split", "forced order", dict(forced=["B", "A"])
    yield "split", "filled holes", dict(ranges=[[[510, 512]], [[512, 514]]])
    yield "split", "missing option", dict(ranges=[[[510, 510]], [[512, 512], [514, 514]]])
    yield "split", "product count", dict(count="4")
    yield "split", "later optimum", dict(starts=[512, 514])
    yield "split", "blocked start", dict(starts=[511, 514])
    yield "join", "unmerged seam", dict(ranges=[[[511, 512], [513, 513]], [[512, 514]]])
    yield "join", "collision", dict(starts=[511, 511])
    yield "join", "reversed order", dict(starts=[512, 511])
    yield "join", "new charged", dict(effort=2)
    yield "join", "new forced", dict(forced=["A"])
    yield "swap", "optional move forced", dict(forced=["A"])
    yield "effort", "travel first", dict(starts=[511, 512], effort=2, travel=2)
    yield "effort", "wrong weight", dict(effort=2)
    yield "travel", "farther move", dict(starts=[1], travel=511)
    yield "travel", "wrong distance", dict(travel=511)
    yield "prefix", "late prefix", dict(starts=[2])
    yield "prefix", "wrong failure", dict(failed=0, starts=[])
    yield "prefix", "lock ignored", dict(ok=True, effort=1, travel=1, count="1",
                                           starts=[1, 2], ranges=[[[1, 1]], [[2, 2]]], forced=["B"])
    yield "straddle", "crossed seam", dict(ok=True, effort=0, travel=0, count="1",
                                            starts=[1024], ranges=[[[1024, 1024]]], forced=[])


def main():
    entries = list(cases())
    jobs = [job for _, job, _, _ in entries]
    payload = encode(jobs)
    raw = subprocess.check_output(["node", "cli.mjs", "batch"], input=payload,
                                  text=True, cwd=Path(__file__).resolve().parent)
    actual = json.loads(raw)
    if not isinstance(actual, list) or len(actual) != len(entries):
        raise AssertionError("Expected one batch result per input")
    examples = {}
    for i, ((name, job, expected, _), got) in enumerate(zip(entries, actual)):
        try:
            check(expected, got)
        except AssertionError as exc:
            raise AssertionError(f"case {i} {name} {job}") from exc
        if name:
            examples[name] = expected

    rejected = []
    for name, reason, patch in corruptions():
        expected = examples[name]
        try:
            check(expected, patch if patch.get("ok") else expected | patch)
        except AssertionError:
            rejected.append(reason)
        else:
            raise AssertionError(f"accepted corruption {reason}")
    seeded = [result for name, _, result, _ in entries if name is None]
    feasible = sum(r["ok"] for r in seeded)
    print(encode(dict(
        seeds=[SEED + n for n in range(1, 5)], seededFeasible=feasible,
        seededInfeasible=len(seeded) - feasible, directed=len(examples),
        total=len(entries), mismatches=0, jobsSha256=sha256(payload.encode()).hexdigest(),
        completeAssignments=sum(c for _, _, _, c in entries),
        tied=sum(int(r.get("count", "0")) > 1 for r in actual),
        withLocks=sum(any(f["lock"] for f in j["fixtures"]) for j in jobs),
        maxOptima=max(int(r.get("count", "0")) for r in actual),
        corruptionsRejected=len(rejected), reasons=rejected,
        examples={k: examples[k] for k in ("split", "join", "effort", "prefix")})))


if __name__ == "__main__":
    main()
