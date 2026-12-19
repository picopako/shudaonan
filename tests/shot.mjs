import { chromium } from 'playwright-core'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 780 }, locale: 'zh-CN' })
  page.on('console', (m) => console.log(m.text()))
  page.on('pageerror', (e) => console.log('Error', e))
  await page.goto(process.env.URL || 'http://localhost:5297/')
  const shot = async (name) => {
    await page.waitForTimeout(410)
    await page.screenshot({ path: '/tmp/shu' + name + '.jpg', quality: 92 })
  }
  await shot('open')
  await page.click('#start')
  await page.waitForTimeout(700)
  await page.keyboard.press('Space')
  for (const d of [
    0, 5, 14, 18, 26, 34, 38.5, 39.5, 40.2, 40.7, 41, 42, 43, 44, 46, 49, 51, 54, 55, 59, 63, 68, 77, 89, 96,
    105, 128, 136, 147, 154, 158, 166, 176, 185, 199,
  ]) {
    await page.locator('#seek').evaluate((e, x) => {
      e.value = x
      e.dispatchEvent(new Event('input'))
    }, d)
    await shot(d)
  }
  await page.click('#home')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
} finally {
  await browser.close()
}
