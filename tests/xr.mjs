// Run from a project where three is installed. The simulated poses use metres.
// This covers state and timing. See references/xr-controls.md for physical-device checks.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const T = await import(
  createRequire(resolve('package.json'))
    .resolve('three')
    .replace(/three\.cjs$/, 'three.module.js')
)
let buttonElement
const ctx = new Proxy({}, { get: () => () => {} })
globalThis.window = { isSecureContext: true }
Object.defineProperty(globalThis, 'navigator', { value: { language: 'zh-CN' } })
globalThis.Path2D = class {}
globalThis.document = {
  body: {
    append(el) {
      buttonElement = el
    },
  },
  createElement: () => ({ style: {}, setAttribute() {}, getContext: () => ctx }),
  querySelector: () => buttonElement,
}
const { installXR, pinch } = await import('../xr/pico.mjs')
let session,
  ref = new EventTarget(),
  hits = 0,
  renders = 0
const checks = []
const assert = (value, label) => {
  if (!value) throw Error(label)
  checks.push(label)
}
Object.defineProperty(navigator, 'xr', {
  value: {
    isSessionSupported: async () => true,
    requestSession: async () => {
      session = Object.assign(new EventTarget(), {
        visibilityState: 'visible',
        inputSources: [],
        end: async () => {
          session.dispatchEvent(new Event('end'))
        },
      })
      return session
    },
  },
})
const r = {
  xr: {
    setReferenceSpaceType() {},
    setFramebufferScaleFactor() {},
    async setSession() {},
    getReferenceSpace: () => ref,
  },
  getRenderTarget() {
    return null
  },
  render() {
    renders++
  },
}
const scene = new T.Scene(),
  base = new T.PerspectiveCamera()
const v = installXR(T, r, scene, base, {
  title: '戏台',
  hint: '手势',
  icon: 'M-30 30 L0 -20 L30 30 Z',
  colors: ['#221607', '#f9dd98', '#fff8e8'],
  actions: [
    ['第一景', () => hits++],
    ['第二景', () => {}],
    ['第三景', () => {}],
  ],
})
const start = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await document.querySelector('.pico-enter').onclick({ stopPropagation() {} })
}
await start()
const origin = new T.Vector3(),
  front = new T.Vector3(0, 0, -1)
const ray = (x = 0, y = 0, z = -1) => ({
  position: origin,
  orientation: new T.Quaternion().setFromUnitVectors(front, new T.Vector3(x, y, z).normalize()),
})
const seal = ray(0.87, -0.56, -1.26),
  button = ray(-0.341, 0.127, -1.25),
  exit = ray(0.341, -0.112, -1.25),
  center = ray(),
  away = ray(2)
let target = seal,
  head = center,
  now = 1000
const frame = {
  getViewerPose: () => ({ transform: head }),
  getPose: () => ({ transform: target }),
  getJointPose: (j) => ({ transform: { position: j } }),
}
function tick(delta = 0) {
  now += delta
  if (v.begin(now, frame)) v.draw()
}
function hold(ms) {
  tick()
  while (ms > 0) {
    const part = Math.min(100, ms)
    tick(part)
    ms -= part
  }
}
const gaze = { targetRayMode: 'gaze' }
session.inputSources = [gaze]
hold(990)
assert(!v.menu, '0.99s seal')
target = center
tick(2)
target = seal
hold(990)
assert(!v.menu, 'cancel seal')
tick(10)
assert(v.menu && v.source === 'gaze', 'gaze open')
target = { position: origin, orientation: seal.orientation.clone().multiply(button.orientation) }
hold(990)
assert(hits === 0, '0.99s button')
tick(10)
hold(1500)
assert(hits === 1, 'button fires once')
target = seal
hold(1500)
assert(v.menu, 'blank stays open')
target = away
hold(990)
assert(v.menu, '0.99s away')
target = seal
tick(2)
target = away
hold(990)
assert(v.menu, 'away cancel')
tick(10)
assert(!v.menu, 'auto hide')
target = seal
hold(800)
session.visibilityState = 'hidden'
tick(2)
session.visibilityState = 'visible'
hold(300)
assert(!v.menu, 'interrupt clears timer')
const joint = (x, z) => ({ x, y: -0.28, z })
function hand(side) {
  const sign = side === 'right' ? 1 : -1
  const joints = {
    wrist: joint(0, -0.23),
    'middle-finger-phalanx-proximal': joint(0, -0.31),
    'index-finger-phalanx-proximal': joint(0.035 * sign, -0.31),
    'pinky-finger-phalanx-proximal': joint(-0.035 * sign, -0.31),
    'middle-finger-tip': joint(0, -0.39),
    'index-finger-tip': joint(0.035 * sign, -0.39),
    'thumb-tip': joint(0.09 * sign, -0.32),
  }
  return { handedness: side, hand: new Map(Object.entries(joints)) }
}
let left = hand('left'),
  right = hand('right')
session.inputSources = [left]
hold(850)
assert(
  !v.menu && scene.children[0].children.some((o) => o.visible && o.renderOrder === 10010),
  'palm countdown visible',
)
session.inputSources = [right]
hold(990)
assert(!v.menu, 'switch hands resets timer')
tick(10)
assert(v.menu, 'right palm opens')
head = away
hold(1000)
head = center
hold(1300)
assert(!v.menu, 'palm latched')
session.inputSources = []
tick(10)
head = seal
hold(1000)
assert(v.menu && v.source === 'head', 'head dwell')
head = center
session.inputSources = [gaze]
target = away
hold(1000)
session.inputSources = [left]
hold(1000)
assert(v.menu, 'left palm opens')
session.inputSources = [gaze]
target = exit
hold(1000)
assert(!v.active && scene.children.length === 0, 'exit and detach')
await start()
const pad = {
  targetRayMode: 'tracked-pointer',
  handedness: 'left',
  gamepad: { buttons: Array.from({ length: 6 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] },
}
session.inputSources = [pad]
target = center
tick(10)
pad.gamepad.axes[3] = -1
tick(16)
assert(v.y === 1, 'controller move')
pad.gamepad.buttons[4].pressed = true
tick(16)
assert(v.menu && !v.y, 'menu blocks game')
pad.gamepad.axes[3] = 0
pad.gamepad.buttons[4].pressed = false
tick(16)
pad.gamepad.buttons[0].pressed = true
target = button
tick(16)
assert(hits === 2, 'controller confirm')
hold(1200)
assert(hits === 2, 'controller latch')
pad.gamepad.buttons[0].pressed = false
tick(16)
target = exit
pad.gamepad.buttons[0].pressed = true
tick(16)
assert(!v.active, 'controller exit')
await start()
let heldRay = center,
  jointsRead = 0,
  gazeRead = 0
pad.targetRaySpace = {}
gaze.targetRaySpace = {}
frame.getPose = (space) => {
  if (space === pad.targetRaySpace) return heldRay && { transform: heldRay }
  gazeRead++
  return { transform: target }
}
frame.getJointPose = (j) => {
  jointsRead++
  return { transform: { position: j } }
}
pad.gamepad.buttons[0].pressed = false
session.inputSources = [gaze, pad]
target = seal
hold(900)
assert(!v.menu && v.source === 'gaze', 'idle controller leaves gaze active')
heldRay = { ...center, position: new T.Vector3(0, 0.05, 0) }
session.inputSources.push(right)
gazeRead = jointsRead = 0
hold(1250)
assert(
  !v.menu && v.source === 'controller' && !gazeRead && !jointsRead,
  'lift suppresses gaze and palm, cancels dwell',
)
pad.gamepad.buttons[4].pressed = true
tick(16)
assert(v.menu, 'face button opens from outside')
pad.gamepad.buttons[4].pressed = false
target = away
heldRay = button
hold(1150)
assert(v.menu && hits === 2 && !gazeRead && !jointsRead, 'controller hover ignores gaze and requires trigger')
pad.gamepad.buttons[0].pressed = true
tick(16)
assert(hits === 3, 'only controller confirms')
pad.gamepad.buttons[0].pressed = false
session.inputSources = [gaze, pad]
target = exit
heldRay = away
hold(1010)
assert(v.active && !v.menu, 'only controller dismisses')
target = seal
hold(1850)
assert(!v.menu && v.source === 'gaze', 'stationary controller returns to gaze with a fresh timer')
hold(1000)
assert(v.menu, 'dwell works after putting controller down')
heldRay = center
pad.gamepad.buttons[1].touched = true
tick(10)
assert(v.source === 'controller', 'touch resumes controller')
heldRay = null
tick(16)
assert(v.source === 'gaze', 'lost tracking releases controller')
session.inputSources = [right]
target = center
hold(1100)
assert(v.source === 'head', 'hand with no gaze uses head')
await session.end()
const handInput = hand('right')
const thumb = handInput.hand.get('thumb-tip')
Object.assign(thumb, joint(0.045, -0.39))
assert(pinch(frame, handInput, ref, false), 'pinch start')
thumb.x = 0.062
assert(pinch(frame, handInput, ref, true) && !pinch(frame, handInput, ref, false), 'pinch hysteresis')
thumb.x = 0.09
assert(!pinch(frame, handInput, ref, true), 'release')
console.log(checks.length, 'checks passed in', renders, 'simulated frames')
