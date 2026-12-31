// Synthetic ordered patch revisions. Run on Linux with
// taskset -c 0 node --max-old-space-size=192 benchmark.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { solve } from './core.mjs'

const cpuLimit = 5_000_000, rssLimit = 384 * 1024
const affinity = readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s*(.*)$/m)
assert.match(affinity?.[1] ?? '', /^\d+$/, 'pin to one CPU with taskset')
const universe = slot => Math.ceil(slot / 512)
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// xorshift32. Each case starts with its own nonzero state.
function random(seed) {
  let x = seed
  return n => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return Math.floor((x >>> 0) * n / 2 ** 32)
  }
}

function revision(seed, universes, kind) {
  const draw = random(seed)
  const pick = items => items[draw(items.length)]
  const tight = kind.startsWith('tight')
  const conflict = kind.startsWith('conflict')
  const fixtures = [], blocked = []
  let serial = 0
  for (let u = 1; u <= universes; u++) {
    // Build an existing patch in runs of similar units with inter-run gaps.
    const rows = []
    const base = 512 * (u - 1)
    const last = base + (tight ? 460 + draw(34) : 325 + draw(80))
    let cursor = base + 1 + draw(tight ? 4 : 24)
    while (cursor + 8 <= last) {
      const width = pick([3, 4, 6, 8, 12, 15, 16, 20, 24, 32])
      const group = 2 + draw(5)
      if (cursor + width - 1 > last) break
      for (let j = 0; j < group && cursor + width - 1 <= last; j++) {
        rows.push({id:'F' + ++serial, width, old:cursor, weight:pick([1, 1, 2, 3, 5, 8, 13]),
          lock:!conflict && draw(36) === 0, zone:draw(3) === 0 ? u : 0})
        cursor += width
      }
      cursor += draw(tight ? 4 : 20)
    }
    // Reserve an existing address, insert a unit, optionally reverse two neighbours.
    const hit = rows[draw(rows.length)]
    const end = hit.old + 2 + draw(10)
    blocked.push([hit.old, end])
    for (const row of rows) if (row.old >= hit.old && row.old <= end) row.lock = false
    if (kind.endsWith('swap')) {
      const at = draw(rows.length - 1)
      rows.splice(at, 2, rows[at + 1], rows[at])
    }
    rows.splice(draw(rows.length + 1), 0, {id:'F' + ++serial, width:pick([4, 6, 8, 12, 16]),
      old:0, weight:1, lock:false, zone:u})
    fixtures.push(...rows)
  }
  if (kind === 'conflict-reservation') {
    fixtures.find(row => row.old === blocked[0][0]).lock = true
  } else if (kind === 'conflict-order') {
    const [a, b] = fixtures.filter(f => f.old &&
      blocked.every(([lo, hi]) => f.old + f.width <= lo || f.old > hi))
    const i = fixtures.indexOf(a), j = fixtures.indexOf(b)
    a.lock = b.lock = true
    fixtures[i] = b
    fixtures[j] = a
  } else if (kind === 'conflict-capacity') {
    fixtures.push({id:'Bank', width:512, old:0, weight:1, lock:false, zone:universes})
  }
  return {universes, blocked, fixtures}
}

function stress(kind) {
  const blocked = []
  const fixtures = Array.from({length:512}, (_, i) => {
    const row = {id:'U' + (i + 1), width:1, old:0, weight:1, lock:false, zone:0}
    if (kind === 'rgb') {
      row.width = 3
      row.old = 4 * i + 1
      row.zone = universe(row.old)
      row.weight = i % 11 + 1
      if (i % 13 === 0) blocked.push([row.old, row.old + 2])
    } else if (kind === 'reverse') {
      row.old = 2048 - i * 4
      row.weight = 999
    } else if (kind === 'overflow') {
      row.width = 4
      if (i === 511) blocked.push([2048, 2048])
    }
    return row
  })
  return {universes:4, blocked, fixtures}
}

// A suffix placed as late as possible sets an exact upper bound for this row.
// Earlier starts preserve any feasible suffix. No heuristic needs backtracking.
function greedy({fixtures, universes, blocked}, method) {
  const cap = 512 * universes
  const used = new Uint8Array(cap + 1)
  for (const [a, b] of blocked) used.fill(1, a, b + 1)
  const legal = (f, s) => {
    if (f.lock && s !== f.old) return false
    if (f.zone && universe(s) !== f.zone) return false
    if (universe(s) !== universe(s + f.width - 1)) return false
    for (let t = s; t < s + f.width; t++) if (used[t]) return false
    return true
  }
  const latest = []
  if (method !== 'earliest') {
    let next = cap + 1
    for (let i = fixtures.length - 1; i >= 0; i--) {
      const f = fixtures[i]
      let s = next - f.width
      while (s > 0 && !legal(f, s)) s--
      if (s < 1) return null
      latest[i] = next = s
    }
  }
  let lo = 1
  const starts = []
  for (const [i, f] of fixtures.entries()) {
    const hi = latest[i] ?? cap - f.width + 1
    let best = null
    if (method === 'retain' && lo <= f.old && f.old <= hi && legal(f, f.old)) {
      best = f.old
    } else {
      for (let s = lo; s <= hi; s++) {
        if (!legal(f, s)) continue
        if (best === null || Math.abs(s - f.old) < Math.abs(best - f.old)) best = s
        if (!f.old || method !== 'nearest' || s >= f.old) break
      }
    }
    if (best === null) return null
    starts.push(best)
    lo = best + f.width
  }
  return starts
}

// Check directly against inclusive intervals, independently of both solvers.
function allowed(job, f, s) {
  const end = s + f.width - 1
  const u = Math.floor((s - 1) / 512) + 1
  return Number.isInteger(s) && s > 0 && u <= job.universes && end <= 512 * u &&
    (!f.zone || u === f.zone) && (!f.lock || s === f.old) &&
    job.blocked.every(([a, b]) => end < a || s > b)
}

function score(job, starts) {
  assert.equal(starts.length, job.fixtures.length)
  let prev = 0, effort = 0, travel = 0
  for (const [i, f] of job.fixtures.entries()) {
    const s = starts[i]
    assert(s > prev && allowed(job, f, s))
    prev = s + f.width - 1
    if (f.old && f.old !== s) {
      effort += f.weight
      travel += Math.abs(f.old - s)
    }
  }
  return [effort, travel]
}

function validate(job, answer) {
  if (!answer.ok) {
    let s = 1
    const starts = []
    for (const [failed, f] of job.fixtures.entries()) {
      while (s <= job.universes * 512 && !allowed(job, f, s)) s++
      if (s > job.universes * 512) {
        assert.deepEqual(answer, {ok:false, failed, starts})
        return null
      }
      starts.push(s)
      s += f.width
    }
    assert.fail('unexpected infeasibility')
  }
  const costs = score(job, answer.starts)
  assert.deepEqual(costs, [answer.effort, answer.travel])
  assert.equal(answer.ranges.length, job.fixtures.length)
  assert.match(answer.count, /^[1-9][0-9]*$/)
  const forced = []
  let upper = 1n, lower = 1n
  for (const [i, f] of job.fixtures.entries()) {
    const ranges = answer.ranges[i]
    let prev = -1, size = 0
    for (const [lo, hi] of ranges) {
      assert(Number.isInteger(lo) && Number.isInteger(hi) && lo > prev + 1 && hi >= lo)
      for (let s = lo; s <= hi; s++) assert(allowed(job, f, s))
      size += hi - lo + 1
      prev = hi
    }
    const includes = s => ranges.some(([a, b]) => s >= a && s <= b)
    assert(includes(answer.starts[i]))
    if (f.old && !includes(f.old)) forced.push(f.id)
    upper *= BigInt(size)
    if (BigInt(size) > lower) lower = BigInt(size)
  }
  assert.deepEqual(answer.forced, forced)
  assert(BigInt(answer.count) >= lower && BigInt(answer.count) <= upper)
  return costs
}

function checkNew(answer) {
  // Choose 512 starts from 2048, then sort them in fixture order.
  let ways = 1n
  for (let i = 1n; i <= 512n; i++) ways = ways * (1536n + i) / i
  assert.equal(answer.count, String(ways))
  for (let i = 0; i < 512; i++) {
    assert.equal(answer.starts[i], i + 1)
    assert.deepEqual(answer.ranges[i], [[i + 1, i + 1537]])
  }
}

const baselines = ['earliest', 'retain', 'nearest']
const methods = ['exact', ...baselines]
const summary = {feasible:0, infeasible:0, exactEffort:0, exactTravel:0}
for (const name of baselines) {
  summary[name] = {higherEffort:0, sameEffortMoreTravel:0, tie:0, effort:0, travel:0}
}
const paired = [], stresses = [], examples = {}
const measurements = {
  timingOrder:'CPU rows follow paired then stresses. Columns follow methods. Process CPU excludes generation and independent checks.',
  cpuUs:[], peakCpuUs:{}, maxRSSKiB:0
}

function run(job, kind, seed) {
  const regular = seed !== null
  const group = regular ? paired : stresses
  const record = {kind, seed, universes:job.universes, rows:job.fixtures.length,
    jobSHA256:digest(job)}
  const times = {}, results = {}
  // Rotate method order to spread warm-up and garbage collection effects.
  const offset = group.length % methods.length
  for (const name of [...methods.slice(offset), ...methods.slice(0, offset)]) {
    const start = process.cpuUsage()
    results[name] = name === 'exact' ? solve(job) : greedy(job, name)
    const {user, system} = process.cpuUsage(start)
    times[name] = user + system
    assert(times[name] <= cpuLimit, name + ' exceeded CPU budget in ' + kind)
    assert.equal(digest(job), record.jobSHA256, name + ' mutated input')
  }
  measurements.cpuUs.push(methods.map(name => times[name]))
  const answer = results.exact
  const exact = record.exact = validate(job, answer)
  record.resultSHA256 = digest(answer)
  if (exact) {
    record.count = answer.count
    record.forced = answer.forced.length
    if (regular) {
      summary.feasible++
      summary.exactEffort += exact[0]
      summary.exactTravel += exact[1]
    }
  } else {
    record.failed = answer.failed
    if (regular) summary.infeasible++
    if (regular && !examples[kind]) examples[kind] = {
      seed, failed:answer.failed, fixture:job.fixtures[answer.failed], prefix:answer.starts
    }
  }
  if (kind.startsWith('conflict') || kind === 'overflow') assert(!answer.ok)
  else if (!regular) assert(answer.ok)
  if (kind === 'new') checkNew(answer)
  if (kind === 'overflow') assert.equal(answer.failed, 511)
  for (const name of baselines) {
    const starts = results[name]
    assert.equal(starts !== null, answer.ok, name + ' feasibility')
    const costs = record[name] = starts && score(job, starts)
    if (!costs) continue
    const [de, dt] = [costs[0] - exact[0], costs[1] - exact[1]]
    assert(de > 0 || (de === 0 && dt >= 0), name + ' beat exact on ' + kind)
    if (!regular) continue
    const metric = de ? 'higherEffort' : dt ? 'sameEffortMoreTravel' : 'tie'
    summary[name][metric]++
    summary[name].effort += costs[0]
    summary[name].travel += costs[1]
    if (metric !== 'tie' && !examples[name]) examples[name] = {
      seed, kind, exact, alternative:costs, exactStarts:answer.starts, alternativeStarts:starts
    }
  }
  group.push(record)
}

// 12 repetitions × four universe counts × five revision scenarios.
for (let i = 0; i < 240; i++) {
  const seed = (0x51070001 + Math.imul(i, 0x9e3779b9)) >>> 0
  const conflict = ['reservation', 'order', 'capacity'][Math.floor(i / 20) % 3]
  const kind = ['slack', 'slack-swap', 'tight', 'tight-swap', 'conflict-' + conflict][i % 5]
  const universes = 1 + Math.floor(i / 5) % 4
  run(revision(seed, universes, kind), kind, seed)
}
for (const kind of ['new', 'rgb', 'reverse', 'overflow']) run(stress(kind), kind, null)
assert.equal(summary.feasible + summary.infeasible, 240)
assert(summary.feasible > 0 && summary.infeasible >= 48)
for (const [i, name] of methods.entries()) {
  measurements.peakCpuUs[name] = Math.max(...measurements.cpuUs.map(row => row[i]))
}
const report = {
  design:'Synthetic revisions. Paired summary excludes stresses. Costs [effort, travel], null if infeasible. Failed indices are zero-based.',
  methods, summary, paired, stresses, examples, measurements
}
const json = () => JSON.stringify(report) + '\n'
assert(Buffer.byteLength(json()) < 219000)
measurements.maxRSSKiB = process.resourceUsage().maxRSS
assert(measurements.maxRSSKiB <= rssLimit)
process.stdout.write(json())
