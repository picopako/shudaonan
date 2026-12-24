// Rendering tiers, one per headset generation:
//   smooth    PICO 4 / 4 Pro / Neo 3 and other Adreno 6xx devices
//   balanced  PICO 4 Ultra and other Adreno 7xx devices, phones
//   high      PICO Space Pro and desktop GPUs
// `smooth` keeps the headset resolution used before tiers existed.
export const tiers = {
  smooth: { label: '流畅', scale: 0.72, pixels: 1.25, fine: false, anisotropy: 2 },
  balanced: { label: '均衡', scale: 0.85, pixels: 1.65, fine: false, anisotropy: 4 },
  high: { label: '精细', scale: 1, pixels: 1.65, fine: true, anisotropy: 8 },
}
export const modes = ['auto', ...Object.keys(tiers)]
const key = 'shudaonan.quality'

function fromGpu(gpu, headset) {
  const adreno = +(/Adreno\D*(\d{3})/i.exec(gpu || '')?.[1] || 0)
  if (headset) return adreno >= 800 ? 'high' : adreno >= 700 ? 'balanced' : 'smooth'
  return 'balanced'
}
// Known model names come first, then the GPU. An unrecognised headset gets
// the cheapest tier.
export function detectTier({ userAgent = '', mobile = false, gpu = '' }) {
  if (/PICO\s*Space\s*Pro/i.test(userAgent)) return 'high'
  if (/PICO\s*4\s*Ultra|Quest\s*3/i.test(userAgent)) return 'balanced'
  if (/PICO\s*(4|Neo|G3)|Quest\s*(2|Pro)/i.test(userAgent)) return 'smooth'
  const headset = /PICO|Quest|OculusBrowser|\bVR\b|\bXR\b/i.test(userAgent)
  return headset || mobile ? fromGpu(gpu, headset) : 'high'
}
export function saveMode(mode) {
  try {
    localStorage.setItem(key, mode)
  } catch {}
}
export function chooseQuality(gl) {
  let saved
  try {
    saved = localStorage.getItem(key)
  } catch {}
  const asked = new URLSearchParams(location.search).get('quality')
  const mode = [asked, saved].find((x) => modes.includes(x)) || 'auto'
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const auto = detectTier({
    userAgent: navigator.userAgent,
    mobile: matchMedia('(pointer: coarse)').matches,
    gpu: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
  })
  const tier = mode === 'auto' ? auto : mode
  return { ...tiers[tier], mode, auto, tier }
}

// Take the next step only after two consecutive windows of sustained late
// frames. It never steps back up, so quality cannot oscillate mid-recital.
export function governor(steps) {
  let period = 1000 / 60,
    count = 0,
    late = 0,
    strikes = 0,
    level = 0,
    settle = 90
  return {
    get level() {
      return level
    },
    start(hz) {
      period = 1000 / (hz || 60)
      count = late = strikes = 0
      settle = 90
    },
    // `busy` marks loading, when a hitch says nothing about the steady load.
    sample(ms, busy = false) {
      if (level >= steps.length) return
      if (busy || ms > 250 || ms <= 0) {
        settle = 60
        count = late = strikes = 0
        return
      }
      if (settle > 0) {
        settle--
        return
      }
      count++
      if (ms > period * 1.6) late++
      if (count < 90) return
      strikes = late > count * 0.3 ? strikes + 1 : 0
      count = late = 0
      if (strikes < 2) return
      steps[level++]()
      strikes = 0
      settle = 90
    },
  }
}
