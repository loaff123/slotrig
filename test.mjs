import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { solve, csv, address } from './core.mjs'
import { demo, split, pars, clash } from './presets.mjs'

test('inserted wash has two correlated choices and a forced beam', () => {
  const saved = structuredClone(demo)
  const a = solve(demo)
  assert.deepEqual(demo, saved)
  assert.deepEqual([a.effort, a.travel, a.count, a.forced], [5, 48, '26', ['Beam-1']])
  assert.deepEqual(a.ranges[1], [
    [33, 33],
    [65, 65],
  ])
  assert.deepEqual(a.ranges[6], [[257, 269]])
  assert.equal(solve(demo, { id: 'Beam-1', start: 177 }).ok, false)
})
test('every marginal partitions the optimum count, including unlocked and new fixtures', () => {
  for (const job of [demo, pars, split]) {
    const ref = solve(job)
    ref.ranges.forEach((options, i) => {
      let sum = 0n
      for (const [a, b] of options)
        for (let start = a; start <= b; start++) {
          const r = solve(job, { id: job.fixtures[i].id, start })
          assert.deepEqual([r.effort, r.travel, r.starts[i]], [ref.effort, ref.travel, start])
          sum += BigInt(r.count)
        }
      assert.equal(String(sum), ref.count)
    })
  }
})
test('production mode example distinguishes expensive from impossible', () => {
  const a = solve(pars),
    b = solve(pars, { id: 'Floor-L', start: 8 })
  assert.deepEqual([a.effort, a.travel, a.forced], [2, 14, ['Floor-L', 'Floor-C']])
  assert.deepEqual([b.effort, b.travel, b.forced], [10, 14, ['Truss-C', 'Truss-R']])
})
test('earliest prefix and refused incomplete export', () => {
  const a = solve(clash)
  assert.deepEqual(a, { ok: false, failed: 4, starts: [17, 33, 65, 97] })
  assert.throws(() => csv(clash, a))
  assert.deepEqual(solve({ ...demo, blocked: [[1, 512]] }), { ok: false, failed: 0, starts: [] })
})
test('address boundaries and CSV carry', () => {
  assert.deepEqual([1, 512, 513, 2048].map(address), ['1.001', '1.512', '2.001', '4.512'])
  assert.match(csv(split, solve(split)), /Bar-R,48,1,449,2,76,123,move,7,true\r\n/)
})
test('invalid shape, collisions, pins and limits fail', () => {
  for (const patch of [
    { id: 'Guest' },
    { id: '=CMD' },
    { id: 'A'.repeat(25) },
    { width: 0 },
    { weight: 1000 },
    { weight: 0.5 },
    { old: 511 },
    { zone: 2 },
    { lock: 1 },
    { old: 15 },
    { old: 0, lock: true },
    { extra: 0 },
  ]) {
    const j = structuredClone(pars)
    Object.assign(j.fixtures[0], patch)
    assert.throws(() => solve(j))
  }
  for (const patch of [
    { fixtures: [] },
    { universes: 5 },
    { blocked: [[5, 4]] },
    { blocked: [[1, 513]] },
    { blocked: Array(2049).fill([1, 1]) },
    { fixtures: Array(513).fill(pars.fixtures[0]) },
  ]) {
    assert.throws(() => solve({ ...pars, ...patch }))
  }
  for (const pin of [{ id: 'Unknown', start: 1 }, { id: 'Guest', start: 513 }, {}])
    assert.throws(() => solve(pars, pin))
})
test('four universes and alternating holes keep fragmented intervals separate', () => {
  const j = {
    universes: 4,
    fixtures: Array.from({ length: 512 }, (_, i) => ({
      ...demo.fixtures[2],
      width: 1,
      id: 'F' + i,
    })),
    blocked: Array.from({ length: 1024 }, (_, i) => [2 * i + 2, 2 * i + 2]),
  }
  const r = solve(j)
  assert.equal(
    r.ranges.reduce((n, x) => n + x.length, 0),
    262656,
  )
  assert.deepEqual(r.ranges[511].at(-1), [2047, 2047])
  let ways = 1n
  for (let i = 1n; i <= 512n; i++) ways = (ways * (512n + i)) / i
  assert.equal(r.count, String(ways))
})
test('CLI rejects bad input without a partial sheet and accepts rig JSON', () => {
  const run = (args, input) =>
    spawnSync(process.execPath, ['cli.mjs', ...args], { input, encoding: 'utf8' })
  for (const [args, input] of [
    [['-'], '{'],
    [['clash', '--csv'], ''],
    [['-', '--csv'], '{}'],
    [['batch'], '[{},{}]'],
  ]) {
    const r = run(args, input)
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
  }
  assert.deepEqual(JSON.parse(run(['-'], JSON.stringify(split)).stdout), solve(split))
})
