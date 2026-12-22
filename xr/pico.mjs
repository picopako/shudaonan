// All poses and interaction targets below use metres in XR's local reference space.
import { controllerMode, isController } from './controller.mjs'
import { createPalmMenu } from './palm-menu.mjs'

export function timer() {
  let key = null,
    start = 0,
    fired = false
  return (next, now, confirm = false) => {
    if (key !== next || now < start) {
      key = next
      start = now
      fired = false
    }
    const progress = key == null ? 0 : Math.min(1, (now - start) / 1000)
    const fire = key != null && !fired && (confirm || progress === 1)
    if (fire) fired = true
    return { progress, fire }
  }
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
export function pinch(frame, src, ref, held) {
  const point = (name) => {
    const joint = src.hand.get(name)
    return joint && frame.getJointPose(joint, ref)?.transform.position
  }
  const a = point('thumb-tip'),
    b = point('index-finger-tip')
  const i = point('index-finger-metacarpal'),
    p = point('pinky-finger-metacarpal')
  const w = point('wrist'),
    m = point('middle-finger-phalanx-proximal')
  const width = w && m ? distance(w, m) : i && p ? distance(i, p) : 0
  return !!(a && b && width > 0.025 && distance(a, b) / width < (held ? 0.46 : 0.28))
}

const tr = (s) => s.split('|')[0]
const tau = Math.PI * 2
const dead = (v) => (Math.abs(v) > 0.18 ? v : 0)

export function installXR(T, renderer, scene, base, opts) {
  const [dark, ink, light] = opts.colors
  const rig = new T.Group(),
    eye = new T.PerspectiveCamera(60, 1, 0.045, base.far)
  eye.layers.mask = base.layers.mask
  rig.add(eye)
  if (opts.subtitle) rig.add(opts.subtitle)
  rig.renderOrder = 10000
  const vector = () => new T.Vector3()
  const viewer = vector(),
    forward = vector(),
    point = vector(),
    origin = vector(),
    facing = vector()
  const rot = new T.Quaternion(),
    subQuat = new T.Quaternion(),
    targetQuat = new T.Quaternion(),
    subEuler = new T.Euler(0, 0, 0, 'YXZ'),
    up = new T.Vector3(0, 1, 0)
  const palm = createPalmMenu(),
    focus = timer(),
    away = timer()
  const keys = new Map(),
    controllers = controllerMode()
  let controllerSelect = null
  const state = {
    active: false,
    menu: false,
    x: 0,
    y: 0,
    drive: 0,
    steer: 0,
    thrust: 0,
    aim: 0,
    elevation: 0,
    action: false,
    pressed: false,
    grip: false,
    dt: 0,
    source: 'head',
    turn: 0,
    begin,
    draw,
  }
  let session,
    pending = false,
    last = 0,
    initPose = true,
    previous = false,
    blocked = false
  let click = false,
    menuKey = false,
    snap = false,
    current = -1,
    activatedAt = -Infinity
  let wasEnabled,
    wasClear,
    reference,
    transient = null,
    xrTarget
  const entry = document.createElement('button')
  entry.type = 'button'
  entry.className = 'pico-enter'
  const title = tr('进入全空间|Enter VR')
  entry.textContent = title
  entry.style.cssText = `position:fixed;right:16px;bottom:max(18px,env(safe-area-inset-bottom));z-index:2147483646;display:block;pointer-events:auto;border:1px solid ${ink};border-radius:30px;padding:14px 22px;font:600 17px system-ui;color:${light};background:${dark};box-shadow:0 3px 22px #0006;cursor:pointer;letter-spacing:.02em`
  entry.title = tr('掌心向上或看向右下角徽记一秒打开控制面|Palm up or look at the lower-right emblem for 1 s')
  entry.setAttribute('aria-label', title + ' · ' + entry.title)
  entry.onpointerdown = (e) => e.stopPropagation()
  entry.onclick = async (e) => {
    e.stopPropagation()
    if (pending || session) return
    pending = true
    entry.textContent = tr('连接中…|Connecting…')
    let requested
    try {
      requested = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['hand-tracking'],
        requiredFeatures: renderer.backend?.isWebGPUBackend ? ['webgpu'] : [],
      })
      session = requested
      wasEnabled = renderer.xr.enabled
      wasClear = renderer.autoClear
      session.addEventListener('end', finish, { once: true })
      session.addEventListener('visibilitychange', interrupt)
      session.addEventListener('selectstart', select)
      renderer.xr.enabled = true
      renderer.xr.setReferenceSpaceType('local')
      renderer.xr.setFramebufferScaleFactor(opts.resolution ?? 0.72)
      await renderer.xr.setSession(session)
      if (session !== requested) return
      reference = renderer.xr.getReferenceSpace()
      reference.addEventListener?.('reset', interrupt)
      initPose = true
      state.turn = 0
      last = 0
      scene.add(rig)
      state.active = true
      entry.style.display = 'none'
      opts.enter?.()
    } catch (error) {
      console.warn('PICO XR', error)
      opts.error?.()
      if (requested) await requested.end().catch(() => {})
      entry.style.display = 'block'
      entry.textContent = tr('重试全空间|Retry VR')
    } finally {
      pending = false
    }
  }
  state.enter = () => entry.onclick({ stopPropagation() {} })
  if (window.isSecureContext && navigator.xr) {
    navigator.xr
      .isSessionSupported('immersive-vr')
      .then((ok) => {
        if (ok) {
          state.available = true
          opts.available?.()
          if (!opts.chapters) document.body.append(entry)
        }
      })
      .catch(() => {})
  }
  function clearInput() {
    keys.clear()
    state.x = state.y = state.drive = state.steer = state.thrust = 0
    state.action = state.pressed = state.grip = false
    blocked = true
    state.primaryHeld = previous = menuKey = snap = click = false
    transient = null
    focus(null, 0)
    away(null, 0)
    palm.reset()
  }
  function interrupt(event) {
    if (event?.type === 'visibilitychange') opts.visibility?.(session.visibilityState === 'visible')
    controllers.reset()
    controllerSelect = null
    clearInput()
    initPose = true
    state.menu = false
    state.source = 'head'
    opts.release?.()
  }
  function finish() {
    session.removeEventListener('visibilitychange', interrupt)
    session.removeEventListener('selectstart', select)
    reference?.removeEventListener?.('reset', interrupt)
    reference = session = null
    state.active = false
    interrupt()
    rig.removeFromParent()
    renderer.xr.enabled = wasEnabled
    renderer.autoClear = wasClear
    entry.textContent = title
    entry.style.display = 'block'
    opts.leave?.()
  }
  function select(e) {
    const src = e.inputSource
    if (!state.active || !reference || session.visibilityState !== 'visible') return
    // Joint pinches and controller buttons are already edge detected below.
    if (isController(src)) {
      controllerSelect = src
      return
    }
    if (src.hand || state.source === 'controller') return
    transient = e.frame.getPose(src.targetRaySpace, reference)?.transform
    click = true
  }

  function mesh(geometry, color, order) {
    const m = new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        fog: false,
        side: T.DoubleSide,
      }),
    )
    m.frustumCulled = false
    m.renderOrder = 10000 + order
    rig.add(m)
    return m
  }
  function label(w, h, width, height, order) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const m = mesh(new T.PlaneGeometry(width, height), 0xffffff, order)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.generateMipmaps = false
    map.minFilter = T.LinearFilter
    m.material.map = map
    return { m, c: canvas.getContext('2d'), map }
  }
  function pin(parent, child, x, y, z) {
    parent.add(child)
    child.position.set(x, y, z)
  }
  const seal = new T.Group(),
    panel = new T.Group()
  rig.add(seal, panel)
  seal.renderOrder = panel.renderOrder = 10000
  const body = mesh(new T.CylinderGeometry(0.085, 0.097, 0.04, opts.sides ?? 8), dark, 1)
  body.rotation.x = Math.PI / 2
  pin(seal, body, 0, 0, 0)
  const rim = mesh(new T.TorusGeometry(0.083, 0.004, 6, 48), ink, 2)
  pin(seal, rim, 0, 0, 0.024)
  const badge = label(256, 256, 0.145, 0.145, 3)
  pin(seal, badge.m, 0, 0, 0.027)
  const pad = label(1152, 640, 1.08, 0.6, 1)
  pin(panel, pad.m, 0, 0, 0)
  const cursor = label(192, 192, 0.058, 0.058, 9)
  const ring = label(192, 192, 0.14, 0.14, 10)
  const center = label(192, 192, 0.068, 0.068, 8)
  seal.visible = panel.visible = cursor.m.visible = ring.m.visible = center.m.visible = false
  function emblem(target, size) {
    const c = target.c
    c.translate(size / 2, size / 2)
    c.scale(size / 100, size / 100)
    c.lineJoin = c.lineCap = 'round'
    c.lineWidth = 4
    c.strokeStyle = light
    c.shadowColor = ink
    c.shadowBlur = 14
    c.stroke(new Path2D(opts.icon))
    target.map.needsUpdate = true
  }
  emblem(badge, 256)
  emblem(center, 192)
  function progress(target, k) {
    const value = Math.round(k * 60)
    if (target.last === value) return
    target.last = value
    const c = target.c
    c.clearRect(0, 0, 192, 192)
    c.beginPath()
    c.arc(96, 96, 76, 0, tau)
    c.strokeStyle = dark
    c.lineWidth = 18
    c.stroke()
    c.strokeStyle = light
    c.lineWidth = 5
    c.stroke()
    c.beginPath()
    c.arc(96, 96, 76, -Math.PI / 2, tau * k - Math.PI / 2)
    c.strokeStyle = ink
    c.lineWidth = 14
    c.stroke()
    if (target === cursor) {
      c.beginPath()
      c.arc(96, 96, 14, 0, tau)
      c.fillStyle = light
      c.fill()
      c.strokeStyle = dark
      c.lineWidth = 5
      c.stroke()
    }
    target.map.needsUpdate = true
  }
  const actions = [
    ...opts.actions,
    [
      '回正|Recenter',
      () => {
        state.turn = 0
        initPose = true
        close()
      },
    ],
    ['收起|Close', close],
    ['退出全空间|Exit VR', () => session?.end()],
  ]
  const controls = actions.map(([text, run], i) => ({
    text: tr(text),
    run,
    x: 36 + (i % 3) * 364,
    y: i < 3 ? 116 : 372,
    w: 352,
    h: 136,
  }))
  let buttons = controls,
    waitForMove = false
  if (opts.chapters) {
    const change = (next) => {
      buttons = next
      waitForMove = true
      focus(null, 0)
    }
    const list = opts.chapters.map(([text, run], i) => ({
      text,
      run: () => {
        run()
        close()
      },
      x: 36 + (i % 3) * 364,
      y: i < 3 ? 105 : 342,
      w: 352,
      h: 117,
    }))
    list.push(
      { text: '返回', run: () => change(controls), x: 36, y: 493, w: 352, h: 103 },
      { ...controls[5], y: 493, h: 103 },
    )
    controls[1].run = () => change(list)
    for (const i of [0, 2]) {
      const run = controls[i].run
      controls[i].run = () => {
        run()
        close()
      }
    }
  }
  let paintKey = ''
  function paint(hit) {
    const key = hit + state.source + (buttons === controls)
    if (paintKey === key) return
    paintKey = key
    const c = pad.c
    c.clearRect(0, 0, 1152, 640)
    function box(x, y, w, h, r, bg, line) {
      c.beginPath()
      c.roundRect(x, y, w, h, r)
      c.fillStyle = bg
      c.fill()
      c.lineWidth = 4
      c.strokeStyle = line
      c.stroke()
    }
    function text(str, x, y, size, color, max) {
      c.fillStyle = color
      c.font = '600 ' + size + 'px system-ui,sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(str, x, y, max)
    }
    box(6, 6, 1140, 628, opts.sides === 4 ? 12 : 58, dark, ink)
    text(buttons === controls ? tr(opts.title) : '诗卷目录', 576, 61, 46, light, 1000)
    for (const [i, b] of buttons.entries()) {
      box(b.x, b.y, b.w, b.h, opts.sides === 4 ? 8 : 36, i === hit ? ink : dark, i === hit ? light : ink)
      text(b.text, b.x + b.w / 2, b.y + b.h / 2, 41, i === hit ? dark : light, 320)
    }
    const mode = {
      head: '头瞄|Head',
      gaze: '注视|Gaze',
      controller: '手柄|Controller',
      select: '点选|Select',
    }[state.source]
    text(
      tr(mode) +
        '  ·  ' +
        tr(state.source === 'controller' ? '扳机确认|Trigger to select' : '停留 1 秒|Hold 1 s'),
      277,
      buttons === controls ? 312 : 280,
      33,
      ink,
      470,
    )
    text(tr('移出 1 秒收起|Aim away 1 s to hide'), 864, buttons === controls ? 312 : 280, 31, ink, 466)
    if (buttons === controls)
      text(tr((state.source === 'controller' && opts.controllerHint) || opts.hint), 576, 568, 31, light, 1050)
    pad.map.needsUpdate = true
  }

  // Transform both origins and directions into the very same plane used to draw.
  const inverse = new T.Quaternion(),
    local = vector(),
    ray = vector()
  function hit(target, pose) {
    inverse.copy(target.quaternion).invert()
    local.copy(pose.position).sub(target.position).applyQuaternion(inverse)
    ray.set(0, 0, -1).applyQuaternion(pose.orientation).applyQuaternion(inverse)
    if (ray.z >= -0.001 || local.z <= 0) return -2
    point.copy(local).addScaledVector(ray, -local.z / ray.z)
    if (target === seal) return point.lengthSq() < 0.0225 ? 6 : -2
    const x = (point.x / 1.08 + 0.5) * 1152,
      y = (0.5 - point.y / 0.6) * 640
    if (x < 0 || y < 0 || x > 1152 || y > 640) return -2
    return buttons.findIndex((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
  }
  function place(target, pose, x, y, z) {
    target.quaternion.copy(pose.orientation)
    target.position.set(x, y, z).applyQuaternion(target.quaternion).add(viewer)
  }
  function close() {
    buttons = controls
    waitForMove = false
    state.menu = false
    blocked = true
    focus(null, 0)
    away(null, 0)
    current = -1
  }
  function open(pose) {
    close()
    state.menu = true
    place(panel, pose, 0, 0, -1.25)
    opts.release?.()
  }
  function begin(now, frame = renderer.xr.getFrame()) {
    if (!state.active || !frame || !reference) return false
    const view = frame.getViewerPose(reference)?.transform
    if (!view || session.visibilityState !== 'visible') {
      interrupt()
      return false
    }
    opts.headpose?.(view.orientation, state.turn)
    viewer.copy(view.position)
    state.dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0
    if (now - last > 550 || last > now) {
      clearInput()
      opts.release?.()
    }
    last = now
    if (initPose) {
      origin.copy(viewer)
      place(seal, view, 0.87, -0.56, -1.26)
      seal.quaternion.setFromUnitVectors(
        forward.set(0, 0, 1),
        point.subVectors(viewer, seal.position).normalize(),
      )
      targetQuat.set(view.orientation.x, view.orientation.y, view.orientation.z, view.orientation.w)
      subEuler.setFromQuaternion(targetQuat, 'YXZ')
      subEuler.z = 0
      subQuat.setFromEuler(subEuler)
      initPose = false
    }
    if (opts.subtitle) {
      targetQuat.set(view.orientation.x, view.orientation.y, view.orientation.z, view.orientation.w)
      subEuler.setFromQuaternion(targetQuat, 'YXZ')
      subEuler.z = 0
      targetQuat.setFromEuler(subEuler)
      subQuat.slerp(targetQuat, 1 - Math.exp(-7.5 * (state.dt || 0.016)))
      opts.subtitle.quaternion.copy(subQuat)
      opts.subtitle.position.set(0, -0.72, -2.2).applyQuaternion(subQuat).add(viewer)
    }
    const sources = Array.from(session.inputSources)
    const { pointer, active, changed } = controllers.sample(now, frame, reference, sources, controllerSelect)
    const selected = !!pointer && controllerSelect === pointer.s
    controllerSelect = null
    if (changed) {
      clearInput()
      blocked = !pointer
      opts.release?.()
    }
    let hands = {},
      gaze,
      right = false,
      left = false,
      menu = false,
      trigger = false,
      grip = false
    let sx = 0,
      sy = 0,
      spin = 0
    const target = state.menu ? panel : seal
    if (pointer) {
      trigger = selected || !!pointer.buttons[0]?.pressed
      const dual = sources.some((s) => isController(s) && s.handedness === 'left')
      for (const { s, buttons, axes } of active) {
        menu ||= !!(buttons[4]?.pressed || buttons[5]?.pressed)
        grip ||= !!buttons[1]?.pressed
        if (axes.length >= 2) {
          const x = dead(axes[axes.length - 2]),
            y = -dead(axes[axes.length - 1])
          if (s.handedness === 'right' && dual) spin = x
          else {
            sx = x
            sy = y
          }
        }
      }
    } else {
      hands = palm.sample(now, frame, reference, sources, view)
      for (const s of sources) {
        if (s.hand) {
          const down = pinch(frame, s, reference, keys.get(s))
          keys.set(s, down)
          if (s.handedness === 'left') left ||= down
          else right ||= down
        } else if (s.targetRayMode === 'gaze') {
          gaze = frame.getPose(s.targetRaySpace, reference)?.transform
        }
      }
    }
    const down = left || right || trigger || click,
      edge = down && !previous
    const primaryEdge = (left || trigger) && !state.primaryHeld
    state.primaryHeld = left || trigger
    previous = down
    if (!down && !grip && !sx && !sy) blocked = false
    const menuPress = menu && !menuKey
    menuKey = menu
    const pose = pointer?.ray || gaze || transient || view
    state.source = pointer ? 'controller' : gaze ? 'gaze' : transient ? 'select' : 'head'
    const h = hit(target, pose)
    const inside = h !== -2
    if (h !== current) waitForMove = false
    const confirm = (edge || click) && (!blocked || (changed && !!pointer))
    transient = null
    click = false
    const tick = focus(!pointer && !waitForMove && h >= 0 ? state.source + h : null, now, confirm)
    if (menuPress) {
      if (state.menu) close()
      else open(view)
    } else if (!state.menu) {
      if (hands.open) open(view)
      else if (tick.fire || (pointer && h === 6 && confirm)) open(pose)
    } else if (away(inside ? null : 'away', now).fire) close()
    else if (h >= 0 && (pointer ? confirm : tick.fire || (waitForMove && confirm))) {
      activatedAt = now
      buttons[h].run()
      blocked = true
    }
    const hovering = target === (state.menu ? panel : seal) && inside
    current = hovering ? h : -1
    seal.visible = !state.menu
    panel.visible = state.menu
    rim.scale.setScalar(1 + 0.05 * Math.sin(now * 0.003))
    badge.m.position.z = 0.031 + 0.006 * Math.sin(now * 0.003)
    center.m.visible = state.menu
    if (state.menu) {
      paint(current)
      place(center.m, view, 0, 0, -1.16)
      center.m.rotateZ(0.14 * Math.sin(now * 0.004))
      center.m.scale.setScalar(1 + 0.1 * Math.sin(now * 0.005) + (now - activatedAt < 230 ? 0.2 : 0))
    }
    cursor.m.visible = hovering || state.menu || !!pointer
    if (cursor.m.visible) {
      const dist = hovering
        ? point.applyQuaternion(target.quaternion).add(target.position).distanceTo(pose.position)
        : 1.18
      cursor.m.position
        .set(0, 0, -dist + 0.05)
        .applyQuaternion(pose.orientation)
        .add(pose.position)
      cursor.m.quaternion.copy(view.orientation)
      progress(cursor, hovering ? tick.progress : 0)
    }
    ring.m.visible = !state.menu && !!hands.anchor
    if (ring.m.visible) {
      ring.m.position.copy(hands.anchor)
      ring.m.position.y += 0.055
      ring.m.quaternion.copy(view.orientation)
      progress(ring, hands.progress)
    }
    const free = !state.menu && !blocked && !inside && !hands.anchor && !menuPress
    if (free && Math.abs(spin) > 0.7 && !snap) state.turn -= (Math.sign(spin) * Math.PI) / 6
    snap = Math.abs(spin) > 0.42
    forward.set(0, 0, -1).applyQuaternion(pose.orientation)
    state.aim = Math.atan2(forward.x, -forward.z) - state.turn
    state.aim = Math.atan2(Math.sin(state.aim), Math.cos(state.aim))
    state.elevation = forward.y
    state.advance = free && edge && left
    state.toggle = free && edge && (right || trigger)
    state.action = free && (left || trigger || state.source === 'select')
    state.pressed = free && (primaryEdge || state.source === 'select')
    state.grip = free && grip
    state.steer = free ? sx : 0
    state.thrust = free ? (right ? 0.65 : sy) : 0
    const c = Math.cos(state.aim),
      s = Math.sin(state.aim)
    state.x = state.steer * c + state.thrust * s
    state.y = state.thrust * c - state.steer * s
    state.drive =
      state.steer ||
      (state.thrust ? Math.sign(state.aim) * Math.min(1, Math.max(0, Math.abs(state.aim) - 0.09) * 1.6) : 0)
    xrTarget = renderer.getRenderTarget()
    renderer.xr.enabled = false
    opts.input?.(state)
    return true
  }
  function draw() {
    if (!state.active) return
    base.getWorldDirection(facing)
    const yaw = Math.atan2(-facing.x, -facing.z) + state.turn
    rot.setFromAxisAngle(up, yaw)
    rig.quaternion.copy(rot)
    rig.position.copy(base.position).sub(point.copy(origin).applyQuaternion(rot))
    rig.updateMatrixWorld(true)
    if (renderer.getRenderTarget() !== xrTarget) renderer.setRenderTarget(xrTarget)
    renderer.xr.enabled = true
    renderer.autoClear = true
    renderer.render(scene, eye)
  }
  return state
}
