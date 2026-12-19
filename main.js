import * as T from 'three'
import { installXR } from './xr/pico.mjs'
import { surroundings } from './sound.js'
import { landscape } from './mountains.js'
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
let suspended = false
function sync() {
  const run = active && playing && !modal && !xr?.menu && !suspended
  ambience.enable(run && !muted)
  if (!run) {
    recital.pause()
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
subtitle.visible = false
function notify(text) {
  $('notice').hidden = false
  $('notice').textContent = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 2500)
}
function resize() {
  if (!renderer || xr?.active || renderer.xr.isPresenting) return
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65))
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
function visit(value, run = true) {
  t = T.MathUtils.clamp(value, 0, length)
  recital.currentTime = t
  yaw = pitch = 0
  play(run && t < length)
}
function toggle() {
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
seek.oninput = () => visit(+seek.value, playing)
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
  const label = end ? '卷终 · 蜀道难' : numerals[index] + ' · ' + chapters[index][0]
  if (prev !== line + label) {
    if (end) icon('toggle', 'play', '再游一次')
    prev = line + label
    $('scene').textContent = label
    $('line').textContent = line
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
    for (let i = 0; i < 3; i++) ctx.fillText(line, 768, 157, 1460)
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
  if (playing && !recital.paused) t = Math.min(length, recital.currentTime)
  update(t, camera, yaw, pitch, xr.active)
  if (!xr.active) ambience.look(camera.quaternion)
  if (playing && !recital.paused) ambience.play(t)
  showVerse()
  subtitle.visible = xr.active && !xr.menu
  if (xr.active) xr.draw()
  else renderer.render(scene, camera)
}

async function setup() {
  renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: false })
  resize()
  await document.fonts.load('40px Brush', '嚱')
  update = await landscape(scene)
  xr = installXR(T, renderer, scene, camera, {
    title: '蜀道难 · 李白',
    colors: ['#212d29', '#e9b06b', '#fff2d9'],
    hint: '翻掌唤出菜单 · 右捏播放或暂停 · 左捏切换下一章',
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
      if (v.advance) skip()
      if (v.toggle) toggle()
    },
  })
  $('start').disabled = false
  $('start').lastChild.textContent = opening ? '从 ' + fmt(opening) + ' 开始' : '开始漫游'
  renderer.setAnimationLoop(loop)
}
$('start').disabled = true
$('start').lastChild.textContent = '山水入卷…'
setup().catch((err) => {
  console.error(err)
  notify('加载山水失败，请刷新重试')
})
