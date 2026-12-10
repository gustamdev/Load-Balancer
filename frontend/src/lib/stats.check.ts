// Self-check, no framework: node src/lib/stats.check.ts
import assert from 'node:assert/strict'
import { backendShare, clientStats } from './stats.ts'
import type { Trace } from './types.ts'

const t = (client: string, backend: string, status = 200) => ({ client, backend, status }) as Trace
const rows = clientStats([t('c1', 'A'), t('c1', 'A'), t('c2', 'A'), t('c2', 'B', 503), t('c3', 'C')])
assert.equal(rows[0].client, 'c1')
assert.equal(rows[0].sticky, true)
assert.equal(rows.find((r) => r.client === 'c2')!.sticky, false)
assert.equal(rows.find((r) => r.client === 'c2')!.errors, 1)
assert.equal(rows.find((r) => r.client === 'c3')!.sticky, false) // one request proves nothing

const share = backendShare([{ t: 1, rps: 4, errors: 0, p95_ms: 1, by_backend: { A: 3, B: 1 } }])
assert.deepEqual(share, { A: 0.75, B: 0.25 })
assert.deepEqual(backendShare([]), {})
console.log('stats ok')

import { colorName } from './color.ts'
assert.equal(colorName('#ffffff'), 'branca')
assert.equal(colorName('#111111'), 'preta')
assert.equal(colorName('#c4141c'), 'vermelha')
assert.equal(colorName('#1d3fd8'), 'azul')
assert.equal(colorName('#0f6b3a'), 'verde')
assert.equal(colorName('#888888'), 'cinza')
assert.equal(colorName('#e8e2d6'), 'branca')
assert.equal(colorName('#3d4a3a'), 'verde')
console.log('color ok')
