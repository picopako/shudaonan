import * as T from 'three'
import { V } from './sets.js'

const { PI, sin, cos } = Math
// Bind cross sections to a curved centreline. The pairs of adjacent joints
// share a tangent. Depth in each section comes from the relief of the scales.
async function sculpture(loader, ink, id) {
  const [image, height] = await Promise.all([
    loader.loadAsync('./art/' + id + '.webp'),
    fetch('./art/' + id + '.depth')
      .then((r) => r.arrayBuffer())
      .then((b) => new Uint8Array(b)),
  ])
  const dragon = id.startsWith('long')
  const material = ink.paint(
    `
    vec2 coord=st;
    #ifdef WHEEL
      vec2 hub=vec2(.488,.239);
      vec2 radius=(st-hub)*vec2(1.,.568);
      if(length(radius)<.087){
        float w=-clock*3.8;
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
    dragon
      ? `
    float u=uv.x;
    float w=clock*4.6+phase-u*10.;
    float flex=smoothstep(.213,.52,u);
    float lift=.038*sin(w)+.012*sin(1.7*w);
    float reach=.056*cos(w*.87);
    vec3 tangent=normalize(vec3(1.,flex*(-.23*cos(w)-.12*cos(1.7*w)),flex*.35*sin(w*.87)));
    vec3 side=normalize(cross(tangent,vec3(0.,1.,0.)));
    vec3 up=cross(side,tangent);
    float roll=flex*.32*cos(w);
    v=vec3(v.x,flex*lift,flex*reach)
      +up*(position.y*cos(roll)-position.z*sin(roll))
      +side*(position.y*sin(roll)+position.z*cos(roll));
  `
      : id === 'sampan'
        ? `
    v.x+=mirror*.012*sin(v.y*126.+clock*3.);
  `
        : `
    v.y+=smoothstep(.66,.99,uv.x)*(.021*sin(clock*7.-uv.x*18.)+.007*cos(clock*12.+uv.y*4.));`,
  )
  material.vertexShader = 'uniform float phase,mirror;\n' + material.vertexShader
  material.fragmentShader = 'uniform sampler2D skin;uniform float mirror;\n' + material.fragmentShader
  const geo = new T.PlaneGeometry(1, image.image.height / image.image.width, 96, 60)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const relief = height[2 * (i % 97) + 386 * Math.floor(i / 97)] / 255
    pos.setZ(i, (relief - 0.5) * (dragon ? 0.056 : 0.045))
  }
  return (phase = 0, mirror = 0) => {
    const mat = new T.ShaderMaterial().copy(material)
    mat.uniforms = { ...material.uniforms, phase: { value: phase }, mirror: { value: mirror } }
    const m = new T.Mesh(geo, mat)
    m.renderOrder = -1
    return m
  }
}

function solarTeam(scene, ink, horse, serpent, cart) {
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
    [-0.71, 0.28, 11.9, 0.64, -0.19],
    [-0.34, 0.43, 10.6, 0.63, -0.31],
    [-0.875, 0.025, 9.7, 0.84, 0.09],
    [-0.434, 0.152, 8.5, 0.73, -0.035],
    [-0.68, -0.22, 7.7, 0.92, 0.24],
    [-0.11, -0.096, 6.9, 0.68, 0.085],
  ].map(([x, y, d, length, tilt], i) => {
    const phase = i * 2.41
    const m = (i % 2 ? horse : serpent)(phase)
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
      slide = -dt * 0.157
    chariot.scale.setScalar(6.25)
    chariot.position.set((0.62 + slide) * 8, 0.99 + 0.42 * sin(dt * 1.3), -8.2 + dt * 0.46)
    chariot.rotation.set(0.04, -0.21, 0.08 + sin(dt * 1.7) * 0.068)
    chariot.localToWorld(end.set(-0.46, -0.09, 0))
    for (const [i, { m, x, y, d, length, tilt, phase }] of teams.entries()) {
      const flutter = sin(dt * 3 + phase)
      const turn = tilt + 0.108 * flutter + 0.125 * cos(dt * 1.35)
      m.rotation.set(0.06 * flutter, -0.24 + 0.23 * sin(dt * 1.5 + phase), turn, 'ZYX')
      m.position.set(
        d * (x + slide + 0.41 * length),
        d * (y + 0.41 * length * turn + 0.043 * sin(phase + dt * 2.7)) + 0.35 * sin(dt * 1.3),
        -d + 0.55 * dt + 0.19 * flutter,
      )
      m.localToWorld(start.set(i % 2 ? -0.18 : -0.23, i % 2 ? 0.016 : -0.012, 0))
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

function jinRiver(scene, ink, sampan, rnd) {
  const group = new T.Group()
  scene.add(group)
  const boat = sampan(),
    reflection = sampan(0, 1)
  reflection.material.depthWrite = false
  const water = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    ink.paint(
      `
    float spread=abs(st.y-.5)*2.;
    float r=length(vec2(st.x-.31,spread*.65));
    float wave=sin(71.*r-clock*5.+noise(st*31.)*1.6);
    alpha=smoothstep(.34,.97,wave)*(1.-smoothstep(.11,.69,r))*.69;
    col=vec3(.96,.73,.43);`,
      { transparent: true, depthWrite: false, forceSinglePass: true },
    ),
  )
  group.add(boat, reflection, water)
  const ribbed = ink.paint(`
    float flame=.7+.13*sin(clock*4.+p.x)+.11*noise(p.xy*2.+clock);
    float rim=smoothstep(.06,.3,st.y)*(1.-smoothstep(.79,1.,st.y));
    col=mix(vec3(.47,.086,.018),vec3(1.39,.72,.22),rim*flame)*(.92+.08*sin(st.x*88.));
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
  const bloom = ink.paint('col=vec3(1.,.39,.074);alpha=.47*pow(max(0.,1.-length(st-.5)*2.),3.);', {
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
    const x = -1.92 + 0.415 * dt,
      y = -5.3 + 0.031 * sin(dt * 2.8),
      z = 6.94 - 0.031 * dt
    boat.position.set(x, y, z)
    boat.scale.setScalar(2.09)
    boat.rotation.set(-0.608, PI + 0.14, 0.022 * sin(dt * 2.25) - 0.046, 'YXZ')
    reflection.position.set(x, y - 0.44, z - 0.33)
    reflection.rotation.copy(boat.rotation)
    reflection.scale.set(2.09, -2.09, 2.09)
    water.position.set(x - 0.54, y - 0.23, z - 0.17)
    water.rotation.set(0.81, PI, 0, 'YXZ')
    water.scale.set(4.2, 0.78, 1)
    for (const { lamp, a, d, base } of lights) {
      lamp.position.set(
        sin(a) * d - 0.34 * dt,
        base + dt * (0.36 + 0.18 * cos(a)),
        -cos(a) * d + 0.42 * sin(dt * 0.91 + a),
      )
      lamp.rotation.z = 0.14 * sin(dt * 1.6 + a)
      lamp.rotation.x = 0.15 * cos(dt * 0.83 + a)
    }
  }
}

export async function processions(scene, ink, loader, rnd) {
  const [horse, serpent, cart, boat] = await Promise.all(
    ['long', 'longB', 'carriage', 'sampan'].map((id) => sculpture(loader, ink, id)),
  )
  const team = solarTeam(scene, ink, horse, serpent, cart)
  const river = jinRiver(scene, ink, boat, rnd)
  return (t, name) => {
    team(t, name === 'dragons')
    river(t, name === 'city')
  }
}
