import { batch } from './loading.js'
import * as T from 'three'
import { mountainPass } from './pass.js'
import { processions } from './processions.js'
import { horizon, horizonColour } from './horizon.js'
import { V } from './sets.js'
const { sin, cos, PI } = Math
const ramp = (t, a, b) => T.MathUtils.smoothstep(t, a, b)

// Each entry specifies the principal view and its reverse panorama.
// Both eyes see the same closed surface around the observer.
const cues = [
  [0, 'dawn', 'firstLight'],
  [15.87, 'shu', 'sanctuary'],
  [23, 'barrier', 'snow'],
  [31, 'birdpass', 'summit'],
  [38.75, 'stairs', 'climb'],
  [48, 'dragons', 'sunroad'],
  [52.1, 'river', 'ravine'],
  [57, 'birdpass', 'summit'],
  [60.8, 'gibbon', 'thousand'],
  [65, 'qingni', 'switchback'],
  [73, 'stars', 'cosmos'],
  [82, 'homeward', 'longing'],
  [93, 'birds', 'forest'],
  [101, 'moonlight', 'nightfall'],
  [110, 'homeward', 'longing'],
  [124, 'pine', 'overhang'],
  [132, 'falls', 'rapids'],
  [145, 'river', 'ravine'],
  [152, 'gate', 'pass'],
  [169, 'tiger', 'tangle'],
  [179, 'city', 'lanterns'],
  [188, 'west', 'scarlet'],
]
async function topography(ink, loader, name, reverse, quality) {
  const { geo, map, farMap, tone } = await horizon(loader, name, reverse, quality.anisotropy)
  const mat = ink.paint(
    horizonColour +
      `
    // Advect only bright water/spray regions smoothly; keep rocks, banks and pines stationary.
    #ifdef FOAM
      float wet=smoothstep(.035,.16,art.b-art.r)*smoothstep(.30,.62,art.b)*(1.-smoothstep(.04,.15,art.g-art.b));
      vec2 flow=vec2(.008*sin(localUV.y*12.+localUV.x*3.+.35*clock),.015);
      #ifdef CASCADE
        float whiteWater=smoothstep(.60,.88,art.r)*smoothstep(.64,.90,art.g)*smoothstep(.64,.90,art.b);
        float spray=whiteWater*smoothstep(.20,.50,localUV.y)*(1.-smoothstep(.88,.98,localUV.y));
        wet=max(wet,spray);
        flow=mix(flow,vec2(.002*sin(localUV.x*26.),.038),spray);
      #endif
      wet*=(1.-seamVeil);
      flow*=.7+.45*noise(localUV*28.);
      float phase=fract(clock*.62+noise(localUV*7.)*.2);
      vec3 a1=sampleView(ridge,localUV+flow*(phase-.5)).rgb;
      vec3 a2=sampleView(ridge,localUV+flow*(fract(phase+.5)-.5)).rgb;
      vec3 foam=mix(a2,a1,1.-abs(phase*2.-1.));
      vec2 wave=localUV*vec2(110.,72.)+flow*clock*vec2(12.,58.);
      col+=wet*((foam-art)*.55+vec3(.82,.94,1.)*(smoothstep(.56,.84,wash(wave))*.16-.02));
    #endif
    #ifdef LIGHTS
      float flame=smoothstep(.30,.75,art.r-art.b)*smoothstep(.58,.94,art.r)*(1.-smoothstep(.52,.78,localUV.y));
      float glow=.55+.28*sin(clock*1.9+localUV.x*97.+localUV.y*41.)+.17*noise(floor(localUV*vec2(96.,48.))+vec2(0.,clock*1.2));
      col+=vec3(1.,.55,.16)*flame*glow*.38*(1.-seamVeil);
    #endif
    #ifdef CANAL
      float canalX=ridge>0.?.471:.714;
      float ripple=sin(localUV.y*280.+1.4*clock+wash(localUV*vec2(24.,82.)-clock*.45)*4.5);
      float waterTone=smoothstep(.24,.58,art.r+art.g*.5)*(1.-smoothstep(.46,.72,art.g-art.b+.3));
      float lake=(1.-smoothstep(.04,.095,abs(localUV.x-canalX)))*(1.-smoothstep(.24,.44,localUV.y))*waterTone*(1.-seamVeil);
      col+=lake*vec3(.98,.78,.46)*(.035+.045*ripple);
    #endif
    #ifdef STARS
      col+=vec3(1.,.86,.64)*smoothstep(.64,.94,art.r)*smoothstep(.48,.74,localUV.y)*(.22*sin(clock*1.4+210.*localUV.x))*(1.-seamVeil);
    #endif
  `,
    {
      transparent: true,
      depthWrite: true,
      forceSinglePass: true,
      defines: {
        ...(quality.fine ? { FINE: 1 } : {}),
        ...(name === 'moonlight' ? { MOON: 1 } : {}),
        ...(['city', 'lanterns'].includes(name) ? { CANAL: 1 } : {}),
        ...(['stars', 'cosmos', 'nightfall'].includes(name) ? { STARS: 1 } : {}),

        ...(['river', 'falls', 'rapids', 'ravine'].includes(name) ? { FOAM: 1 } : {}),
        ...(['falls', 'rapids'].includes(name) ? { CASCADE: 1 } : {}),
        ...(['city', 'pass', 'lanterns', 'gate', 'qingni', 'switchback'].includes(name) ? { LIGHTS: 1 } : {}),
      },
    },
    'backUV=opposite;',
  )
  mat.uniforms = {
    ...ink.uniforms,
    painting: { value: map },
    returnView: { value: farMap },
    grade: { value: new T.Vector3(1, 1, 1) },
    rearSkyGain: { value: tone.skyGain },
    rearSkyBias: { value: tone.skyBias },
    rearGroundGain: { value: tone.groundGain },
    rearGroundBias: { value: tone.groundBias },
    seamMist: { value: tone.seamMist },
  }
  mat.vertexShader = 'attribute vec3 opposite; varying vec3 backUV;\n' + mat.vertexShader
  mat.fragmentShader =
    `uniform sampler2D painting,returnView;uniform vec3 grade,rearSkyGain,rearSkyBias,rearGroundGain,rearGroundBias,seamMist; varying vec3 backUV;
    vec4 sampleView(float r,vec2 uv){return r>0.?texture2D(returnView,uv):texture2D(painting,uv);}
  ` + mat.fragmentShader
  // Same program for both halves: three keys programs on blending as well.
  const wall = new T.ShaderMaterial().copy(mat)
  wall.uniforms = mat.uniforms
  wall.transparent = false
  wall.blending = T.NoBlending
  const mesh = new T.Mesh(geo, [wall, mat])
  mesh.userData.uniforms = mat.uniforms
  mesh.visible = false
  return mesh
}

// Upload textures and link shaders while the previous scene is still playing.
// Spread the uploads so that none of them shares a frame with another.
async function warm(renderer, scene, objects) {
  const textures = new Set()
  for (const object of objects)
    object.traverse((o) => {
      for (const m of [o.material || []].flat())
        for (const { value } of Object.values(m.uniforms || {})) if (value?.isTexture) textures.add(value)
    })
  for (const map of textures) {
    if (!map.image?.width || renderer.properties.has(map)) continue
    renderer.initTexture(map)
    await new Promise((done) => setTimeout(done, 12))
  }
  const camera = new T.PerspectiveCamera()
  await Promise.all(objects.map((o) => renderer.compileAsync(o, camera, scene)))
}

export async function theatre(scene, ink, rnd, opening, first, renderer, quality, rehearse) {
  const maps = new Map()
  const requests = new Map()
  const effects = new Map()
  const indexAt = (t) => cues.findLastIndex((c) => c[0] <= t)
  async function build(name, rear, loader) {
    // Build the extra actors only in the three scenes that use them.
    const group = new T.Group()
    let effect
    if (!effects.has(name)) {
      if (name === 'stairs') effect = mountainPass(group, ink, rnd, loader)
      if (name === 'dragons' || name === 'city') effect = processions(group, ink, loader, rnd, name)
    }
    const [mesh, animate] = await Promise.all([topography(ink, loader, name, rear, quality), effect])
    await warm(renderer, scene, animate ? [mesh, group] : [mesh])
    if (animate) {
      group.visible = false
      scene.add(group)
      effects.set(name, { group, animate })
    }
    maps.set(name, mesh)
    scene.add(mesh)
    rehearse(mesh)
    if (animate) rehearse(group)
  }
  function load(index, loader = batch()) {
    // A seek supersedes any distant prefetch. Remove the old job first
    // so an immediate seek back can create a fresh request.
    for (const [id, job] of requests) {
      if (id === cues[index][1]) continue
      requests.delete(id)
      job.cancel()
    }
    const [, name, rear] = cues[index]
    if (!requests.has(name)) {
      const promise = build(name, rear, loader).finally(() => {
        if (requests.get(name)?.promise === promise) requests.delete(name)
      })
      requests.set(name, { promise, progress: loader.progress, cancel: loader.cancel })
    }
    return requests.get(name)
  }
  await load(indexAt(opening), first).promise
  const sparks = new T.BufferGeometry(),
    locations = []
  for (let i = 0; i < 900; i++) locations.push((rnd() - 0.5) * 44, rnd() * 22 - 10, 18 - rnd() * 36)
  sparks.setAttribute('position', new T.Float32BufferAttribute(locations, 3))
  const dust = new T.Points(
    sparks,
    ink.paint(
      `col=vec3(1.,.84,.47);alpha=pow(max(0.,1.-2.*length(gl_PointCoord-.5)),1.65)*(.64+.36*sin(3.7*clock+p.x));`,
      { transparent: true, depthWrite: false, blending: T.AdditiveBlending },
      `v.x+=sin(position.z+clock*1.3)*.38;v.y+=.74*sin(position.x+clock*.92);gl_PointSize=clamp(47./length(v),2.,10.);`,
    ),
  )
  scene.add(dust)
  const leaf = new T.OctahedronGeometry(0.1, 0)
  const leaves = new T.InstancedMesh(leaf, new T.MeshStandardMaterial({ color: 0xb52c12 }), 165)
  leaves.frustumCulled = false
  scene.add(leaves)
  const dummy = new T.Object3D()
  const cloud = new T.PlaneGeometry()
  const drift = new T.InstancedMesh(cloud, ink.cloud, 29)
  drift.frustumCulled = false
  scene.add(drift)
  const wisps = Array.from({ length: 29 }, (_, j) => {
    const m = new T.Object3D()
    const angle = j * 2.4
    m.position.set(sin(angle) * 11, 0, -cos(angle) * (10 + rnd() * 4))
    m.userData.x = m.position.x
    m.scale.set(8 + rnd() * 12, 2 + rnd() * 3, 1)
    m.rotation.y = -angle
    return m
  })
  const u = ink.uniforms
  let previous
  function render(t, camera, yaw, pitch, xr) {
    const index = indexAt(t)
    const [start, name] = cues[index],
      end = cues[index + 1]?.[0] ?? 204
    const a = (t - start) / (end - start)
    const q = ramp(a, 0, 1)
    const view = maps.get(name)
    if (previous !== index) {
      for (const [id, mesh] of maps) {
        mesh.visible = mesh === view
        if (!mesh.visible && maps.size > 4 && id !== cues[index + 1]?.[1]) {
          scene.remove(mesh)
          mesh.userData.uniforms.painting.value.dispose()
          mesh.userData.uniforms.returnView.value.dispose()
          mesh.geometry.dispose()
          for (const m of mesh.material) m.dispose()
          maps.delete(id)
        }
      }
      for (const [id, effect] of effects) effect.group.visible = id === name
      view.renderOrder = -3
      view.userData.uniforms.grade.value.set(1, 1, 1)
      previous = index
      // Only look one cue ahead. A failed prefetch must not block this scene.
      const next = cues[index + 1]
      if (next && !requests.size && !maps.has(next[1])) {
        load(index + 1).promise.catch((err) => {
          if (err.name !== 'AbortError') console.warn(err)
        })
      }
    }
    effects.get(name)?.animate(t, true)
    const eye = camera.position
    eye.set(0.18 * sin(PI * a), 0, 0.48 - q * 0.96)
    let tilt = 0,
      turn = 0
    if (name === 'dawn') {
      tilt = -0.02 + 0.036 * q
      turn = 0.004 - 0.068 * q
    }
    if (name === 'barrier') tilt = 0.042 - 0.096 * q
    if (name === 'stairs') {
      const lift = ramp(t, 42.5, 48)
      const tremor = xr ? 0 : 0.018 * sin(t * 28) * (ramp(t, 39.6, 40.3) - ramp(t, 41, 42))
      eye.set(
        tremor,
        (xr ? 1.5 : 18) * lift + tremor * cos(t * 17),
        0.52 - 0.42 * ramp(t, 39, 41.9) - 0.86 * lift,
      )
      tilt = 0.18 * lift
      view.position.set(0, xr ? 8 : 15, 0)
    }
    if (name === 'dragons') {
      turn = 0.074 * (q - 0.5)
      tilt = 0.071
    }
    if (name === 'river') {
      tilt = 0.094 - 0.22 * q
    }
    if (name === 'gibbon') {
      turn = -0.121 * q
      tilt = 0.083
    }
    if (name === 'qingni') {
      tilt = 0.056 - 0.174 * q
      turn = 0.05 - 0.135 * q
    }
    if (name === 'stars') tilt = 0.145 * sin(PI * a)
    if (name === 'homeward') {
      turn = -0.13 * q
      tilt = t < 93 ? -0.068 : 0.11 - 0.21 * q
    }
    if (name === 'birds') turn = 0.22 * (0.5 - q)
    if (name === 'moonlight') {
      turn = 0.087 - 0.108 * q
      tilt = 0.025
    }
    if (name === 'pine') tilt = 0.13 * q
    if (name === 'falls') {
      turn = 0.168 - 0.251 * q
      tilt = 0.094 - 0.203 * q
    }
    if (name === 'gate') {
      turn = -0.151 * ramp(t, 153, 159)
      tilt = 0.071 - 0.16 * ramp(t, 154, 161)
      view.userData.uniforms.grade.value.set(1, 1, 1).lerp(V(0.61, 0.43, 0.4), ramp(t, 162, 168))
    }
    if (name === 'tiger') turn = 0.194 * cos(PI * ramp(a, 0.08, 0.47)) * (1 - ramp(a, 0.52, 0.88))
    if (name === 'city') tilt = -0.114 * q
    if (name === 'west') {
      turn = -0.085 + 0.128 * q
      tilt = 0.064
    }
    if (['city', 'gate', 'gibbon', 'stars', 'homeward', 'tiger', 'qingni'].includes(name)) eye.z += 0.24
    if (xr) {
      // No forced head rotations, dolly zooms, camera shake or rapid ascents in VR.
      eye.x = 0
      if (name !== 'stairs') eye.z = 0.36 - 0.72 * q
    } else if (camera.aspect < 1) {
      turn += { gibbon: -0.22, gate: -0.19, west: -0.13, moonlight: 0.04, stars: -0.18 }[name] || 0
      if (name === 'stairs' && t < 43) eye.z += 6 * (1 - ramp(t, 41, 43))
    }
    if (name === 'city') eye.z = 0.26 - 0.14 * q
    camera.rotation.set(pitch + (xr ? 0 : tilt), yaw + (xr ? 0 : turn), 0, 'YXZ')
    u.veil.value = Math.max(
      index === 0 ? 0 : 1 - ramp(t, start, start + 0.62),
      end === 204 ? 0 : ramp(t, end - 0.5, end),
    )
    for (const [i, m] of wisps.entries()) {
      m.position.x = m.userData.x + sin(t * 0.07 + 4 * i) * 2.4
      m.position.y = eye.y + (i < 17 ? -7.4 : i % 3 === 0 ? 4.1 : -2.2) + sin(t * 0.16 + i) * 0.38
      m.updateMatrix()
      // The canal scene keeps only the wisps from 17 on.
      if (name !== 'city') drift.setMatrixAt(i, m.matrix)
      else if (i >= 17) drift.setMatrixAt(i - 17, m.matrix)
    }
    drift.count = name === 'city' ? 12 : 29
    drift.instanceMatrix.needsUpdate = true
    dust.visible = [
      'gate',
      'stars',
      'birds',
      'moonlight',
      'city',
      'dragons',
      'shu',
      'stairs',
      'qingni',
    ].includes(name)
    dust.position.set(sin(t * 0.22) * 1.1, cos(t * 0.25) * 0.6 + eye.y, 0)
    leaves.visible = ['tiger', 'gibbon', 'west'].includes(name)
    if (leaves.visible) {
      leaves.count = name === 'tiger' ? 110 : 40
      for (let i = 0; i < leaves.count; i++) {
        const f = t + i * 47.32
        dummy.position.set(((f * 1.25) % 28) - 14, 8 - ((f * 0.95) % 16) + 0.55 * sin(f * 0.9), 9 - ((i * 7.562) % 20))
        dummy.rotation.set(f * 0.85, f * 0.55, f * 0.7)
        dummy.scale.set(0.95, 0.1, 0.48)
        dummy.updateMatrix()
        leaves.setMatrixAt(i, dummy.matrix)
      }
      leaves.instanceMatrix.needsUpdate = true
    }
    return name
  }
  render.index = indexAt
  render.reach = (t) => maps.get(cues[indexAt(t)][1]).geometry.userData.reach
  render.ready = (t) => maps.has(cues[indexAt(t)][1])
  render.load = load
  return render
}
