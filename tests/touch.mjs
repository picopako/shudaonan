import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
async function open(options) {
  const context = await browser.newContext({ locale: 'zh-CN', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto(url)
  await page.waitForSelector('#start:enabled')
  return page
}
const progress = (page) => page.locator('#seek').evaluate((el) => +el.value)
const seek = (page, t) =>
  page.locator('#seek').evaluate((el, t) => {
    el.value = t
    el.dispatchEvent(new Event('input'))
  }, t)
const look = async (page) =>
  (await page.screenshot({ style: '#tour,aside,#notice{visibility:hidden!important}' })).toString('base64')

async function desktop() {
  const page = await open({ viewport: { width: 1200, height: 750 } })
  assert(await page.locator('#resume').isHidden())
  await page.click('#start')
  await seek(page, 3)
  await page.waitForFunction(() => +document.querySelector('#seek').value > 5.6)
  // Controls fade during playback and return with the pointer.
  await page.waitForFunction(() => document.body.classList.contains('idle'))
  await page.mouse.move(600, 300)
  assert(!(await page.evaluate(() => document.body.classList.contains('idle'))))
  await page.keyboard.press('Space')

  const home = await look(page)
  await page.mouse.wheel(0, -400)
  await page.waitForTimeout(150)
  const zoomed = await look(page)
  assert.notEqual(zoomed, home)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(600 + i * 25, 300)
  await page.mouse.up()
  const released = await look(page)
  await page.waitForTimeout(300)
  assert.notEqual(await look(page), released, 'a quick drag glides on')
  await page.waitForTimeout(1800)
  const rest = await look(page)
  await page.waitForTimeout(200)
  assert.equal(await look(page), rest, 'and comes to rest')
  await page.mouse.dblclick(600, 300)
  await page.waitForTimeout(1400)
  assert.equal(await look(page), home, 'double click returns to the composed view')

  const held = await progress(page)
  await page.keyboard.press('Shift+ArrowRight')
  await page.waitForFunction((x) => Math.abs(+document.querySelector('#seek').value - x) < 0.1, held + 5)
  await page.keyboard.press('m')
  assert(await page.locator('#recital').evaluate((el) => el.muted))
  const download = page.waitForEvent('download')
  await page.keyboard.press('p')
  assert.match((await download).suggestedFilename(), /^蜀道难-秦蜀茫茫-0′1\d\.png$/)
  await page.hover('#seek')
  assert.match(await page.locator('#peek').innerText(), /^1:4\d\s+空山夜月$/)
  assert.equal(await page.locator('#ticks i').count(), 5)

  await seek(page, 70.5)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 71)
  await page.keyboard.press('c')
  assert(await page.locator('#chapters').isVisible())
  assert.match(await page.locator('#list [aria-current]').innerText(), /青泥盘盘/)
  assert.equal(await page.locator('#list .seen').count(), 2)
  await page.keyboard.press('Escape')
  await page.click('aside [data-open=helpbox]')
  assert.equal(await page.inputValue('#quality'), 'auto')
  await page.selectOption('#quality', 'smooth')
  await page.waitForURL(/t=7\d/)
  await page.waitForSelector('#start:enabled')
  assert.match(await page.locator('#start').innerText(), /1:1\d/)
  await page.goto(url)
  await page.waitForSelector('#start:enabled')
  assert.match(await page.locator('#resume').innerText(), /续游 1:1\d/)
  await page.click('#resume')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 70)
  await page.context().close()
}
async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await page.click('#start')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0)
  await page.click('#toggle')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  await page.waitForTimeout(300)
  const before = await look(page)
  await touch('touchStart', [150, 400], [240, 400])
  for (let i = 1; i <= 6; i++) await touch('touchMove', [150 - i * 12, 400], [240 + i * 12, 400])
  await touch('touchEnd')
  await page.waitForTimeout(200)
  const after = await look(page)
  assert.notEqual(after, before)
  await page.waitForTimeout(300)
  assert.equal(await look(page), after, 'a pinch leaves no spin behind')
  await page.context().close()
}
// Nothing may leave the screen or overlap at common sizes.
async function layout(width, height) {
  const page = await open({ viewport: { width, height } })
  await page.evaluate(() =>
    localStorage.setItem('shudaonan.journal', JSON.stringify({ t: 124, seen: [0, 1] })),
  )
  await page.reload()
  await page.waitForSelector('#start:enabled')
  const check = (list) =>
    page.evaluate((list) => {
      const boxes = list.flatMap((q) =>
        [...document.querySelectorAll(q)]
          .filter((el) => el.checkVisibility())
          .map((el) => [q, el.getBoundingClientRect()]),
      )
      const bad = []
      for (const [i, [q, a]] of boxes.entries()) {
        if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5)
          bad.push(q + ' off screen')
        for (const [r, b] of boxes.slice(i + 1))
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
            bad.push(q + ' overlaps ' + r)
      }
      return bad
    }, list)
  assert.deepEqual(await check(['#start', '#cover nav button', 'aside button', '.brand']), [], `cover ${width}`)
  await page.click('#start')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0)
  assert.deepEqual(await check(['#home', 'aside button', '#bar button', '#track', '#bar time']), [], `tour ${width}`)
  await page.context().close()
}
try {
  const jobs = [desktop(), phone(), layout(390, 844), layout(1440, 810), layout(844, 390), layout(820, 1180)]
  const failed = (await Promise.allSettled(jobs)).filter((r) => r.status === 'rejected')
  for (const { reason } of failed) console.error(reason)
  assert.equal(failed.length, 0)
  assert.deepEqual(errors, [])
  console.log('Look, zoom, resume, photo, shortcuts and layouts passed')
} finally {
  await browser.close()
  server.httpServer.close()
}
