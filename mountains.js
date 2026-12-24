import * as T from 'three'
import { inks } from './ink.js'
import { pineSprays } from './pine.js'
import { V, builder, bridge, sides } from './sets.js'
import { theatre } from './theatre.js'
import { traveller } from './traveller.js'
import { drama } from './visions.js'
const { PI, sin, cos } = Math
const fade = (x, a, b) => T.MathUtils.smoothstep(x, a, b)

// A whole eroded catchment per ridge, sampled from the two CC0 height fields.
function range(data, N) {
  const g = new T.PlaneGeometry(1, 1, N, N)
  const pos = g.attributes.position
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const idx = j * (N + 1) + i
      pos.setXYZ(
        idx,
        i / N - 0.5,
        data[Math.round((j * 511) / N) * 512 + Math.round((i * 511) / N)] / 255,
        j / N - 0.5,
      )
    }
  g.computeVertexNormals()
  return g
}
function crag(seed) {
  const g = new T.SphereGeometry(1, 28, 18)
  const a = g.attributes.position
  for (let i = 0; i < a.count; i++) {
    const y = a.getY(i),
      v = Math.atan2(a.getZ(i), a.getX(i))
    const f = v + 0.067 * y + 0.021 * sin(5 * y + seed) + seed
    const fracture =
      0.16 * cos(f * 7) + 0.078 * sin(13 * f) + 0.053 * sin(25 * f + y * 0.9) + 0.029 * cos(43 * v - y * 3)
    const strata = 0.036 * sin(18 * y + f) + 0.031 * sin(33 * y + f * 2) + 0.024 * cos(33 * f - 6 * y)
    const seam = 0.087 * Math.abs(sin(f * 17 - y * 0.83)) + 0.034 * Math.abs(sin(f * 35 + y))
    const r =
      Math.pow(Math.max(0, 1 - y * y), 0.396) * (1 - 0.43 * y + fracture * 1.39 + strata * 1.43 - seam)
    a.setXYZ(
      i,
      r * cos(v) + 0.19 * y * sin(seed * 5),
      y + r * fracture * 0.68 + 0.039 * sin(v * 9 + seed) * Math.pow(Math.max(0, 1 - y * y), 0.33),
      r * sin(v) + 0.094 * cos(seed) * y,
    )
  }
  g.computeVertexNormals()
  return g
}
function object(parent, geo, mat, p, x, y, z, rot = 0) {
  const m = new T.Mesh(geo, mat)
  m.position.copy(p)
  m.scale.set(x, y, z)
  m.rotation.y = rot
  parent.add(m)
  return m
}

// Replace the plain meshes of a group with one instanced mesh per geometry.
function gather(group) {
  const kinds = new Map()
  for (const m of [...group.children]) {
    if (!m.isMesh || m.isInstancedMesh) continue
    m.updateMatrix()
    if (!kinds.has(m.geometry)) kinds.set(m.geometry, [])
    kinds.get(m.geometry).push(m)
    group.remove(m)
  }
  for (const [geometry, list] of kinds) {
    const mesh = new T.InstancedMesh(geometry, list[0].material, list.length)
    list.forEach((m, i) => mesh.setMatrixAt(i, m.matrix))
    group.add(mesh)
  }
}

// Drivers finish building a pipeline at its first draw, not when it links.
// Draw each hidden object once, far outside the view, before its scene begins.
function rehearsals() {
  const queue = []
  let restore
  return {
    add: (object) => queue.push(object),
    reset() {
      restore?.()
      restore = null
    },
    next() {
      let object = queue.shift()
      while (object && (object.visible || !object.parent)) object = queue.shift()
      if (!object) return
      const parts = []
      object.traverse((o) => {
        parts.push([o, o.visible, o.frustumCulled])
        o.visible = true
        o.frustumCulled = false
      })
      const y = object.position.y
      object.position.y = 1e5
      restore = () => {
        object.position.y = y
        for (const [o, visible, culled] of parts) {
          o.visible = visible
          o.frustumCulled = culled
        }
      }
    },
  }
}

function pathPoint(z) {
  const back = Math.max(0, -z - 0.5) ** 2
  return V(
    0.061 * back - 0.073 * Math.max(0, z - 0.4) ** 2,
    -1.83 - 0.046 * Math.max(z + 0.8, 0) ** 2 - 0.052 * back,
    -z,
  )
}

export async function landscape(scene, opening, loader, renderer, quality) {
  let seed = 819
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const ink = inks(rnd, renderer)
  const rehearsal = rehearsals()
  const [stage, ...maps] = await Promise.all([
    theatre(scene, ink, rnd, opening, loader, renderer, quality, rehearsal.add),
    loader.data('./art/ridge1.bin', 512 * 512),
    loader.data('./art/ridge2.bin', 512 * 512),
  ])
  const sprays = pineSprays(rnd, ink.uniforms)
  const sky = object(scene, new T.SphereGeometry(1230, 48, 24), ink.sky, V(), 1, 1, 1)
  sky.renderOrder = 6
  const stones = Array.from({ length: 6 }, (_, i) => crag(i * 0.96))
  const rock = (parent, x, y, z, w, h, d = w * 0.86) =>
    object(parent, stones[Math.floor(rnd() * 6)], ink.stone, V(x, y, z), w, h, d, rnd() * 5)
  const ridges = maps.map((m) => range(m, 40))
  // Repeated shapes in the distance share one draw call each.
  const land = new T.Group()
  scene.add(land)
  land.scale.setScalar(3.2)
  for (let ring = 0; ring < 2; ring++)
    for (let i = 0; i < 9; i++) {
      const angle = (i * 2 * PI) / 9 + ring * 0.29
      const dist = 165 + ring * 160
      object(
        land,
        ridges[(i + ring) % 2],
        ink.stone,
        V(sin(angle) * dist, -47 - ring * 14, -cos(angle) * dist),
        194 + ring * 161,
        75 + rnd() * 78 + ring * 72,
        167 + ring * 92,
        angle + 0.7 * i,
      )
    }
  const forest = builder(land, ink, rnd, sprays)
  for (let j = 0; j < 35; j++) {
    const f = j * 2.4
    const x = sin(f) * (60 + 70 * rnd()),
      z = cos(f) * (73 + rnd() * 70)
    if (z < 0 && Math.abs(x) < 38) continue
    const h = 33 + rnd() * 62
    rock(land, x, -36, z, 8 + 14 * rnd(), h)
    if (j % 3 === 1) forest.pine(V(x, h - 37, z), 4 + rnd() * 4, 0.27)
  }
  forest.finish()
  // Low outcrops and isolated crowns break up the distant ridgelines.
  const copses = builder(land, ink, rnd, sprays)
  for (let j = 0; j < 36; j++) {
    const side = j % 2 ? -1 : 1,
      z = -j * 3.1
    const x = side * (39 + 10 * sin(j * 1.67) + 3 * cos(j))
    const y = 14 + 10 * cos(j * 0.43) + 9 * sin(j * 0.14)
    rock(land, x, y - 33, z, 6, 33, 7)
    if (j % 3 === 1) copses.pine(V(x, y - 1, z), 3.6, -side * 0.4)
  }
  copses.finish()
  gather(land)
  // The closed panorama is drawn first and hides most of this.
  land.traverse((o) => (o.renderOrder = 5))
  const plane = new T.PlaneGeometry()
  const banks = new T.InstancedMesh(plane, ink.bank, 45)
  banks.renderOrder = -5
  banks.frustumCulled = false
  land.add(banks)
  const cloudBanks = []
  for (let j = 0; j < 45; j++) {
    const x = 140 * (rnd() - 0.5),
      z = -93 + rnd() * 140
    const c = new T.Object3D()
    c.position.set(x, -14 + rnd() * 10, z)
    c.scale.set(29 + rnd() * 82, 5 + rnd() * 12, 1)
    c.rotation.y = (rnd() - 0.5) * 0.8
    cloudBanks.push({ c, x })
  }

  // Physical ground, trees and rock faces occupy the near field. The path curves
  // past the observer and anchors in the wall on either side of the ravine.
  const groups = Array.from({ length: 7 }, () => new T.Group())
  scene.add(...groups)
  const chapterSets = [
    ['dawn', 'shu', 'barrier', 'birdpass', 'dragons', 'west'],
    ['stairs', 'gibbon', 'qingni', 'homeward'],
    ['stars', 'birds', 'moonlight'],
    ['pine', 'falls', 'river'],
    ['gate', 'tiger'],
    ['city'],
    ['qingni', 'gate', 'homeward', 'gibbon', 'stairs', 'tiger'],
  ]
  let torrent
  const make = (g) => builder(g, ink, rnd, sprays)
  for (const [i, g] of groups.entries()) {
    const b = make(g)
    if ([0, 2].includes(i)) {
      rock(g, 0, -9.6, 0.3, 3.5, 7.75, 3.8)
      for (const k of sides) rock(g, k * 2, -7.8, 1, 1.9, 5.6, 3.1)
    }
    if (i === 3) {
      const rapids = new T.PlaneGeometry(1, 1, 97, 96)
      const pos = rapids.attributes.position
      for (let j = 0; j < pos.count; j++) {
        const x = pos.getX(j) * 44,
          z = pos.getY(j) * 36
        pos.setXYZ(
          j,
          x,
          -2.79 - 0.32 * Math.max(-z - 1, 0) ** 2 + 0.18 * cos(x * 4 + z * 2) + 0.088 * sin(x * 3 - z * 4),
          z,
        )
      }
      rapids.computeVertexNormals()
      torrent = object(g, rapids, ink.river, V(), 1, 1, 1)
      rock(g, 0, -7, 1, 2.13, 5, 2.32)
    }
    if (i === 5) {
      g.position.y = -0.49
      g.scale.z = 0.72
      for (let j = -10; j <= 10; j++)
        b.block(V(0.31 * j, -1.91, 0), 0.304, 0.15, 4.32, [0x523123, 0x6d4132, 0x573727][Math.abs(j) % 3])
      for (const k of sides) {
        for (let j = -3; j <= 3; j++) {
          const x = j * 1.02
          b.block(V(x, -1.52, k * 2.07), 0.114, 0.93, 0.114, 0x722916)
          b.block(V(x, -1.055, k * 2.07), 0.138, 0.063, 0.138, 0xca8a42)
          if (j === 3) continue
          for (let l = 1; l <= 5; l++) b.block(V(x + l * 0.17, -1.51, k * 2.07), 0.037, 0.6, 0.037, 0x602718)
        }
        for (const y of [-1.2, -1.73]) {
          b.block(V(0, y, k * 2.07), 6.42, 0.075, 0.085, 0x8c3624)
          b.block(V(k * 3.06, y, 0), 0.085, 0.075, 4.14, 0x8c3624)
        }
        for (let j = -11; j <= 11; j++) {
          const z = j * 0.172
          if (j % 6 === 0) {
            b.block(V(k * 3.06, -1.52, z), 0.114, 0.93, 0.114, 0x722916)
            b.block(V(k * 3.06, -1.055, z), 0.138, 0.063, 0.138, 0xca8a42)
          } else b.block(V(k * 3.06, -1.51, z), 0.037, 0.6, 0.037, 0x602718)
        }
      }
    }
    if (i === 6) {
      bridge(b, pathPoint, -13, 10, 1.63, 108)
      rock(g, -7.2, -15, -10, 4, 9.6, 5)
      rock(g, 9, -19, 14, 6, 11, 5)
    }
    b.finish()
  }
  const walk = traveller(groups[6], ink, pathPoint)
  const animate = drama(scene, groups, ink, rnd)
  const u = ink.uniforms
  function draw(t, camera, yaw, pitch, xr) {
    rehearsal.reset()
    const name = stage(t, camera, yaw, pitch, xr)
    groups.forEach((g, i) => {
      g.visible = chapterSets[i].includes(name)
    })
    torrent.position.y = name === 'falls' ? -9 : -15
    if (name === 'stairs') {
      groups[6].visible = t > 42.78 && xr
      // In the headset the stairs remain fixed while the viewer looks upward.
      groups[6].position.y = xr ? 0 : camera.position.y
    } else groups[6].position.y = 0
    const night = fade(t, 61, 71) - fade(t, 119, 128)
    const dusk =
      0.72 * (1 - fade(t, 11, 20)) + 0.9 * (fade(t, 47, 50) - fade(t, 51, 54)) + 0.91 * fade(t, 150, 161)
    const storm = 0.81 * (fade(t, 123, 132) - fade(t, 146, 155))
    sky.position.copy(camera.position)
    u.sun.value.set(0.18, 0.08, -1).normalize()
    u.clock.value = t
    u.dusk.value = dusk
    u.night.value = night
    u.storm.value = storm
    u.level.value = -13
    u.flash.value = [40.3, 133.2, 136.8, 137.1].reduce(
      (s, x) => s + 0.44 * Math.exp(-(((t - x) * 11) ** 2)),
      0,
    )
    // The panorama is opaque except near the poles. Skip the distant land
    // unless this view reaches that far.
    const reach = Math.abs(camera.rotation.x) + (camera.fov * PI) / 360
    land.visible = xr || name === 'stairs' || reach > stage.reach(t)
    if (land.visible) {
      for (const [i, { c, x }] of cloudBanks.entries()) {
        c.position.x = x + sin(t * 0.059 + x) * 8
        c.updateMatrix()
        banks.setMatrixAt(i, c.matrix)
      }
      banks.instanceMatrix.needsUpdate = true
    }
    walk(t, name)
    animate(t, name)
    rehearsal.next()
  }
  async function refine() {
    await ink.refine()
    await renderer.compileAsync(scene, new T.PerspectiveCamera())
    for (const object of scene.children) if (!object.isLight) rehearsal.add(object)
  }
  return { draw, version: () => u.version.value, refine, ready: stage.ready, load: stage.load, index: stage.index }
}
