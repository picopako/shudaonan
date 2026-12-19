import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V } from './sets.js'

const { PI, sin, cos, max, abs } = Math
const segments = 112,
  sides = 24,
  tau = 2 * PI
const up = V(0, 1, 0)

// The paired faces meet at the silhouette. The jaw, brow and mane project
// at different depths. No part of the head participates in the tail wave.
async function crown(loader, ink) {
  const [image, depth] = await Promise.all([
    loader.loadAsync('./art/crown.webp'),
    fetch('./art/crown.depth')
      .then((r) => r.arrayBuffer())
      .then((b) => new Uint8Array(b)),
  ])
  const cvs = document.createElement('canvas')
  cvs.width = 193
  cvs.height = 121
  const ctx = cvs.getContext('2d')
  ctx.drawImage(image.image, 0, 0, 193, 121)
  const pixels = ctx.getImageData(0, 0, 193, 121).data
  const dist = Float32Array.from(depth, (_, i) => (pixels[i * 4 + 3] > 64 ? 40 : 0))
  for (let i = 194; i < dist.length - 194; i++)
    dist[i] = Math.min(dist[i], dist[i - 1] + 1, dist[i - 193] + 1.6)
  for (let i = dist.length - 195; i >= 194; i--)
    dist[i] = Math.min(dist[i], dist[i + 1] + 1, dist[i + 193] + 1.6)
  const positions = [],
    uv = [],
    indices = []
  for (let i = 0; i < depth.length; i++) {
    const x = (i % 193) / 192,
      y = 1 - Math.floor(i / 193) / 120
    const r = 0.042 * Math.sqrt(Math.min(1, dist[i] / 31)) * (0.73 + (0.39 * depth[i]) / 255)
    for (const k of [-1, 1]) {
      positions.push((x - 0.48) * 0.208, (y - 0.49) * 0.196, k * r)
      uv.push(x, y)
    }
    if (i % 193 === 192 || y === 0) continue
    if (dist[i] + dist[i + 1] + dist[i + 193] + dist[i + 194] === 0) continue
    const p = 2 * i
    indices.push(p, p + 2, p + 386, p + 2, p + 388, p + 386, p + 1, p + 387, p + 3, p + 3, p + 387, p + 389)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  const mat = ink.paint(
    `
    vec4 layer=texture2D(portrait,st);
    if(layer.a<.32)discard;
    col=mix(layer.rgb*vec3(.94,.82,.76),vec3(1.,.73,.37),smoothstep(4.,15.,length(p))*.15);
  `,
    { side: T.DoubleSide },
  )
  mat.uniforms = { ...ink.uniforms, portrait: { value: image } }
  mat.fragmentShader = 'uniform sampler2D portrait;\n' + mat.fragmentShader
  return new T.Mesh(g, mat)
}

function talons(ink) {
  const parts = []
  const branch = (a, b, r, s) => {
    const d = b.clone().sub(a)
    const g = new T.CylinderGeometry(s, r, d.length() + r * 0.35, 8)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, d.normalize()))
    g.translate(...a.lerp(b, 0.5).toArray())
    parts.push(g)
  }
  branch(V(), V(0.033, -0.036, 0.018), 0.012, 0.009)
  branch(V(0.033, -0.036, 0.018), V(-0.008, -0.069, 0.012), 0.011, 0.007)
  for (const k of [-1, 0, 1]) {
    branch(V(-0.008, -0.069, 0.012), V(-0.034, -0.072 + 0.014 * k, 0.012 + 0.008 * k), 0.005, 0.0035)
    branch(
      V(-0.034, -0.072 + 0.014 * k, 0.012 + 0.008 * k),
      V(-0.044, -0.087 + 0.011 * k, 0.012 + 0.008 * k),
      0.0035,
      0.0003,
    )
  }
  return new T.Mesh(mergeGeometries(parts), ink.paint('col=vec3(.94,.59,.17)*(.71+.32*normalize(n).y);'))
}

// Sweep circular rings along a chain of constant-length bones. Parallel
// transport of the frame keeps the back ridge and the belly from swapping.
export async function dragons(loader, ink) {
  const face = await crown(loader, ink)
  const foot = talons(ink)
  const skin = ink.paint(`
    vec3 N=normalize(n);
    float light=clamp(.48+.46*dot(N,normalize(vec3(-.32,.81,.54))),.08,1.);
    float row=st.x*53.;
    vec2 cell=vec2(fract(row)-.5,fract(st.y*14.+.5*mod(floor(row),2.))-.5);
    float edge=smoothstep(.34,.515,length(cell*vec2(.87,1.14)));
    vec3 jade=mix(vec3(.042,.22,.205),vec3(.23,.52,.42),light);
    vec3 gold=mix(vec3(.51,.223,.041),vec3(1.16,.81,.30),light);
    float belly=smoothstep(.342,.395,min(st.y,1.-st.y));
    col=mix(jade,gold,edge*.72);
    col=mix(col,gold*(.79+.21*sin(st.x*351.)),belly);
    col+=vec3(1.,.74,.23)*.53*pow(max(0.,dot(N,normalize(vec3(-.22,.79,.55)))),7.);
    col=mix(col,vec3(1.,.753,.37),.06+.22*smoothstep(5.,14.,length(p)));
  `)
  const gold = ink.paint('col=mix(vec3(.78,.29,.037),vec3(1.,.823,.286),st.y)*(.86+.14*sin(st.x*317.));')
  return (phase) => {
    const group = new T.Group()
    const head = face.clone()
    const tube = new T.PlaneGeometry(1, 1, sides, segments)
    const body = new T.Mesh(tube, skin)
    const crest = new T.PlaneGeometry(1, 1, segments, 3)
    const fin = new T.Mesh(crest, gold)
    group.add(head, body, fin)
    const feet = [14, 18, 60, 64].map((_, i) => {
      const mesh = foot.clone()
      mesh.scale.z = i % 2 ? 1 : -1
      group.add(mesh)
      return mesh
    })
    const { position, normal, uv } = tube.attributes
    const peak = crest.attributes.position
    for (let j = 0; j <= segments; j++) {
      for (let k = 0; k <= sides; k++) uv.setXY(j * (sides + 1) + k, j / segments, k / sides)
    }
    // The geometry is updated in local coordinates. Its bounds include every
    // pose so a turn of the head cannot cull the tip of a tail.
    for (const m of [body, fin]) m.geometry.boundingSphere = new T.Sphere(V(), 1.25)
    const tangent = V(),
      center = V(),
      dorsal = V(),
      out = V(),
      dir = V(),
      joint = V()
    group.userData.move = (t) => {
      const beat = (t - 50) * (2.87 + 0.34 * sin(phase)) + phase + 0.46
      center.set(-0.392, 0, 0)
      head.position.set(-0.414, 0, 0.031)
      head.scale.setScalar(1.19)
      head.rotation.set(0.04 * sin(beat), 0.042 * cos(beat), 0.114 * sin(beat - 0.36))
      dorsal.copy(up)
      for (let j = 0; j <= segments; j++) {
        const u = j / segments,
          w = beat - u * (10.75 + 1.54 * sin(phase))
        const pitch =
          (0.77 + 0.11 * cos(phase)) * sin(w) * (0.19 + 0.81 * T.MathUtils.smoothstep(u, 0, 0.16)) +
          0.19 * sin(w * 1.54 + phase) +
          0.132 * cos(beat * 0.67 - 7 * u)
        const yaw = 0.51 * cos(w * 0.59 + phase)
        tangent.set(cos(pitch) * cos(yaw), sin(pitch), cos(pitch) * sin(yaw))
        if (j) center.addScaledVector(tangent, 0.976 / segments)
        out.crossVectors(tangent, dorsal).normalize()
        dorsal.crossVectors(out, tangent).normalize()
        const radius = 0.033 * (1 - 0.22 * u - 0.76 * u ** 3) * (1 + 0.046 * cos(u * 53 * tau))
        for (let k = 0; k <= sides; k++) {
          const a = (tau * k) / sides
          dir.copy(dorsal).multiplyScalar(cos(a)).addScaledVector(out, sin(a))
          const idx = j * (sides + 1) + k
          normal.setXYZ(idx, dir.x, dir.y, dir.z)
          position.setXYZ(
            idx,
            center.x + dir.x * radius,
            center.y + dir.y * radius,
            center.z + dir.z * radius,
          )
        }
        for (let layer = 0; layer < 4; layer++) {
          const l = layer / 3
          const spines = (0.014 + 0.009 * (j % 3) + 0.041 * u ** 9) * l
          joint
            .copy(center)
            .addScaledVector(dorsal, radius * 0.87 + spines)
            .addScaledVector(tangent, l * (0.025 + 0.034 * u ** 6))
            .addScaledVector(out, l * 0.007 * sin(j * 0.91 - beat))
          peak.setXYZ(j + (3 - layer) * (segments + 1), joint.x, joint.y, joint.z)
        }
        if (j === 14 || j === 18 || j === 60 || j === 64) {
          const index = j === 14 ? 0 : j === 18 ? 1 : j === 60 ? 2 : 3
          const leg = feet[index]
          leg.position
            .copy(center)
            .addScaledVector(out, radius * (index % 2 ? 0.78 : -0.78))
            .addScaledVector(dorsal, -radius * 0.45)
          leg.rotation.z = 0.44 * sin(beat + index) + 0.32 * pitch + (index < 2 ? -0.29 : 0.5)
        }
        if (j === 11) group.userData.yoke.copy(center).addScaledVector(out, radius)
      }
      position.needsUpdate = normal.needsUpdate = peak.needsUpdate = true
    }
    group.userData.yoke = V()
    return group
  }
}
