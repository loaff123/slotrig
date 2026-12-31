import { address, solve, csv } from './core.mjs'
import { cases } from './presets.mjs'
import { plot, action } from './plot.mjs'
const $ = (id) => document.getElementById(id)
let zh = false,
  custom = null,
  which = 'demo',
  job = cases.demo,
  result = solve(job),
  view = result,
  pin = null,
  selected = 1,
  u = 1
const t = (en, cn) => (zh ? cn : en)
const string = (id, s) => ($(id).textContent = s)
function el(tag, text, cls = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = cls
  return node
}
const actions = () => ({
  keep: t('Keep', '保留'),
  move: t('Move', '改址'),
  add: t('Add', '新增'),
  wait: t('Open', '待排'),
})
function samples() {
  const names = {
    demo: t('Club wash', '俱乐部染色灯'),
    pars: t('PAR extension', '增设 PAR 灯'),
    split: t('Two universes', '跨域改址'),
    clash: t('Lock conflict', '锁定冲突'),
  }
  if (custom) names.custom = t('My rig', '我的灯具')
  $('sample').replaceChildren(...Object.entries(names).map(([k, v]) => new Option(v, k)))
  $('sample').value = which
}
function render() {
  document.documentElement.lang = zh ? 'zh-Hans' : 'en'
  $('language').lang = zh ? 'en' : 'zh-Hans'
  string('language', t('简体中文', 'English'))
  for (const node of document.querySelectorAll('[data-t]'))
    node.textContent = t(...node.dataset.t.split('|'))
  $('sample').ariaLabel = t('Example', '案例')
  $('universe').ariaLabel = t('Universe', '域')
  samples()
  $('universe').replaceChildren(
    ...Array.from(
      { length: job.universes },
      (_, i) => new Option(t('Universe ', '域 ') + (i + 1), i + 1),
    ),
  )
  const { ok, effort, travel, count, forced, failed, starts } = result
  const stats = ok
    ? [
        [effort, t('Move effort', '改址工作量')],
        [travel, t('Shift in slots', '通道偏移合计')],
        [count, t('Optimal patches', '最优方案数')],
        [forced.length, t('Forced moves', '必改灯具')],
      ]
    : [
        [starts.length, t('Rows placed', '可排灯具')],
        [failed + 1, t('First failure', '首个失败行')],
      ]
  $('stats').replaceChildren(
    ...stats.map(([v, k]) => {
      const box = el('div', '')
      box.append(el('b', v), el('span', k))
      return box
    }),
  )
  $('issue').hidden = ok
  string(
    'issue',
    ok
      ? ''
      : job.fixtures[failed].id +
          t(
            ' cannot fit even after the earliest prefix. Check its lock, zone, width or reservations. Map shows the partial patch only.',
            ' 在前序灯具全部靠前时仍放不下。请检查锁定、域、宽度和预留段。图中仅显示已排部分。',
          ),
  )
  $('csv').disabled = !ok
  string('size', job.fixtures.length + t(' fixtures', ' 台'))
  const names = actions()
  $('rows').replaceChildren(
    ...job.fixtures.map((f, i) => {
      const btn = el('button', '', 'cols'),
        s = view.starts[i],
        kind = action(f, s)
      btn.dataset.index = i
      if (f.lock) btn.title = t('Locked', '锁定')
      btn.append(
        el('span', f.id + (f.lock ? ' •' : '')),
        el('span', address(f.old)),
        el('strong', address(s)),
        el('span', forced?.includes(f.id) ? t('Forced', '必改') : names[kind], kind),
      )
      return btn
    }),
  )
  inspect()
}
function map() {
  $('universe').value = u
  const free = plot($('grid'), job, view.starts, u, selected, t)
  string(
    'mapnote',
    free +
      t(' free · 32 channels per row', ' 空闲 · 每行 32 个通道') +
      '   /   ' +
      t('Reserved ', '预留 ') +
      (job.blocked
        .map(([a, b]) => [Math.max(a, (u - 1) * 512 + 1), Math.min(b, u * 512)])
        .filter(([a, b]) => a <= b)
        .map(([a, b]) => ((a - 1) % 512) + 1 + '–' + (((b - 1) % 512) + 1))
        .join(', ') || '—'),
  )
}
function inspect() {
  for (const row of $('rows').children)
    row.setAttribute('aria-pressed', Number(row.dataset.index) === selected)
  const f = job.fixtures[selected],
    s = view.starts[selected]
  u = s ? Math.ceil(s / 512) : f.zone || Math.ceil(f.old / 512) || 1
  map()
  string('focus', f.id + (f.lock ? t(' · Locked', ' · 锁定') : ''))
  string('change', address(f.old) + ' → ' + address(s))
  const status = !result.ok
    ? ''
    : !f.old
      ? t('New fixture', '新增灯具')
      : result.forced.includes(f.id)
        ? t('Must move in every optimum', '所有最优方案均须改址')
        : t('Can keep original address', '可保留原址')
  string(
    'detail',
    f.width +
      t(' channels', ' 个通道') +
      (f.old ? t(' · Weight ', ' · 权重 ') + f.weight : '') +
      (f.zone ? t(' · Universe ', ' · 域 ') + f.zone : '') +
      (status ? ' · ' + status : ''),
  )
  $('choices').hidden = !result.ok
  string('note', '')
  if (!result.ok) return
  if (result.forced.includes(f.id)) {
    const keep = solve(job, { id: f.id, start: f.old })
    $('detail').append(
      keep.ok
        ? t(' · Keeping it raises the best cost to ', ' · 保留时最低成本升为 ') +
            keep.effort +
            ' / ' +
            keep.travel +
            t(' (effort / shift)', '（工作量 / 偏移）')
        : t(' · Keeping it is infeasible', ' · 保留原址无解'),
    )
  }
  const options = []
  for (const [a, b] of result.ranges[selected])
    for (let k = a; k <= b; k++) options.push(new Option(address(k), k))
  $('pick').replaceChildren(...options)
  $('pick').value = s
  $('clear').disabled = !pin
  string(
    'note',
    (pin
      ? t('Pinned ', '指定 ') +
        pin.id +
        ' @ ' +
        address(pin.start) +
        ' · ' +
        view.count +
        t(' matching patches. ', ' 个匹配方案。')
      : '') +
      t(
        'Pin one start to see a compatible patch. Totals and forced moves cover all optima.',
        '可指定一个起址查看相容方案。统计和必改标识涵盖全部最优方案。',
      ),
  )
}
function load(key, rig) {
  const answer = solve(rig)
  job = rig
  which = key
  view = result = answer
  pin = null
  selected = result.ok ? (key === 'demo' ? 1 : 0) : result.failed
  render()
  $('rows').scrollTop = 0
}
function download(name, value) {
  const a = document.createElement('a'),
    sheet = name.endsWith('.csv')
  a.href = URL.createObjectURL(
    new Blob([sheet ? value : JSON.stringify(value) + '\n'], {
      type: sheet ? 'text/csv' : 'application/json',
    }),
  )
  a.download = 'slotrig-' + name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
$('job').onclick = () => download('rig.json', job)
$('save').onclick = () => download('result.json', { job, result, pin, view })
$('csv').onclick = () => download('moves.csv', csv(job, { ...view, forced: result.forced }))
$('language').onclick = () => {
  zh = !zh
  render()
}
$('sample').onchange = (e) =>
  load(e.target.value, e.target.value === 'custom' ? custom : cases[e.target.value])
$('universe').onchange = (e) => {
  u = Number(e.target.value)
  map()
}
$('rows').onclick = (e) => {
  const row = e.target.closest('button')
  if (row) {
    selected = Number(row.dataset.index)
    inspect()
  }
}
$('grid').onclick = (e) => {
  if (e.target.dataset.index !== undefined) {
    selected = Number(e.target.dataset.index)
    inspect()
    const row = $('rows').children[selected]
    $('rows').scrollTop = row.offsetTop
  }
}
$('pin').onclick = () => {
  const start = Number($('pick').value)
  pin = { id: job.fixtures[selected].id, start }
  view = solve(job, pin)
  render()
}
$('clear').onclick = () => {
  view = result
  pin = null
  render()
  $('pick').focus()
}

function explain(error) {
  if (!zh) return error.message
  if (error instanceof SyntaxError) return 'JSON 语法错误'
  return error.message
    .replace(/^Row (\d+) /, '第 $1 台灯具的')
    .replace('Expected up to 2048 reserved intervals', '预留段最多 2048 个')
    .replace('Expected [first,last] reserved interval', '预留段格式应为 起址-末址')
    .replace('Expected 1..512 fixtures', '须有 1 至 512 台灯具')
    .replace('needs a unique short ID starting with a letter', '编号不符合要求或重复')
    .replace('old span crosses a universe', '原通道范围跨域')
    .replace('old span overlaps another at ', '原通道与其他灯具重叠，地址 ')
    .replace(
      'lock requires an old start and must be boolean when set',
      '锁定值须为布尔值，新增灯具不能锁定',
    )
    .replace('must be an integer in', '必须是整数，范围')
    .replace(' requires ', '须包含以下字段 ')
}
function parse(text) {
  if (text.trim().startsWith('{')) return JSON.parse(text)
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((r) => r.trim())
  const number = (x) => {
    if (!/^\d+$/.test(x)) throw Error(t('Use whole decimal numbers', '请用十进制整数'))
    return Number(x)
  }
  const universes = number(lines[0])
  const blocked =
    lines[1] === '-' ? [] : (lines[1] || '').split(/\s+/).map((r) => r.split('-').map(number))
  const fixtures = lines.slice(2).map((r, i) => {
    const [id, ...fields] = r.split(/\s+/)
    if (fields.length !== 5 || !['0', '1'].includes(fields[3]))
      throw Error(
        t('Check fields and 0/1 lock on line ', '请检查字段及锁定值（0/1），行号 ') + (i + 3),
      )
    const [width, old, weight, lock, zone] = fields.map(number)
    return { id, width, old, weight, lock: !!lock, zone }
  })
  return { universes, blocked, fixtures }
}
$('edit').onclick = () => {
  $('text').value = [
    job.universes,
    job.blocked.map((r) => r.join('-')).join(' ') || '-',
    ...job.fixtures.map((f) => [f.id, f.width, f.old, f.weight, +f.lock, f.zone].join(' ')),
  ].join('\n')
  string('error', '')
  $('editor').showModal()
  $('text').focus()
}
$('cancel').onclick = () => $('editor').close()
$('use').onclick = () => {
  try {
    const next = parse($('text').value)
    load('custom', next)
    custom = next
    samples()
    $('editor').close()
  } catch (e) {
    string('error', t('Check input. ', '请检查输入。') + explain(e))
  }
}
render()
