import { batch } from './loading.js'
import * as T from 'three'
import { installXR } from './xr/pico.mjs'
import { surroundings } from './sound.js'
import { landscape } from './mountains.js'
import { chooseQuality, governor, modes, saveMode, tiers } from './quality.js'
import { journal } from './journal.js'
import { length, chapters, spokenVerse, numerals, chapter, start } from './poem.js'

const $ = (id) => document.getElementById(id)
const icon = (button, id, title) => {
  $(button)
    .querySelector('use')
    .setAttribute('href', '#' + id)
  $(button).setAttribute('aria-label', title)
  $(button).title = title
}
const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(67, 1, 0.075, 1750)
let renderer,
  quality,
  watch,
  drawn = '',
  previousFrame = 0,
  xr,
  update,
  active = false,
  playing = false,
  t = 0
let yaw = 0,
  pitch = 0,
  zoom = 1,
  spinX = 0,
  spinY = 0,
  homing = false,
  idle,
  muted = false,
  modal,
  noticeTimer
const recital = $('recital')
const ambience = surroundings()
// Some static hosts return 200 even for byte ranges. Chrome then clamps
// every nonzero seek to 0 while streaming. Keep streaming for normal play,
// and switch once to a seekable local copy only when a jump needs it.
const audioURL = recital.src
let audioDownload = null,
  audioError = false,
  audioTarget = null,
  switchingAudio = false
function downloadSeekableAudio() {
  if (audioDownload) return
  audioTarget = null
  audioError = false
  switchingAudio = true
  const loader = batch()
  audioDownload = loader
  recital.pause()
  recital.removeAttribute('src')
  recital.load()
  loader.audio(audioURL).then((blob) => {
    if (audioDownload !== loader) return
    recital.onloadedmetadata = () => {
      recital.onloadedmetadata = null
      switchingAudio = false
      audioDownload = null
      audioError = false
      audioTarget = t
      recital.currentTime = t
      sync()
    }
    recital.src = URL.createObjectURL(blob)
    recital.load()
  }, audioFailed)
}
function positionAudio() {
  if (audioDownload) return
  const ranges = recital.seekable
  const canSeek =
    !t ||
    recital.src.startsWith('blob:') ||
    (recital.readyState >= 1 && ranges.length && ranges.start(0) <= t && t <= ranges.end(0))
  if (canSeek) {
    audioTarget = t
    recital.currentTime = t
    return
  }
  downloadSeekableAudio()
}
recital.onseeked = () => {
  if (switchingAudio || audioDownload) return
  if (audioTarget !== null && audioTarget > 0.5 && Math.abs(recital.currentTime - audioTarget) > 1.5) {
    if (!recital.src.startsWith('blob:')) {
      downloadSeekableAudio()
      return
    }
    recital.currentTime = audioTarget
    return
  }
  audioTarget = null
}
let suspended = false
let pending = null,
  lastFrame = 0,
  audioWaiting = false,
  audioTimeout
function waitForScene() {
  if (update.ready(t)) {
    pending = null
    return
  }
  const index = update.index(t)
  if (pending?.index === index) return
  const task = update.load(index)
  const current = { index, progress: task.progress }
  pending = current
  sync()
  task.promise.then(
    () => {
      if (current !== pending) return
      pending = null
      sync()
    },
    (err) => {
      if (current !== pending) return
      current.error = err.message
      play(false)
    },
  )
}
function clearAudioWait() {
  clearTimeout(audioTimeout)
  audioWaiting = false
}
function audioFailed() {
  clearAudioWait()
  switchingAudio = false
  audioDownload = null
  audioError = true
  play(false)
}
recital.onplaying = clearAudioWait
recital.onwaiting = () => {
  if (!playing || pending || recital.paused || switchingAudio || audioDownload) return
  clearAudioWait()
  audioWaiting = true
  audioTimeout = setTimeout(audioFailed, 30000)
}
recital.onerror = () => {
  if (switchingAudio || !recital.getAttribute('src')) return
  if (audioDownload || (active && playing)) audioFailed()
}
function sync() {
  const run = active && playing && !pending && !audioDownload && !audioError && !modal && !xr?.menu && !suspended
  ambience.enable(run && !muted)
  if (!run) {
    clearAudioWait()
    recital.pause()
    return
  }
  if (recital.error) {
    audioFailed()
    return
  }
  if (recital.paused)
    recital.play().catch((error) => {
      if (error.name === 'AbortError') return
      play(false)
      notify('朗诵未能播放，请点播放重试')
    })
}
recital.onended = () => {
  if (switchingAudio || audioDownload) return
  if (recital.currentTime < length - 2 && !recital.src.startsWith('blob:')) {
    downloadSeekableAudio()
    return
  }
  t = length
  journal.finish()
  play(false)
}

const seek = $('seek')
seek.max = length
$('duration').textContent = fmt(length)
const caption = document.createElement('canvas')
caption.width = 1536
caption.height = 216
const ctx = caption.getContext('2d')
const map = new T.CanvasTexture(caption)
map.colorSpace = T.SRGBColorSpace
const subtitle = new T.Mesh(
  new T.PlaneGeometry(1.95, 0.274),
  new T.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }),
)
subtitle.renderOrder = 9900
subtitle.frustumCulled = false
subtitle.visible = false
if ($('version')) $('version').textContent = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'
function notify(text) {
  $('notice').hidden = false
  $('notice').textContent = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 2500)
}
function resize() {
  if (!renderer || xr?.active || renderer.xr.isPresenting) return
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixels))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.fov = (camera.aspect < 1 ? 78 : 65) * zoom
  camera.updateProjectionMatrix()
}
const fingers = new Map()
const still = matchMedia('(prefers-reduced-motion: reduce)')
function resetInput() {
  fingers.clear()
  spinX = spinY = 0
}
function recentre() {
  resetInput()
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
  homing = true
}
function magnify(k) {
  homing = false
  zoom = T.MathUtils.clamp(zoom * k, 0.45, 1.12)
  resize()
}
// Carry a released drag on for a moment, and ease back to the composed view.
function glide(dt) {
  if (homing) {
    const k = still.matches ? 0 : Math.exp(-dt * 7)
    yaw *= k
    pitch *= k
    zoom = 1 + (zoom - 1) * k
    if (Math.abs(yaw) + Math.abs(pitch) + Math.abs(zoom - 1) < 0.002) {
      yaw = pitch = 0
      zoom = 1
      homing = false
    }
    resize()
  } else if (!fingers.size && (spinX || spinY)) {
    yaw += spinX * dt
    pitch = T.MathUtils.clamp(pitch + spinY * dt, -1.4, 1.4)
    const k = Math.exp(-dt * 4.5)
    spinX *= k
    spinY *= k
    if (Math.hypot(spinX, spinY) < 0.01) spinX = spinY = 0
  }
}
// Leave only the landscape and the verse while the recital runs untouched.
function wake() {
  document.body.classList.remove('idle')
  clearTimeout(idle)
  if (active && playing && !modal) idle = setTimeout(() => document.body.classList.add('idle'), 3400)
}
function play(on) {
  playing = on
  wake()
  icon('toggle', on ? 'pause' : 'play', on ? '暂停' : '播放')
  sync()
}
function visit(value, run = true, resetView = true) {
  t = T.MathUtils.clamp(value, 0, length)
  waitForScene()
  if (audioError || recital.error) {
    audioError = false
    recital.onloadedmetadata = null
    recital.src = audioURL
  }
  positionAudio()
  if (resetView) {
    resetInput()
    yaw = pitch = 0
    zoom = 1
    homing = false
    resize()
  }
  play(run && t < length)
}
function toggle() {
  if (pending?.error || audioError) {
    pending = null
    visit(t)
    return
  }
  if (t >= length) visit(0)
  else play(!playing)
}
function begin(value = 0) {
  if (!renderer) return notify('需要 WebGL 2 才能进入山水，请开启浏览器硬件加速')
  if (!xr) return notify('山水正在入卷，请稍候')
  if (!active && !xr.active && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('view').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 780, easing: 'ease-out' })
  }
  ambience.open()
  active = true
  if (!update.ready(lastFrame)) lastFrame = value
  $('cover').hidden = true
  $('photo').hidden = false
  $('tour').hidden = false

  visit(value)
}
function returnHome() {
  active = false

  play(false)

  $('cover').hidden = false
  $('photo').hidden = true
  offerResume()
  $('tour').hidden = true
}
function skip() {
  visit(start((chapter(t) + 1) % 6))
}
const offset = Number(new URLSearchParams(location.search).get('t'))
const opening = offset > 0 && offset < length ? offset : 0
$('start').onclick = () => begin(opening)
for (const b of document.querySelectorAll('.vr'))
  b.onclick = () => {
    if (!xr) notify('山水正在入卷，请稍候')
    else if (xr.available) {
      ambience.open()
      xr.enter()
    } else notify('全空间需要支持 WebXR 的头显浏览器，请使用 HTTPS 或头显本机 localhost 打开')
  }
$('home').onclick = returnHome
$('skip').onclick = skip
$('toggle').onclick = toggle
seek.oninput = () => visit(+seek.value, playing, false)
for (const i of chapters.keys()) {
  if (!i) continue
  const tick = document.createElement('i')
  tick.style.left = (start(i) / length) * 100 + '%'
  $('ticks').append(tick)
}
// The thumb is 12px wide, so its centre travels 6px short of either end.
seek.onpointermove = (e) => {
  const r = seek.getBoundingClientRect()
  const at = T.MathUtils.clamp((e.clientX - r.left - 6) / (r.width - 12), 0, 1)
  $('peek').textContent = fmt(at * length) + '　' + chapters[chapter(at * length)][0]
  $('peek').hidden = false
  const half = $('peek').offsetWidth / 2
  $('peek').style.left = T.MathUtils.clamp(6 + at * (r.width - 12), half, r.width - half) + 'px'
}
seek.onpointerleave = seek.onpointercancel = () => ($('peek').hidden = true)
seek.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'mouse') $('peek').hidden = true
})
function offerResume() {
  const show = !opening && journal.t > 8 && journal.t < length - 8
  for (const el of document.querySelectorAll('.resume')) el.hidden = !show
  if (show) $('resume').textContent = '续游 ' + fmt(journal.t)
}
$('resume').onclick = () => begin(journal.t)
function photo() {
  if (!active || xr?.active || !update.ready(lastFrame)) return
  // The drawing buffer is only readable in the task that drew it.
  update.draw(lastFrame, camera, yaw, pitch, false)
  renderer.render(scene, camera)
  const name = '蜀道难-' + chapters[chapter(lastFrame)][0] + '-' + fmt(lastFrame).replace(':', '′') + '.png'
  $('view').toBlob((blob) => {
    if (!blob) return notify('画面未能保存')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    notify('画面已保存')
  })
}
$('photo').onclick = photo
$('sound').onclick = () => {
  muted = !muted
  recital.muted = muted
  sync()

  icon('sound', muted ? 'mute' : 'music', muted ? '开启声音' : '关闭声音')
}
$('expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notify('当前浏览器不支持全屏')
  }
}
for (const b of document.querySelectorAll('button[aria-label]')) b.title = b.ariaLabel

for (const [i, [name, lines]] of chapters.entries()) {
  const b = document.createElement('button')
  b.innerHTML =
    '<b>' +
    numerals[i] +
    '</b><span>' +
    name +
    '<small>' +
    lines[0] +
    '</small></span><time>' +
    fmt(start(i)) +
    '</time>'
  b.onclick = () => {
    $('chapters').close()
    begin(start(i))
  }
  b.dataset.chapter = i
  $('list').append(b)
}
for (const b of document.querySelectorAll('[data-open]')) {
  b.onclick = () => {
    modal = $(b.dataset.open)
    wake()
    for (const el of $('list').children) {
      const i = +el.dataset.chapter
      el.classList.toggle('seen', journal.seen(i))
      if (active && i === chapter(t)) el.setAttribute('aria-current', 'true')
      else el.removeAttribute('aria-current')
    }
    resetInput()
    sync()
    modal.showModal()
  }
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.onclose = () => {
    modal = null
    sync()
    wake()
  }
  dialog.onclick = (e) => {
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
}
addEventListener('resize', resize)
addEventListener('blur', resetInput)
document.onvisibilitychange = () => {
  resetInput()
  if (document.hidden && !xr?.active) {
    play(false)
  }
}
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focusin'])
  addEventListener(type, wake, { passive: true })
addEventListener('keydown', (e) => {
  if (!active || modal || xr?.active || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) toggle()
  }
  if (e.code === 'Escape') returnHome()
  const letter = !e.repeat && { c: '#bar [data-open]', m: '#sound', f: '#expand' }[e.key.toLowerCase()]
  if (letter) document.querySelector(letter).click()
  if (e.code === 'KeyP' && !e.repeat) photo()
  if (e.code === 'KeyR') recentre()
  if (e.target === seek || !e.key.startsWith('Arrow')) return
  if (e.shiftKey) {
    const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key]
    if (step) visit(t + step, playing, false)
  } else if (e.key === 'ArrowRight') skip()
  else if (e.key === 'ArrowLeft') visit(start(Math.max(chapter(t) - 1, 0)))
})
$('view').onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId)
  homing = false
  spinX = spinY = 0
  fingers.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp])
}
$('view').onpointermove = (e) => {
  const last = fingers.get(e.pointerId)
  if (!last) return
  const dx = e.clientX - last[0],
    dy = e.clientY - last[1]
  if (fingers.size > 1) {
    const [, other] = [...fingers].find(([id]) => id !== e.pointerId)
    const before = Math.hypot(last[0] - other[0], last[1] - other[1])
    const after = Math.hypot(e.clientX - other[0], e.clientY - other[1])
    if (before > 8 && after > 8) magnify(before / after)
  } else {
    // Turn by the same amount of picture at any zoom.
    const k = 0.004 * zoom
    yaw += dx * k
    pitch = T.MathUtils.clamp(pitch + dy * k, -1.4, 1.4)
    const dt = Math.max(8, e.timeStamp - last[2]) / 1000
    if (!still.matches) {
      spinX += ((dx * k) / dt - spinX) * 0.35
      spinY += ((dy * k) / dt - spinY) * 0.35
    }
  }
  fingers.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp])
}
$('view').onlostpointercapture = (e) => {
  const last = fingers.get(e.pointerId)
  // A pause before release, or a pinch, means the view should stay put.
  if (fingers.size > 1 || (last && e.timeStamp - last[2] > 90)) spinX = spinY = 0
  fingers.delete(e.pointerId)
}
$('view').ondblclick = recentre
$('view').addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    if (active) magnify(Math.exp(T.MathUtils.clamp(e.deltaY * (e.deltaMode ? 18 : 1), -120, 120) * 0.0012))
  },
  { passive: false },
)
let prev
function showVerse() {
  const index = chapter(t),
    line = spokenVerse(t)
  const end = t >= length
  let label = end ? '卷终 · 蜀道难' : numerals[index] + ' · ' + chapters[index][0]
  let message = line
  if (pending) {
    const { fraction, retry } = pending.progress()
    label =
      chapters[index][0] +
      ' · ' +
      (pending.error ? '加载失败' : (retry ? '重试中 ' : '加载中 ') + Math.floor(fraction * 100) + '%')
    if (pending.error) message = xr.active ? '请捏合或按扳机重试' : '请点播放重试'
  } else if (audioError) {
    label += ' · 朗诵加载失败'
    message = xr.active ? '请捏合或按扳机重试' : '请点播放重试'
  } else if (audioDownload) {
    const { fraction, retry } = audioDownload.progress()
    label += (retry ? ' · 朗诵重试中 ' : ' · 朗诵缓冲中 ') + Math.floor(fraction * 100) + '%'
  } else if (audioWaiting) label += ' · 朗诵缓冲中'
  if (prev !== message + label) {
    if (end) icon('toggle', 'play', '再游一次')
    prev = message + label
    $('scene').textContent = label
    $('line').textContent = message
    ctx.clearRect(0, 0, 1536, 216)
    const shade = ctx.createLinearGradient(0, 0, 1536, 0)
    shade.addColorStop(0, '#0d191c00')
    shade.addColorStop(0.18, '#0d191c99')
    shade.addColorStop(0.82, '#0d191c99')
    shade.addColorStop(1, '#0d191c00')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, 1536, 216)
    ctx.fillStyle = '#fff6df'
    ctx.textAlign = 'center'
    ctx.shadowColor = '#101516'
    ctx.shadowBlur = 10
    ctx.font = '40px Brush,serif'
    ctx.fillText(label, 768, 56)
    ctx.font = '72px Brush,serif'
    for (let i = 0; i < 3; i++) ctx.fillText(message, 768, 157, 1460)
    map.needsUpdate = true
  }
  if (xr.active) return
  seek.value = t
  seek.style.setProperty('--pos', (t / length) * 100 + '%')
  $('elapsed').textContent = fmt(t)
}
function loop(now, frame) {
  if (!active || (!xr.active && frame)) return
  const wasMenu = xr.menu
  if (xr.active && !xr.begin(now, frame)) {
    suspended = true
    sync()
    return
  }
  if (suspended || wasMenu !== xr.menu) {
    suspended = false
    sync()
  }
  if (playing && !recital.paused && !recital.seeking && !pending && !audioDownload && !audioError) {
    if (audioTarget !== null) {
      if (Math.abs(recital.currentTime - audioTarget) <= 1.5) {
        audioTarget = null
        t = Math.min(length, recital.currentTime)
      } else if (audioTarget > 0.5 && recital.currentTime < 0.5 && !recital.src.startsWith('blob:')) {
        downloadSeekableAudio()
      }
    } else if (t > 2 && recital.currentTime < 0.5 && !recital.src.startsWith('blob:')) {
      downloadSeekableAudio()
    } else {
      t = Math.min(length, recital.currentTime)
    }
  }
  if (!update.ready(t) && !pending) waitForScene()
  if (!pending) lastFrame = t
  if (!xr.active) {
    glide(Math.min(0.05, Math.max(0, now - previousFrame) / 1000))
    watch.sample(now - previousFrame, pending || !playing || document.hidden)
    previousFrame = now
    // Every motion follows the recital clock, so a paused view is a still.
    const view = [lastFrame, yaw, pitch, camera.fov, $('view').width, $('view').height, update.version()]
    const same = view.join() === drawn
    drawn = view.join()
    if (same) {
      showVerse()
      return
    }
  } else drawn = ''
  update.draw(lastFrame, camera, yaw, pitch, xr.active)
  if (!xr.active) ambience.look(camera.quaternion)
  if (playing && !recital.paused) {
    ambience.play(t)
    if (!pending) journal.mark(t, chapter(t), t - start(chapter(t)))
  }
  showVerse()
  subtitle.visible = xr.active && !xr.menu
  if (xr.active) xr.draw()
  else renderer.render(scene, camera)
}

async function setup() {
  renderer = new T.WebGLRenderer({
    canvas: $('view'),
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  quality = chooseQuality(renderer.getContext())
  const pixels = (limit) => () => {
    quality.pixels = Math.min(quality.pixels, limit)
    resize()
  }
  watch = governor([pixels(1.65), pixels(1.25), pixels(1)])
  resize()
  const loader = batch()
  let brushReady = false
  const refresh = () => {
    const { fraction, retry } = loader.progress()
    const value = Math.floor(4 + fraction * 90 + (brushReady ? 4 : 0))
    $('phase').textContent = retry
      ? '网络较慢，正在重试'
      : fraction < 1
        ? '载入 · ' + chapters[chapter(opening)][0]
        : brushReady
          ? '绘制山水'
          : '载入书法字体'
    $('percent').textContent = value + '%'
    $('meter').value = value
  }
  window.startLoading()
  refresh()
  const tick = setInterval(refresh, 100)
  let timeout
  try {
    const font = Promise.race([
      document.fonts.load('40px Brush', '嚱'),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error('字体加载超时')), 25000)
      }),
    ]).then(() => {
      brushReady = true
    })
    const [land] = await Promise.all([landscape(scene, opening, loader, renderer, quality), font])
    update = land
    lastFrame = opening
    $('meter').value = 100
    $('percent').textContent = '100%'
  } finally {
    clearInterval(tick)
    clearTimeout(timeout)
  }
  xr = installXR(T, renderer, scene, camera, {
    title: '蜀道难 · 李白',
    resolution: quality.scale,
    colors: ['#212d29', '#e9b06b', '#fff2d9'],
    hint: '翻掌唤出菜单 · 右捏播放或暂停 · 菜单内切换章节',
    controllerHint: '扳机播放或暂停 · A / X 开关菜单',
    icon: 'M-36 21 L-16 -6 L-8 4 L8 -27 L36 21 Z M-6 21 L8 -2 L23 21',
    actions: [
      ['播放 / 暂停', toggle],
      ['诗卷目录', null],
      ['声音开关', () => $('sound').click()],
    ],
    chapters: chapters.map(([name], i) => [name, () => visit(start(i))]),
    enter() {
      if (!active) begin(opening)
      document.body.classList.add('immersive')
      resetInput()
    },
    leave() {
      suspended = false
      document.body.classList.remove('immersive')
      play(false)
      requestAnimationFrame(resize)
      resetInput()
    },
    available() {
      const vr = document.querySelector('#cover .vr')
      $('start').before(vr)
      document.querySelector('#cover nav').append($('start'))
      vr.lastChild.textContent = '进入全空间'
    },
    headpose: ambience.look,
    error() {
      notify('全空间连接失败，请检查头显的沉浸权限再重试')
    },
    visibility(visible) {
      suspended = !visible
      sync()
    },
    release: resetInput,
    subtitle,
    input(v) {
      if (v.toggle) toggle()
    },
  })
  $('loading').hidden = true
  $('start').hidden = false
  document.querySelector('#cover nav').hidden = false
  $('start').disabled = false
  offerResume()
  for (const mode of modes) {
    const name = mode === 'auto' ? '自动（' + tiers[quality.auto].label + '）' : tiers[mode].label
    $('quality').add(new Option(name, mode))
  }
  $('quality').value = quality.mode
  // Antialiasing, textures and shaders are chosen once, so start afresh.
  $('quality').onchange = () => {
    saveMode($('quality').value)
    const url = new URL(location.href)
    url.searchParams.delete('quality')
    if (active) url.searchParams.set('t', t.toFixed(2))
    location.replace(url)
  }
  $('start').lastChild.textContent = opening ? '从 ' + fmt(opening) + ' 开始' : '开始漫游'
  renderer.setAnimationLoop(loop)
}
setup()
  .then(() => {
    recital.preload = 'auto'
    update.refine()
  })
  .catch((err) => {
    console.error(err)
    window.bootFailed(!renderer ? '无法启动 WebGL 2，请检查硬件加速' : err.message || '山水加载失败')
  })
