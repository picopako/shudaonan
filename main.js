import { batch } from './loading.js'
import * as T from 'three'
import { installXR } from './xr/pico.mjs'
import { surroundings } from './sound.js'
import { landscape } from './mountains.js'
import { chooseQuality, governor } from './quality.js'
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
  drag,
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
  camera.fov = camera.aspect < 1 ? 78 : 65
  camera.updateProjectionMatrix()
}
function resetInput() {
  drag = null
}
function play(on) {
  playing = on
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
  if (resetView) yaw = pitch = 0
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
  $('tour').hidden = false

  visit(value)
}
function returnHome() {
  active = false

  play(false)

  $('cover').hidden = false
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
  $('list').append(b)
}
for (const b of document.querySelectorAll('[data-open]')) {
  b.onclick = () => {
    modal = $(b.dataset.open)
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
addEventListener('keydown', (e) => {
  if (!active || modal || xr?.active) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) toggle()
  }
  if (e.code === 'Escape') returnHome()
  if (e.key === 'ArrowRight' && e.target !== seek) skip()
  if (e.key === 'ArrowLeft' && e.target !== seek) visit(start(Math.max(chapter(t) - 1, 0)))
})
$('view').onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId)
  drag = [e.clientX, e.clientY, e.pointerId]
}
$('view').onpointermove = (e) => {
  if (e.pointerId !== drag?.[2]) return
  yaw += (e.clientX - drag[0]) * 0.004
  pitch = T.MathUtils.clamp(pitch + (e.clientY - drag[1]) * 0.004, -1.4, 1.4)
  drag = [e.clientX, e.clientY, e.pointerId]
}
$('view').onlostpointercapture = () => (drag = null)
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
  if (playing && !recital.paused) ambience.play(t)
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
