// Encode (effort, travel) exactly. At most 512 * 2047 travel in a patch.
const BASE = 2 ** 20
function requireValue(value, message) {
  if (!value) throw new Error(message)
}
function keys(obj, fields, name) {
  requireValue(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      Object.keys(obj).sort().join(' ') === fields &&
      Object.keys(obj).length === fields.split(' ').length,
    name + ' requires ' + fields,
  )
}
function integer(x, min, max, name) {
  requireValue(
    Number.isInteger(x) && min <= x && x <= max,
    name + ' must be an integer in ' + min + '..' + max,
  )
}
function fits(s, w) {
  return ((s - 1) % 512) + w <= 512
}
export function validate(job) {
  keys(job, 'blocked fixtures universes', 'Job')
  const { universes, blocked, fixtures } = job
  integer(universes, 1, 4, 'universes')
  const n = universes * 512
  requireValue(
    Array.isArray(blocked) && blocked.length <= 2048,
    'Expected up to 2048 reserved intervals',
  )
  const filled = new Uint8Array(n + 1)
  for (const r of blocked) {
    requireValue(Array.isArray(r) && r.length === 2, 'Expected [first,last] reserved interval')
    integer(r[0], 1, n, 'first')
    integer(r[1], r[0], n, 'last')
    filled.fill(1, r[0], r[1] + 1)
  }
  requireValue(
    Array.isArray(fixtures) && fixtures.length >= 1 && fixtures.length <= 512,
    'Expected 1..512 fixtures',
  )
  const ids = new Set(),
    occupied = new Uint8Array(n + 1)
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i],
      row = 'Row ' + (i + 1) + ' '
    keys(f, 'id lock old weight width zone', row)
    const { id, width, old, weight, lock, zone } = f
    requireValue(
      typeof id === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(id) && !ids.has(id),
      row + 'needs a unique short ID starting with a letter',
    )
    ids.add(id)
    integer(width, 1, 512, row + 'width')
    integer(weight, 1, 999, row + 'weight')
    integer(zone, 0, universes, row + 'zone')
    integer(old, 0, n, row + 'old')
    requireValue(
      typeof lock === 'boolean' && (!lock || old > 0),
      row + 'lock requires an old start and must be boolean when set',
    )
    if (old) {
      requireValue(fits(old, width), row + 'old span crosses a universe')
      for (let s = old; s < old + width; s++) {
        requireValue(!occupied[s], row + 'old span overlaps another at ' + s)
        occupied[s] = 1
      }
    }
  }
  // Length of the contiguous usable run including slot s, clipped at boundaries.
  const room = new Uint16Array(n + 2)
  for (let s = n; s > 0; s--) if (!filled[s]) room[s] = 1 + (s % 512 ? room[s + 1] : 0)
  return room
}

function cost(f, s, room, pin) {
  if (
    room[s] < f.width ||
    (f.zone && Math.ceil(s / 512) !== f.zone) ||
    (f.lock && s !== f.old) ||
    (pin && pin.id === f.id && s !== pin.start)
  )
    return Infinity
  return f.old && f.old !== s ? BASE * f.weight + Math.abs(s - f.old) : 0
}

export function solve(job, pin = null) {
  const room = validate(job)
  const rows = job.fixtures,
    m = rows.length,
    n = job.universes * 512
  if (pin !== null) {
    keys(pin, 'id start', 'Pin')
    requireValue(
      rows.some((f) => f.id === pin.id),
      'Unknown fixture',
    )
    integer(pin.start, 1, n, 'Pinned start')
  }
  // Earliest prefix is a feasibility certificate. Any later prefix leaves less room.
  const starts = []
  for (let i = 0, s = 1; i < m; i++) {
    while (s <= n && cost(rows[i], s, room, pin) === Infinity) s++
    if (s > n) return { ok: false, failed: i, starts }
    starts.push(s)
    s += rows[i].width
  }

  // best[i][s] includes all starts >= s. Count only the current and next rows.
  const best = Array(m + 1)
  best[m] = new Float64Array(n + 2)
  let counts = Array(n + 2).fill(1n)
  for (let i = m - 1; i >= 0; i--) {
    const f = rows[i],
      cur = (best[i] = new Float64Array(n + 2)),
      ways = Array(n + 2).fill(0n)
    cur[n + 1] = Infinity
    for (let s = n; s >= 1; s--) {
      const local = cost(f, s, room, pin),
        tail = s + f.width
      const take = local === Infinity ? Infinity : local + best[i + 1][tail]
      cur[s] = Math.min(take, cur[s + 1])
      if (cur[s] === Infinity) continue
      if (take === cur[s]) ways[s] = counts[tail]
      if (cur[s + 1] === cur[s]) ways[s] += ways[s + 1]
    }
    counts = ways
  }

  const total = best[0][1],
    forced = [],
    ranges = []
  let before = new Float64Array(n + 2),
    floor = 1,
    spent = 0
  for (let i = 0; i < m; i++) {
    const f = rows[i],
      after = new Float64Array(n + 2).fill(Infinity),
      options = []
    let chosen = false,
      canKeep = false
    for (let s = 1; s <= n; s++) {
      const local = cost(f, s, room, pin)
      if (local === Infinity) continue
      const tail = s + f.width
      after[tail] = before[s] + local
      // Marginals combine independently optimal prefix and suffix about this start.
      if (after[tail] + best[i + 1][tail] === total) {
        if (options.at(-1)?.[1] === s - 1) options.at(-1)[1] = s
        else options.push([s, s])
        if (s === f.old) canKeep = true
      }
      // The displayed witness has to extend the actual choices already made.
      if (!chosen && s >= floor && spent + local + best[i + 1][tail] === total) {
        starts[i] = s
        floor = tail
        spent += local
        chosen = true
      }
    }
    for (let s = 2; s <= n + 1; s++) after[s] = Math.min(after[s - 1], after[s])
    before = after
    ranges.push(options)
    if (f.old && !canKeep) forced.push(f.id)
  }
  return {
    ok: true,
    effort: Math.floor(total / BASE),
    travel: total % BASE,
    count: String(counts[1]),
    starts,
    ranges,
    forced,
  }
}

export function address(s) {
  return s ? Math.ceil(s / 512) + '.' + String(((s - 1) % 512) + 1).padStart(3, '0') : '—'
}
export function csv(job, result) {
  requireValue(result.ok, 'No complete patch')
  const lines = ['id,width,old_universe,old_start,universe,start,end,action,effort,must_move']
  job.fixtures.forEach((f, i) => {
    const s = result.starts[i],
      action = !f.old ? 'add' : s === f.old ? 'keep' : 'move'
    lines.push(
      [
        f.id,
        f.width,
        f.old ? Math.ceil(f.old / 512) : '',
        f.old ? ((f.old - 1) % 512) + 1 : '',
        Math.ceil(s / 512),
        ((s - 1) % 512) + 1,
        ((s - 1) % 512) + f.width,
        action,
        action === 'move' ? f.weight : 0,
        result.forced.includes(f.id),
      ].join(','),
    )
  })
  return lines.join('\r\n') + '\r\n'
}
