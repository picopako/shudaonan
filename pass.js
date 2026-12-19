import * as T from 'three'
import { V } from './sets.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const { sin, cos } = Math
const fade = (x, a, b) => T.MathUtils.smoothstep(x, a, b)

// Each convex cell has a relief face, a back and an exposed rocky rim.
// Shared UV vertices meet at the same world position before the rupture.
export async function mountainPass(scene, ink, rnd) {
  const group = new T.Group()
  scene.add(group)
  const [cells, map] = await Promise.all([
    fetch('./art/fracture.json').then((r) => r.json()),
    new T.TextureLoader().loadAsync('./art/fault.webp'),
  ])
  map.wrapS = map.wrapT = T.MirroredRepeatWrapping
  function vertex([u, v]) {
    const relief = 1.17 * sin(u * 28 + v * 5) + 0.38 * cos(v * 53 + u * 13) + 1.72 * Math.abs(u - 0.5)
    const d = 16 - relief
    return V((u - 0.5) * 2.49 * d, (v - 0.5) * 1.4 * d, 1 - d)
  }
  const material = `
   vec2 fold=vec2(p.x+p.z*.47,p.y+p.z*.32)*.14;
   float strata=texture2D(cliff,fold).r*texture2D(cracks,fold).r;
   float grainy=texture2D(rock,fold*1.47).r*texture2D(ao,fold*1.47).r;
   float value=pow(strata+.50*grainy,2.1)*(.53+.48*dot(normalize(n),normalize(vec3(-.31,.61,-.47))));
   col=mix(vec3(.102,.065,.052),vec3(.74,.56,.38),value)+flash*.22;
 `
  const rim = ink.paint(material)
  // All solids share one draw call per eye. The closed form motion also works
  // when scrubbing backwards or seeking into the middle of the landslide.
  const cliff = ink.paint(
    material +
      `
   if(surface>.5){
     float outside=max(abs(st.x-.5),abs(st.y-.5));
     vec3 art=texture2D(fault,st).rgb;
     col=mix(art+flash*.51,col,smoothstep(.485,.68,outside));
   }
 `,
    {},
    `
   surface=piece.z;
   float age=max(0.,clock-39.48-piece.x);
   float spin=piece.y;
   float dir=sign(centre.x+4.);
   float roll=age*(spin*.29-dir*.28);
   float pitch=age*spin*.82;
   v.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*v.xy;
   v.yz=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*v.yz;
   v+=centre;
   v.x+=dir*(smoothstep(.0,.51,age)*.45+age*age*(.99+spin));
   v.y-=6.08*pow(max(0.,age-.21),2.);
   v.z+=age*(1.16+spin*.85);
 `,
  )
  cliff.uniforms = { ...ink.uniforms, fault: { value: map } }
  cliff.vertexShader = 'attribute vec3 centre,piece; varying float surface;\n' + cliff.vertexShader
  cliff.fragmentShader = 'uniform sampler2D fault; varying float surface;\n' + cliff.fragmentShader
  const chunks = cells.map((poly) => {
    const g = new T.BufferGeometry()
    const face = poly.map(vertex)
    const origin = face.reduce((s, p) => s.add(p), V()).divideScalar(face.length)
    const vertices = [],
      uv = []
    const depth = 1.4 + rnd() * 2.6
    for (const back of [0, 1])
      for (const [i, p] of face.entries()) {
        const pos = p.clone().sub(origin)
        if (back) {
          pos.multiplyScalar(0.91)
          pos.z -= depth
        }
        vertices.push(...pos.toArray())
        uv.push(...poly[i])
      }
    const index = [],
      n = face.length
    for (let i = 1; i < n - 1; i++) index.push(0, i, i + 1)
    const cover = index.length
    for (let i = 1; i < n - 1; i++) index.push(n, n + i + 1, n + i)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      index.push(i, j, i + n, i + n, j, j + n)
    }
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    const solid = g.toNonIndexed()
    solid.computeVertexNormals()
    const delay = 0.1 + rnd() * 0.27 + 0.042 * Math.abs(origin.x + 4) + 0.55 * fade(-origin.y, 0, 4)
    const spin = 1.6 * rnd() - 0.8
    const centres = [],
      pieces = []
    for (let i = 0; i < index.length; i++) {
      centres.push(origin.x, origin.y, origin.z)
      pieces.push(delay, spin, i < cover ? 1 : 0)
    }
    solid.setAttribute('centre', new T.Float32BufferAttribute(centres, 3))
    solid.setAttribute('piece', new T.Float32BufferAttribute(pieces, 3))
    return solid
  })
  const wall = new T.Mesh(mergeGeometries(chunks), cliff)
  wall.frustumCulled = false
  group.add(wall)
  const chips = new T.InstancedMesh(new T.TetrahedronGeometry(1), rim, 570)
  chips.frustumCulled = false
  group.add(chips)
  const grit = Array.from({ length: chips.count }, () => ({
    x: (rnd() - 0.5) * 30,
    y: rnd() * 16 - 5,
    z: -7 - rnd() * 6,
    delay: rnd() * 1.74,
    spin: rnd() * 5,
    dx: rnd() * 8 - 4,
    r: 0.008 + rnd() ** 4 * 0.13,
  }))
  const pebble = new T.Object3D()
  const puff = new T.PlaneGeometry()
  const smoke = Array.from({ length: 33 }, () => {
    const m = new T.Mesh(puff, ink.cloud)
    group.add(m)
    return { m, x: rnd() * 28 - 14, y: rnd() * 16 - 9, z: rnd() * 6, d: rnd() * 1.16 }
  })
  return (t) => {
    group.visible = t >= 38.75 && t < 43.87
    if (!group.visible) return
    const dt = t - 39.48
    for (const [i, { x, y, z, delay, spin, dx, r }] of grit.entries()) {
      const s = dt - delay
      pebble.position.set(x + s * dx, y + s * spin - 6 * s * s, z + 1.92 * s)
      pebble.rotation.set(s * 7, spin + s * 5, i + s * dx)
      pebble.scale.set(1, 0.37, 1.52).multiplyScalar(s > 0 ? r : 0)
      pebble.updateMatrix()
      chips.setMatrixAt(i, pebble.matrix)
    }
    chips.instanceMatrix.needsUpdate = true
    for (const { m, x, y, z, d } of smoke) {
      const u = dt - d
      m.visible = u > 0 && u < 3.36
      if (!m.visible) continue
      m.position.set(x * (1 + u * 0.21), y + u * 1.3 - 1.92 * u * u, z - 13 + u)
      m.scale.setScalar(11.5 * fade(u, 0, 1.35) * (1 - fade(u, 1.83, 3.34)))
    }
  }
}
