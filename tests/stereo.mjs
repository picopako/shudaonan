// Synthetic WebXR runtime, using actual browser WebGL for both eyes.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from 'vite'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  await checkStereo()
} finally {
  await browser.close()
  server.httpServer.close()
}
async function checkStereo() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 720 }, locale: 'zh-CN' })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && !/ReadPixels|readPixels/.test(m.text())))
      errors.push(m.text())
  })
  await page.addInitScript(() => {
    delete window.XRWebGLBinding
    WebGL2RenderingContext.prototype.makeXRCompatible = async () => {}
    window.XRWebGLLayer = class {
      constructor(session, gl) {
        window.gl = gl
      }
      framebufferWidth = 1440
      framebufferHeight = 720
      framebuffer = null
      getViewport(v) {
        return { x: v.eye === 'left' ? 0 : 720, y: 0, width: 720, height: 720 }
      }
    }
    const pose = (x) => ({
      matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1],
      position: { x, y: 0, z: 0 },
      orientation: { x: 0, y: 0, z: 0, w: 1 },
    })
    const views = ['left', 'right'].map((eye, i) => ({
      eye,
      transform: pose((i - 0.5) * 0.064),
      projectionMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.000015, -1, 0, 0, -0.0900007, 0],
    }))
    window.look = (yaw, pitch) => {
      const c = Math.cos(yaw),
        s = Math.sin(yaw),
        u = Math.cos(pitch),
        v = Math.sin(pitch)
      for (const [i, view] of views.entries()) {
        const x = (i - 0.5) * 0.064
        view.transform.matrix = [c, 0, -s, 0, s * v, u, c * v, 0, s * u, -v, c * u, 0, c * x, 0, -s * x, 1]
      }
    }
    const pad = {
      targetRayMode: 'tracked-pointer',
      handedness: 'left',
      targetRaySpace: {},
      gamepad: { buttons: Array.from({ length: 6 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] },
    }
    window.pad = pad
    window.captions = []
    window.titles = []
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.width === 1536 && this.canvas.height === 216) window.captions.push(text)
      if (this.canvas.width === 1152) window.titles.push(text)
      return fill.call(this, text, ...args)
    }
    const frame = {
      getJointPose: (position) => ({ transform: { position } }),
      getViewerPose: () => ({ views, transform: pose(0) }),
      getPose: () => ({ transform: window.handRay || pose(0) }),
    }
    Object.defineProperty(navigator, 'xr', {
      value: {
        isSessionSupported: async () => true,
        requestSession: async () => {
          const session = Object.assign(new EventTarget(), {
            visibilityState: 'visible',
            renderState: {},
            inputSources: [pad],
            supportedFrameRates: [72, 90],
            async updateTargetFrameRate(hz) {
              window.rate = hz
            },
            updateRenderState(state) {
              Object.assign(this.renderState, state)
            },
            requestReferenceSpace: async () => new EventTarget(),
            requestAnimationFrame: (fn) =>
              requestAnimationFrame((t) => {
                if (!session.ended) fn(t, frame)
              }),
            cancelAnimationFrame: (id) => cancelAnimationFrame(id),
            async end() {
              this.ended = true
              this.dispatchEvent(new Event('end'))
            },
          })
          window.session = session
          return session
        },
      },
    })
  })
  await page.goto(server.resolvedUrls.local[0])
  page.setDefaultTimeout(7000)
  await page.waitForSelector('#start:enabled')
  await page.click('#cover .vr')
  await page.waitForFunction(() => window.session && window.captions.length > 0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: '/tmp/shustereo.jpg' })
  if (process.env.XR_SHOTS) {
    await page.evaluate(() => document.querySelector('#toggle').click())
    for (const [t, yaw, pitch] of [
      ...[9, 18, 25, 34, 44, 50, 55, 63, 68, 76, 89, 96, 105, 128, 136, 158, 175, 183, 199].map((t) => [
        t,
        3.14,
        0,
      ]),
      ...[9, 18, 25, 34, 44, 46, 50, 55, 63, 68, 76, 89, 96, 105, 128, 136, 158, 175, 183, 199].flatMap(
        (t) => [
          [t, 1.13, 0],
          [t, -1.13, 0],
        ],
      ),
      [49, 0, 0],
      [51, 0, 0],
      [96, 0, 0],
      [97, 0, 0],
      [98, 0, 0],
      [181, 3.14, -0.4],
      [183, 3.14, -0.32],
      [186, 3.14, -0.39],
      [68, 3.14, -0.38],
      [158, 1.57, 0],
      [158, -1.57, 0],
      [158, 2.24, 0],
      [136, 2.19, 0],
      [9, 0, 0],
      [9, 1.2, 0],
      [40, 0, 0],
      [44, 0, 0],
      [44, 0, 0.52],
      [46, 0, -1],
      [50, 0, 0],
      [55, 0, 0],
      [68, 1.52, -0.27],
      [68, 3.14, 0],
      [76, 0, 0],
      [105, 0, 0],
      [136, 0, 0],
      [136, 1.3, 0],
      [158, 0, 0],
      [158, 3.14, 0],
      [199, 0, 0],
    ]) {
      await page.evaluate(
        ([t, yaw, pitch]) => {
          const seek = document.querySelector('#seek')
          seek.value = t
          seek.dispatchEvent(new Event('input'))
          window.look(yaw, pitch)
        },
        [t, yaw, pitch],
      )
      await page.waitForTimeout(340)
      await page.screenshot({ path: '/tmp/shu-eye-' + t + '-' + yaw + '-' + pitch + '.jpg' })
    }
    await page.evaluate(() => {
      window.look(0, 0)
      document.querySelector('#toggle').click()
    })
  }
  const key = async (i, pressed) => {
    await page.evaluate(([i, p]) => (window.pad.gamepad.buttons[i].pressed = p), [i, pressed])
    await page.waitForTimeout(300)
  }
  await key(4, true)
  await key(4, false)
  await page.screenshot({ path: '/tmp/shumenu.jpg' })
  async function point(x, y) {
    await page.evaluate(
      ([x, y]) => {
        const z = 1.25
        const w = Math.hypot(x, y, z) + z,
          d = Math.hypot(x, y, w)
        window.handRay = {
          position: { x: 0, y: 0, z: 0 },
          orientation: { x: y / d, y: -x / d, z: 0, w: w / d },
        }
      },
      [x, y],
    )
  }
  await point(0, 0.127)
  await key(0, true)
  await key(0, false)
  await page.waitForFunction(() => window.titles.includes('空山夜月'))
  await point(-0.341, -0.075)
  await key(0, true)
  await key(0, false)
  await page.waitForFunction(() => window.captions.some((s) => s.includes('空山夜月')))
  await key(4, true)
  await key(4, false)
  await point(0.341, -0.112)
  await key(0, true)
  await page.waitForFunction(() => !document.body.classList.contains('immersive'))
  await key(0, false)
  await page.click('#bar .vr')
  await page.waitForTimeout(300)
  await page.evaluate(() => window.session.end())
  await page.waitForFunction(() => !document.body.classList.contains('immersive'))
  assert.deepEqual(errors, [])
  console.log('Stereo render, controller, exit and re-entry passed')
}
