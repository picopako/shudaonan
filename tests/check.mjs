import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { at, chapter, chapters, length, start, verses } from '../poem.js'

assert.equal(at(length), verses.length - 1)
for (const i of chapters.keys()) {
  assert.equal(chapter(start(i)), i)
  assert.equal(verses[at(start(i))], chapters[i][1][0])
}
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 }, locale: 'zh-CN' })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  page.setDefaultTimeout(6000)
  await page.goto(url)
  await page.click('#start')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0)
  const progress = () => page.locator('#seek').evaluate((el) => +el.value)
  await page.keyboard.press('Space')
  const held = await progress()
  await page.waitForTimeout(250)
  assert.equal(await progress(), held)
  await page.keyboard.down('w')
  assert.equal(await page.locator('#flight, #mode, #thrust').count(), 0)
  await page.keyboard.up('w')
  await page.click('#bar .vr')
  await page.waitForSelector('#notice')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#line' })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  assert.equal(fonts.length, 1)
  assert(fonts[0].isCustomFont)
  assert.equal(await page.locator('#recital').evaluate((el) => el.paused), true)
  for (const [sec, part] of [
    [39.9, '地崩'],
    [43.2, '然后'],
    [49, '上有'],
    [55, '下有'],
    [89, '畏途'],
    [133, '飞湍'],
    [137, '砯崖'],
  ]) {
    await page.locator('#seek').evaluate((el, x) => {
      el.value = x
      el.dispatchEvent(new Event('input'))
    }, sec)
    await page.waitForFunction((s) => document.querySelector('#line').textContent.startsWith(s), part)
    const used = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    assert.deepEqual(
      used.fonts.map((f) => f.familyName),
      [fonts[0].familyName],
    )
    assert(Math.abs((await page.locator('#recital').evaluate((el) => el.currentTime)) - sec) < 0.1)
  }
  await page.locator('#seek').evaluate((el, x) => {
    el.value = x
    el.dispatchEvent(new Event('input'))
  }, held)
  assert.equal(await progress(), held)
  await page.keyboard.press('Space')
  await page.waitForFunction((x) => +document.querySelector('#seek').value > x, held)
  for (const [i, [name]] of chapters.entries()) {
    await page.click('#bar [data-open]')
    await page.getByRole('button', { name: new RegExp(name) }).click()
    await page.waitForFunction((s) => document.querySelector('#scene').textContent.includes(s), name)
    assert.equal(chapter(await progress()), i)
  }
  await page.locator('#seek').evaluate((el) => {
    el.value = el.max
    el.dispatchEvent(new Event('input'))
  })
  await page.waitForFunction(() => document.querySelector('#scene').textContent.includes('卷终'))
  await page.click('#toggle')
  await page.waitForFunction(() => +document.querySelector('#seek').value < 3)
  await page.click('#home')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('#start')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0)
  await page.click('#home')
  await page.click('[data-open=helpbox]')
  await page.click('#helpbox .close')
  await page.click('#sound')
  assert(await page.locator('#recital').evaluate((el) => el.muted))
  assert.deepEqual(errors, [])
  console.log('Desktop and mobile controls passed')
} finally {
  await browser.close()
  server.httpServer.close()
}
