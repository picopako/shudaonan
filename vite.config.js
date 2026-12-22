import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
let hash = process.env.BUILD_HASH || 'dev'
if (hash === 'dev') {
  try {
    hash = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {}
}

export default {
  define: {
    __APP_VERSION__: JSON.stringify(`v${pkg.version} · ${hash}`),
  },
}
