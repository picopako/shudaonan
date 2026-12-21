import { batch } from './loading.js'
import * as T from 'three'
import { mountainPass } from './pass.js'
import { processions } from './processions.js'
import { horizon, horizonColour } from './horizon.js'
import { V } from './sets.js'
const { sin, cos, PI } = Math
const ramp = (t, a, b) => T.MathUtils.smoothstep(t, a, b)

// Small joint movements in world space, anchored to the painted subjects.
// Coordinates here are in the original artwork, before projection.
const gestures = {
  gate: `
    float mantle=(1.-smoothstep(.007,.065,length((uv-vec2(.684,.443))*vec2(1.,.55))))*smoothstep(.62,.704,uv.x);
    float banner=smoothstep(.89,.975,uv.x)*smoothstep(.49,.61,uv.y)*(1.-smoothstep(.79,.91,uv.y));
    float wind=sin(uv.x*81.-clock*5.3+2.*sin(uv.y*21.+clock*2.3));
    v.y+=.125*wind*(mantle+banner);v.z+=.32*(mantle+banner)*sin(clock*4.-uv.x*48.);
  `,
  gibbon: `
    float reach=(1.-smoothstep(.025,.078,abs(uv.x-.675)))*(1.-smoothstep(.48,.85,uv.y))*smoothstep(.41,.5,uv.y);
    v.x+=reach*.47*sin(clock*2.93); v.z+=reach*.29*cos(clock*2.93);v.y+=reach*.078*cos(clock*5.86);
  `,
  tiger: `
    float chest=1.-smoothstep(.05,.175,length(uv-vec2(.23,.694)));
    v.y+=chest*.072*sin(clock*3.7);v.z+=chest*.118*sin(clock*3.7);
    float neck=1.-smoothstep(.018,.116,length(uv-vec2(.687,.68)));
    v.x+=neck*.19*sin(clock*2.1); v.y+=neck*.122*cos(clock*3.3);
  `,
}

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
async function topography(ink, loader, name, reverse) {
  const { geo, map, farMap } = await horizon(loader, name, reverse)
  const mat = ink.paint(
    horizonColour +
      `
    // Advect the water twice, half a cycle apart. Rock and bank masks stay in place.
    #ifdef FOAM
      float wet=smoothstep(.018,.135,art.g-art.r)*smoothstep(.17,.46,art.b);
      vec2 flow=vec2(.019*sin(localUV.y*18.+localUV.x*4.+.6*clock),.031);
      #ifdef CASCADE
        float spray=smoothstep(.50,.88,art.g)*smoothstep(.25,.56,localUV.y)*(1.-smoothstep(.90,1.,localUV.y));
        wet=max(wet,spray);
        flow=mix(flow,vec2(.004*sin(localUV.x*42.),.095),spray);
      #endif
      flow*=.66+.63*noise(localUV*36.);
      float phase=fract(clock*1.23+noise(localUV*8.)*.23);
      vec3 a1=sampleView(ridge,localUV+flow*(phase-.5)).rgb;
      vec3 a2=sampleView(ridge,localUV+flow*(fract(phase+.5)-.5)).rgb;
      vec3 foam=mix(a2,a1,1.-abs(phase*2.-1.));
      vec2 wave=localUV*vec2(144.,95.)+flow*clock*vec2(19.,100.);
      col+=wet*((foam-art)*.87+vec3(.82,.95,1.)*(smoothstep(.51,.8,wash(wave))*.29-.046));
    #endif
    #ifdef LIGHTS
      float flame=smoothstep(.26,.73,art.r-art.b)*smoothstep(.48,.92,art.r)*(1.-smoothstep(.54,.85,localUV.y));
      float flutter=noise(floor(localUV*vec2(185.,83.))+vec2(0.,clock*5.));
      col+=vec3(1.,.53,.13)*flame*(.18+.72*flutter+.19*sin(clock*4.+localUV.x*321.));
      vec2 smoke=localUV*vec2(53.,11.)+vec2(-clock*.47,-clock*.81);
      float plume=wash(smoke+wash(smoke*.47)*2.);
      col+=vec3(.24,.165,.109)*smoothstep(.53,.78,plume)*(1.-abs(localUV.y-.47)*1.8);
    #endif
    #ifdef CANAL
      float canalX=ridge>0.?.529:.714;
      float ripple=sin(localUV.y*637.+2.2*clock+wash(localUV*vec2(39.,154.)-clock*.82)*7.);
      float lake=(1.-smoothstep(.046,.10,abs(localUV.x-canalX)))*(1.-smoothstep(.29,.48,localUV.y));
      col+=lake*(art.r*.12*ripple+sampleView(ridge,localUV+vec2(.001,.005)*ripple).rgb-art);
    #endif
    #ifdef STARS
      col+=vec3(1.,.83,.59)*smoothstep(.57,.91,art.r)*smoothstep(.46,.72,localUV.y)*(.37*sin(clock*2.2+351.*localUV.x));
    #endif
  `,
    {
      transparent: true,
      depthWrite: true,
      forceSinglePass: true,
      defines: {
        ...(name === 'moonlight' ? { MOON: 1 } : {}),
        ...(['city', 'lanterns'].includes(name) ? { CANAL: 1 } : {}),
        ...(['stars', 'cosmos', 'nightfall'].includes(name) ? { STARS: 1 } : {}),

        ...(['river', 'falls', 'rapids', 'ravine'].includes(name) ? { FOAM: 1 } : {}),
        ...(['falls', 'rapids'].includes(name) ? { CASCADE: 1 } : {}),
        ...(['city', 'pass', 'lanterns', 'gate', 'qingni', 'switchback'].includes(name) ? { LIGHTS: 1 } : {}),
      },
    },
    'backUV=opposite; if(opposite.z<-.1){' + (gestures[name] || '') + '}',
  )
  mat.uniforms = {
    ...ink.uniforms,
    painting: { value: map },
    returnView: { value: farMap },
    grade: { value: new T.Vector3(1, 1, 1) },
  }
  mat.vertexShader = 'attribute vec3 opposite; varying vec3 backUV;\n' + mat.vertexShader
  mat.fragmentShader =
    `uniform sampler2D painting,returnView;uniform vec3 grade; varying vec3 backUV;
    vec4 sampleView(float r,vec2 uv){return r>0.?texture2D(returnView,uv):texture2D(painting,uv);}
  ` + mat.fragmentShader
  const mesh = new T.Mesh(geo, mat)
  mesh.visible = false
  return mesh
}

export async function theatre(scene, ink, rnd, opening, first) {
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
    const [mesh, animate] = await Promise.all([topography(ink, loader, name, rear), effect])
    if (animate) {
      group.visible = false
      scene.add(group)
      effects.set(name, { group, animate })
    }
    maps.set(name, mesh)
    scene.add(mesh)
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
  const wisps = Array.from({ length: 29 }, (_, j) => {
    const m = new T.Mesh(cloud, ink.cloud)
    scene.add(m)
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
        if (mesh.visible && mesh !== view) {
          mesh.material.uniforms.painting.value.dispose()
          mesh.material.uniforms.returnView.value.dispose()
        }
        mesh.visible = mesh === view
        if (!mesh.visible && maps.size > 4 && id !== cues[index + 1]?.[1]) {
          scene.remove(mesh)
          mesh.geometry.dispose()
          mesh.material.dispose()
          maps.delete(id)
        }
      }
      for (const [id, effect] of effects) effect.group.visible = id === name
      view.renderOrder = -3
      view.material.uniforms.grade.value.set(1, 1, 1)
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
    eye.set(0.41 * sin(PI * a), 0, 1 - q * 2.1)
    let tilt = 0,
      turn = 0
    if (name === 'dawn') {
      tilt = -0.028 + 0.049 * q
      turn = 0.005 - 0.105 * q
    }
    if (name === 'barrier') tilt = 0.058 - 0.14 * q
    if (name === 'stairs') {
      const lift = ramp(t, 42.5, 48)
      const tremor = xr ? 0 : 0.051 * sin(t * 54) * (ramp(t, 39.6, 40.3) - ramp(t, 41, 42))
      eye.set(
        tremor,
        (xr ? 1.7 : 24) * lift + tremor * cos(t * 27),
        1 - 0.68 * ramp(t, 39, 41.9) - 1.34 * lift,
      )
      tilt = 0.23 * lift
      view.position.set(0, xr ? 9 : 19, 0)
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
      view.material.uniforms.grade.value.set(1, 1, 1).lerp(V(0.61, 0.43, 0.4), ramp(t, 162, 168))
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
      if (name !== 'stairs') eye.z = 1 - 1.6 * q
    } else if (camera.aspect < 1) {
      turn += { gibbon: -0.22, gate: -0.19, west: -0.13, moonlight: 0.04, stars: -0.18 }[name] || 0
      if (name === 'stairs' && t < 43) eye.z += 6 * (1 - ramp(t, 41, 43))
    }
    if (name === 'city') eye.z = 0.32 - 0.19 * q
    camera.rotation.set(pitch + (xr ? 0 : tilt), yaw + (xr ? 0 : turn), 0, 'YXZ')
    u.veil.value = Math.max(
      index === 0 ? 0 : 1 - ramp(t, start, start + 0.36),
      end === 204 ? 0 : ramp(t, end - 0.39, end),
    )
    for (const [i, m] of wisps.entries()) {
      m.position.x = m.userData.x + sin(t * 0.14 + 4 * i) * 4.7
      m.visible = name !== 'city' || i >= 17
      m.position.y = eye.y + (i < 17 ? -7 : i % 3 === 0 ? 3.6 : -1.9) + sin(t * 0.35 + i) * 0.74
    }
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
    dust.position.set(sin(t * 0.41) * 2, cos(t * 0.47) + eye.y, 0)
    leaves.visible = ['tiger', 'gibbon', 'west'].includes(name)
    if (leaves.visible) {
      leaves.count = name === 'tiger' ? 165 : 52
      for (let i = 0; i < leaves.count; i++) {
        const f = t + i * 47.32
        dummy.position.set(((f * 2.2) % 28) - 14, 8 - ((f * 1.62) % 16) + sin(f), 9 - ((i * 7.562) % 20))
        dummy.rotation.set(f * 3, f * 1.71, f * 2.47)
        dummy.scale.set(1, 0.12, 0.51)
        dummy.updateMatrix()
        leaves.setMatrixAt(i, dummy.matrix)
      }
      leaves.instanceMatrix.needsUpdate = true
    }
    return name
  }
  render.index = indexAt
  render.ready = (t) => maps.has(cues[indexAt(t)][1])
  render.load = load
  return render
}
