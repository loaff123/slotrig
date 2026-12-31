import { address } from './core.mjs'

export function action(f, s) {
  return !s ? 'wait' : !f.old ? 'add' : f.old === s ? 'keep' : 'move'
}

export function plot(grid, job, starts, u, selected, t) {
  const offset = (u - 1) * 512
  const cells = [],
    fragment = document.createDocumentFragment()
  for (let i = 0; i < 512; i++) {
    if (i % 32 === 0) {
      const label = document.createElement('span')
      label.textContent = String(i + 1).padStart(3, '0')
      fragment.append(label)
    }
    const el = document.createElement('i'),
      s = offset + 1 + i
    const blocked = job.blocked.some(([lo, hi]) => lo <= s && s <= hi)
    el.className = blocked ? 'reserved' : 'empty'
    el.title = address(s) + ' · ' + (blocked ? t('Reserved', '预留') : t('Free', '空闲'))
    fragment.append(el)
    cells.push(el)
  }
  starts.forEach((s, k) => {
    if (Math.ceil(s / 512) !== u) return
    const f = job.fixtures[k]
    for (let j = 0; j < f.width; j++) {
      const el = cells[s + j - offset - 1]
      el.className = action(f, s) + (k === selected ? ' selected' : '') + (j === 0 ? ' first' : '')
      el.dataset.index = k
      el.title = address(s + j) + ' · ' + f.id + ' +' + j
    }
  })
  grid.replaceChildren(fragment)
  return cells.filter((c) => c.className === 'empty').length
}
