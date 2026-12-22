import { dragons } from './dragon.js'
import * as T from 'three'
import { V } from './sets.js'

const { PI, sin, cos } = Math
async function sculpture(loader, ink, id) {
  const [image, height] = await Promise.all([
    loader.loadAsync('./art/' + id + '.webp'),
    loader.data('./art/' + id + '.depth', 193 * 121),
  ])
  const material = ink.paint(
    `
    vec2 coord=st;
    #ifdef WHEEL
      vec2 hub=vec2(.488,.239);
      vec2 radius=(st-hub)*vec2(1.,.568);
      if(length(radius)<.087){
        float w=-clock*1.6;
        coord=hub+mat2(cos(w),sin(w),-sin(w),cos(w))*radius/vec2(1.,.568);
      }
    #endif
    vec4 texel=texture2D(skin,coord);
    if(texel.a<.24)discard;
    col=texel.rgb;
    alpha=texel.a;
    #ifdef BOAT
      col*=vec3(.81,.73,.69);
      col+=vec3(1.,.37,.08)*smoothstep(.41,.76,texel.r-texel.b)*(.41+.26*sin(5.*clock+st.x*23.));
      if(mirror>.5){
        alpha*=.49*(.55+.45*sin(p.y*250.+clock*3.));
        col=mix(col,vec3(.15,.22,.29),.32);
      }
    #else
      col=mix(col*vec3(.93,.89,.85),vec3(1.,.75,.42),smoothstep(4.,15.,length(p))*.35);
      col+=vec3(.19,.104,.04)*pow(max(0.,sin(st.x*16.-clock*4.)),6.);
    #endif`,
    {
      transparent: true,
      forceSinglePass: true,
      defines: id === 'carriage' ? { WHEEL: 1 } : id === 'sampan' ? { BOAT: 1 } : {},
      uniforms: { ...ink.uniforms, skin: { value: image }, mirror: { value: 0 } },
    },
    id === 'sampan'
      ? `
    v.x+=mirror*.012*sin(v.y*126.+clock*3.);
  `
      : `
    v.y+=smoothstep(.76,.99,uv.x)*(.006*sin(clock*2.2-uv.x*9.));`,
  )
  material.vertexShader = 'uniform float phase,mirror;\n' + material.vertexShader
  material.fragmentShader = 'uniform sampler2D skin;uniform float mirror;\n' + material.fragmentShader
  const geo = new T.PlaneGeometry(1, image.image.height / image.image.width, 96, 60)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const relief = height[2 * (i % 97) + 386 * Math.floor(i / 97)] / 255
    pos.setZ(i, (relief - 0.5) * 0.085)
  }
  return (phase = 0, mirror = 0) => {
    const mat = new T.ShaderMaterial().copy(material)
    mat.uniforms = { ...material.uniforms, phase: { value: phase }, mirror: { value: mirror } }
    const m = new T.Mesh(geo, mat)
    m.renderOrder = -1
    return m
  }
}

function solarTeam(scene, ink, dragon, cart) {
  const train = new T.Group()
  scene.add(train)
  const chariot = cart()
  train.add(chariot)
  const reins = ink.paint('col=vec3(.91,.57,.175);', { transparent: true })
  const rope = new T.CylinderGeometry(0.008, 0.011, 1, 5)
  const harness = new T.InstancedMesh(rope, reins, 6 * 15)
  harness.frustumCulled = false
  harness.renderOrder = -2
  train.add(harness)
  const post = new T.Object3D(),
    up = V(0, 1, 0)
  const teams = [
    // head X, altitude, distance, body length, pitch
    [-0.684, 0.3, 11.9, 0.62, -0.12],
    [-0.26, 0.435, 10.6, 0.6, -0.23],
    [-0.81, 0.024, 9.7, 0.67, 0.06],
    [-0.379, 0.114, 8.5, 0.655, -0.04],
    [-0.695, -0.235, 7.7, 0.72, 0.045],
    [-0.099, -0.131, 6.9, 0.66, 0.15],
  ].map(([x, y, d, length, tilt], i) => {
    const phase = i * 2.41
    const m = dragon(phase)
    m.scale.setScalar(length * d)
    train.add(m)
    return { m, x, y, d, length, tilt, phase }
  })
  const start = V(),
    end = V(),
    prev = V(),
    next = V(),
    delta = V()
  return (t, active) => {
    train.visible = active
    if (!active) return
    const dt = t - 50,
      slide = -dt * 0.072
    chariot.scale.setScalar(6.25)
    chariot.position.set((0.62 + slide) * 8, 0.99 + 0.18 * sin(dt * 0.75), -8.2 + dt * 0.32)
    chariot.rotation.set(0.03, -0.21, 0.05 + sin(dt * 0.9) * 0.032)
    chariot.localToWorld(end.set(-0.46, -0.09, 0))
    for (const [i, { m, x, y, d, length, tilt, phase }] of teams.entries()) {
      const flutter = sin(dt * 1.25 + phase)
      const turn = tilt + 0.032 * flutter + 0.042 * cos(dt * 0.75)
      m.rotation.set(0.025 * flutter, -0.075 + 0.065 * sin(dt * 0.8 + phase), turn, 'ZYX')
      m.position.set(
        d * (x + slide + 0.41 * length),
        d * (y + 0.41 * length * turn + 0.012 * sin(phase + dt * 1.1)) + 0.14 * sin(dt * 0.75),
        -d + 0.18 * dt + 0.1 * flutter,
      )
      m.userData.move(t)
      m.localToWorld(start.copy(m.userData.yoke))
      prev.copy(start)
      for (let j = 0; j < 15; j++) {
        const u = (j + 1) / 15
        next.lerpVectors(start, end, u)
        next.y -= sin(u * PI) * (0.19 + 0.08 * flutter)
        delta.subVectors(next, prev)
        post.position.lerpVectors(prev, next, 0.5)
        post.scale.y = delta.length() + 0.003
        post.quaternion.setFromUnitVectors(up, delta.normalize())
        post.updateMatrix()
        harness.setMatrixAt(i * 15 + j, post.matrix)
        prev.copy(next)
      }
    }
    harness.instanceMatrix.needsUpdate = true
  }
}

function jinRiver(scene, ink, rnd) {
  const group = new T.Group()
  scene.add(group)
  const ribbed = ink.paint(`
    float flame=.78+.11*sin(clock*2.2+p.x)+.07*noise(p.xy*2.+clock*.6);
    float rim=smoothstep(.06,.3,st.y)*(1.-smoothstep(.79,1.,st.y));
    col=mix(vec3(.47,.086,.018),vec3(1.32,.70,.22),rim*flame)*(.92+.08*sin(st.x*88.));
  `)
  const shell = new T.LatheGeometry(
    [
      [0.24, 0],
      [0.4, 0.31],
      [0.45, 1],
      [0.34, 1.21],
      [0.04, 1.28],
    ].map((a) => new T.Vector2(...a)),
    16,
  )
  const halo = new T.PlaneGeometry(4, 4)
  const bloom = ink.paint('col=vec3(1.,.39,.074);alpha=.42*pow(max(0.,1.-length(st-.5)*2.),3.);', {
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    forceSinglePass: true,
  })
  const lights = Array.from({ length: 36 }, (_, i) => {
    const lamp = new T.Mesh(shell, ribbed)
    const glow = new T.Mesh(halo, bloom)
    glow.position.y = 0.6
    lamp.add(glow)
    group.add(lamp)
    const a = i * 2.4,
      d = 7 + 10 * rnd()
    lamp.rotation.y = -a
    lamp.scale.setScalar(0.113 + rnd() * 0.205)
    return { lamp, a, d, base: rnd() * 9 - 5 }
  })
  return (t, active) => {
    group.visible = active
    if (!active) return
    const dt = t - 179
    for (const { lamp, a, d, base } of lights) {
      lamp.position.set(
        sin(a) * d - 0.18 * dt,
        base + dt * (0.24 + 0.12 * cos(a)),
        -cos(a) * d + 0.24 * sin(dt * 0.55 + a),
      )
      lamp.rotation.z = 0.08 * sin(dt * 0.9 + a)
      lamp.rotation.x = 0.08 * cos(dt * 0.55 + a)
    }
  }
}

export async function processions(scene, ink, loader, rnd, name) {
  if (name === 'city') return jinRiver(scene, ink, rnd)
  const [dragon, cart] = await Promise.all([dragons(loader, ink), sculpture(loader, ink, 'carriage')])
  return solarTeam(scene, ink, dragon, cart)
}
