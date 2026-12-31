# Ordered patch revisions

The [QLC+ glossary](https://www.qlcplus.org/old/docs/html_en_EN/concept.html) describes 512 channels per universe. Its [fixture dialog](https://www.qlcplus.org/old/docs/html_en_EN/addeditfixtures.html) adds consecutive fixtures with optional gaps. The [fixture manager](https://www.qlcplus.org/old/docs/html_en_EN/fixturemanager.html) warns of address conflicts when importing fixture lists. SlotRig asks which existing addresses can survive a revised order and new reservations. The order, weights and four-universe limit are planning choices. No software feature comparison or field trial was performed. The PAR case uses the two published widths from the [manufacturer's specifications](https://www.chauvetdj.com/products/slimpar-56/).

## Recurrence and guarantees

`core.mjs` serves the CLI and the static app. A backwards scan computes the available contiguous run at each channel, resetting at a reservation or universe edge. Reject invalid old plans before applying new restrictions. Greedily placing each row as early as possible is a feasibility test. Inductively its end is no later than the corresponding end of any other prefix. If the next row cannot fit, delaying an earlier row cannot help. The zero-based `failed` index and prefix in the JSON can be checked by replay.

For row i and minimum free address s, compare skipping s with starting at s, paying the row cost and using the next row at s + width. Only legal starts participate. The empty suffix costs zero with one completion. Skipping beyond the last slot with fixtures remaining costs infinity with no completions. The two branches are disjoint, so add their BigInt counts on ties. Encode effort times 2²⁰ plus displacement. At most 512 × 2,047 units of travel fit below that radix and even the maximum cost is below 2⁵³. No displacement is charged to new fixtures. A move from 512 to 513 costs one unit of shift, which can understate the effort of changing physical outputs. Use zone restrictions to rule out such moves.

Prefix minima give the cheapest placements ending before s. Combine prefix, row and suffix costs to test each start against the global minimum. Coalesce adjacent optimal values, preserving holes. A fixture is forced to move exactly when it has an old address outside this union. For the displayed vector choose the first legal start extending the actual prefix at optimal total cost. Counts and ranges refer to complete assignments of distinct fixture IDs. Picking arbitrary marginal values independently is unsafe. A pin reruns the recurrence with a single equality constraint. For forced rows the inspector separately tests keeping the old address.

For N fixtures and S slots the optimiser visits O(NS) states with O(NS) cost storage and two O(S) count rows. Big integer addition cost grows with the count's bit length. Reservation marking also costs the sum of interval lengths. Highly fragmented results can be large. A unit test produces 262,656 intervals with alternating holes. The UI solves synchronously and exports compact JSON.

## Checks and results

| Gate | Recorded outcome |
|---|---|
| Match at least 600 small jobs and reject 15 damaged results | 1,290 jobs matched across 20,258 complete assignments. All 21 mutations detected |
| Never lose to a valid baseline in 240 paired revisions | 132 feasible, 108 infeasible. All methods agreed on feasibility |
| Four 512-row stresses, 5 CPU seconds per method per case, 384 MiB process peak | Passed. Peak exact CPU 74,009 µs. Shared peak RSS 82,700 KiB |
| Subpath, keyboard, downloads, bilingual rendering, reload, four widths | Chromium 1366, 768, 390 and 320 px. No console errors or failed requests. Twelve axe scans with no reported violations |

`reference.py` exhaustively retains even expensive prefixes on small free domains. Seeds 710205–710208 produce 640 feasible and 640 infeasible jobs plus ten directed cases. It compares whole JSON values including optimum counts, ranges, forced IDs and prefixes. Negative controls include missing alternatives, counting the product of marginal choices, a crossed boundary and an ignored lock. This comparison requires a small enumerable instance. Larger checks verify legality and scoring, plus the closed-form count C(2048,512) for the all-new stress. Other stresses include RGB shifts, reversed order and a one-slot shortfall on row 512.

| Method | Total effort | Total shift | Higher effort | Same effort, more shift | Tied |
|---|---:|---:|---:|---:|---:|
| Exact | 14329 | 32413 | 0 | 0 | 132 |
| Earliest | 35663 | 188420 | 131 | 0 | 1 |
| Retain if possible | 17850 | 46551 | 89 | 13 | 30 |
| Nearest | 18701 | 45764 | 98 | 1 | 33 |

Totals cover only feasible paired cases. Earliest packs from the left. Retain keeps the old address when a full suffix still fits, falling back to earliest. Nearest minimises current shift with the same suffix check. Both compute latest bounds backwards. Across 96 slack and 96 tight revisions, 85 and 47 were feasible respectively. All 48 deliberate conflicts failed as expected. Cases vary universe count, reservations, locks, insertions and order changes. Seeds, job and result digests, failures and counterexamples are in [benchmark.json](evidence/benchmark.json). The xorshift generator and rotated method order are in `benchmark.mjs`.

The 19.7% reduction is a ratio of effort totals against Retain. It depends on the synthetic distribution and assumed weights. Exact solved a richer problem at higher CPU cost. The peak for each greedy method was under 3.5 ms in this run. Each method received the same input and ceiling. Timings include solver work, exclude generation and independent checks, and vary between runs. Recorded on Linux x86-64, AMD EPYC 9V74, pinned to one CPU. Versions in `runtime.lock`. Browser checks include direct contrast and hit testing where axe could not resolve backgrounds. Only Chromium was tested. Automated checks do not establish full accessibility.

## Reproduction

Run from the source root with the pinned versions. Choose an available CPU instead of 0 if necessary.

```sh
node cli.mjs demo | cmp - evidence/demo.json
node --test test.mjs
python3 -B reference.py | cmp - evidence/reference.json
taskset -c 0 node --max-old-space-size=192 benchmark.mjs > ../rerun.json
node - <<'JS'
const a=require('./evidence/benchmark.json'), b=require('../rerun.json')
delete a.measurements
delete b.measurements
require('node:assert/strict').deepEqual(a,b)
JS
python3 -B release.py ../dist
```

Optional browser replay with Chromium on PATH as chromium, using a fresh directory for tools.

```sh
python3 -m venv ../qa-env
../qa-env/bin/python -m pip install -r requirements.txt
mkdir ../qa-js
cp qa/package*.json ../qa-js/
npm ci --prefix ../qa-js --ignore-scripts --no-audit --no-fund
../qa-env/bin/python -B browser.py ../shots --axe ../qa-js/node_modules/axe-core/axe.min.js
```

The MIT distribution contains original source, fictional fixtures and measurements. No third-party assets or runtime libraries ship on the site. Test dependencies only are Playwright (Apache-2.0), greenlet (MIT and PSF-2.0), pyee (MIT), typing_extensions (PSF-2.0) and axe-core (MPL-2.0). Reference wheel checksums are in qa/wheels.sha256.
