import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { readFileSync } from 'node:fs'

// Reproduce a static host that ignores Range. Leave the native audio stream
// open so Chrome cannot seek, then release the full download separately.
let ignoreRange = false,
  finishDownload
const server = await preview({
  preview: { host: '127.0.0.1', port: 0 },
  plugins: [
    {
      name: 'partial-audio',
      configurePreviewServer(server) {
        server.middlewares.use('/recital.mp3', (req, res, next) => {
          if (!ignoreRange) return next()
          const bytes = readFileSync('dist/recital.mp3')
          res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': bytes.length })
          res.write(bytes.subarray(0, 256000))
          if (!req.headers.range) finishDownload = () => res.end(bytes.subarray(256000))
        })
      },
    },
  ],
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const url = server.resolvedUrls.local[0]
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const requested = []
  page.on('request', (r) => requested.push(r.url().split('/').pop()))
  let unblock
  const delayed = new Promise((resolve) => {
    unblock = resolve
  })
  await page.route('**/art/firstLight.webp', async (r) => {
    await delayed
    await r.continue()
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelector('#meter').value > 30)
  assert(await page.locator('#start').isDisabled())
  assert(await page.locator('#meter').isVisible())
  assert.deepEqual(requested.filter((x) => x.endsWith('.depth')).sort(), ['dawn.depth', 'firstLight.depth'])
  assert(!requested.includes('recital.mp3'))
  if (process.env.XR_SHOTS) await page.screenshot({ path: '/tmp/shu-loading.jpg' })
  unblock()
  await page.waitForSelector('#start:enabled')
  // Selecting a chapter directly from the cover must not start prefetching
  // scene two and abort the selected chapter's download.
  await page.click('#cover [data-open]')
  await page.locator('#list button').nth(3).click()
  await page.waitForFunction(
    () =>
      document.querySelector('#line').textContent.startsWith('但见') &&
      !document.querySelector('#scene').textContent.includes('%'),
  )
  await page.click('#home')
  await page.click('#start')
  await page.waitForFunction(() => document.querySelector('#recital').currentTime > 0)
  const seek = (seconds) =>
    page.locator('#seek').evaluate((el, t) => {
      el.value = t
      el.dispatchEvent(new Event('input'))
    }, seconds)
  const loaded = (prefix) =>
    page.waitForFunction(
      (s) =>
        document.querySelector('#line').textContent.startsWith(s) &&
        !document.querySelector('#scene').textContent.includes('%'),
      prefix,
    )
  let release
  const held = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/art/tiger.webp', async (r) => {
    await held
    await r.continue().catch(() => {})
  })
  await seek(170)
  await page.waitForFunction(() => document.querySelector('#scene').textContent.includes('%'))
  assert(await page.locator('#recital').evaluate((el) => el.paused))
  await seek(2)
  await loaded('噫')
  release()
  await page.waitForFunction(() => document.querySelector('#recital').currentTime > 2.15)
  assert((await page.locator('#line').innerText()).startsWith('噫'))
  let count = 0
  await page.route('**/art/rapids.depth', (r) => {
    count++
    return r.fulfill({ status: 200, body: '<html>bad depth</html>' })
  })
  await seek(133)
  await page.waitForFunction(() => document.querySelector('#scene').textContent.includes('加载失败'))
  assert.equal(count, 2)
  await page.unroute('**/art/rapids.depth')
  await page.click('#toggle')
  await loaded('飞湍')
  await page.waitForFunction(() => document.querySelector('#recital').currentTime > 133.1)
  await page.route('**/art/dawn.depth', (r) => r.abort())
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#retry')
  assert.match(await page.locator('#phase').innerText(), /地形数据加载失败/)
  if (process.env.XR_SHOTS) await page.screenshot({ path: '/tmp/shu-retry.jpg' })
  await page.unroute('**/art/dawn.depth')
  await page.click('#retry')
  await page.waitForSelector('#start:enabled')
  requested.length = 0
  await page.goto(url + '?t=50', { waitUntil: 'domcontentloaded' })
  await page.click('#start')
  await loaded('上有')
  assert(requested.includes('crown.webp'))
  assert(!requested.includes('dawn.webp'))
  ignoreRange = true
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.click('#start')
  await page.waitForFunction(() => document.querySelector('#recital').currentTime > 0.1)
  assert.equal(await page.locator('#recital').evaluate((a) => a.seekable.end(0)), 0)
  await seek(44.5)
  await page.waitForFunction(() => document.querySelector('#scene').textContent.includes('朗诵缓冲中 5%'))
  await seek(50)
  finishDownload()
  await loaded('上有')
  await page.waitForFunction(() => document.querySelector('#recital').currentTime > 50.1)
  await seek(1)
  await page.waitForFunction(() => {
    const a = document.querySelector('#recital')
    return !a.paused && a.currentTime > 1.1 && a.currentTime < 3
  })
  await page.route('**/assets/*.js', (r) => r.abort())
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#retry')
  assert.match(await page.locator('#phase').innerText(), /程序下载失败/)
  assert.deepEqual(errors, [])
  console.log(
    'Progress, first-scene loading, seek interruption, failure, retry, deep link and streaming audio seek passed',
  )
} finally {
  await browser.close()
  server.httpServer.close()
}
