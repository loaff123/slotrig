import { solve, csv } from './core.mjs'
import { cases } from './presets.mjs'
import { readFileSync } from 'node:fs'
try {
  const [cmd, format, ...extra] = process.argv.slice(2)
  if (extra.length || (format && format !== '--csv')) throw Error('Unexpected arguments')
  const input = () => JSON.parse(readFileSync(0, 'utf8'))
  if (cmd === 'batch' && !format) console.log(JSON.stringify(input().map((j) => solve(j))))
  else {
    const job = cmd === '-' ? input() : Object.hasOwn(cases, cmd) ? cases[cmd] : null
    if (!job) throw Error('Usage: node cli.mjs demo|pars|split|clash|- [--csv] or batch')
    const result = solve(job)
    process.stdout.write(format ? csv(job, result) : JSON.stringify(result, null, 2) + '\n')
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
