import assert from 'node:assert/strict'
import { detectTier, governor } from '../quality.js'

const ua = (device) => `Mozilla/5.0 (X11; Linux x86_64; ${device}) PicoBrowser/3.3 Chrome/105 VR Safari/537.36`
assert.equal(detectTier({ userAgent: ua('PICO 4') }), 'smooth')
assert.equal(detectTier({ userAgent: ua('PICO 4 Ultra') }), 'balanced')
assert.equal(detectTier({ userAgent: ua('PICO Space Pro') }), 'high')
assert.equal(detectTier({ userAgent: ua('Unknown'), gpu: 'Adreno (TM) 740' }), 'balanced')
assert.equal(detectTier({ userAgent: ua('Unknown') }), 'smooth')
assert.equal(detectTier({ userAgent: 'Mozilla/5.0 (iPhone)', mobile: true }), 'balanced')
assert.equal(detectTier({ userAgent: 'Mozilla/5.0 (Macintosh)' }), 'high')

const calls = []
const watch = governor([() => calls.push('a'), () => calls.push('b')])
const run = (n, ms, busy) => {
  for (let i = 0; i < n; i++) watch.sample(ms, busy)
}
run(1000, 16.7)
assert.deepEqual(calls, [], 'steady playback keeps full detail')
run(1000, 40, true)
assert.deepEqual(calls, [], 'loading hitches do not count')
for (let i = 0; i < 40; i++) {
  run(24, 16.7)
  run(1, 60)
}
assert.deepEqual(calls, [], 'isolated hitches do not count')
run(300, 33)
assert.deepEqual(calls, ['a'])
run(3000, 33)
assert.deepEqual(calls, ['a', 'b'], 'stops at the last step')
console.log('Quality tiers and frame governor passed')
