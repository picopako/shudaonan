import * as T from 'three'
import { drawTexture } from './loading.js'
const { PI, cos, sin, abs, min } = Math
const smooth = T.MathUtils.smoothstep

// Scenes whose rear panorama aligns better with front edges when mirrored horizontally.
const flipRear = new Set(['dawn', 'river', 'birds', 'moonlight', 'gate', 'city', 'gibbon'])

async function terrain(loader, name, anisotropy) {
  const url = './art/' + name
  const [map, depth] = await Promise.all([
    loader.loadAsync(url + '.webp'),
    loader.data(url + '.depth', 193 * 121),
  ])
  map.anisotropy = anisotropy
  function relief(u, v) {
    const x = Math.min(191.9999, Math.max(0, u * 192)),
      y = Math.min(119.9999, Math.max(0, (1 - v) * 120))
    const i = Math.floor(x) + 193 * Math.floor(y)
    const tx = x % 1,
      ty = y % 1
    return (
      ((1 - ty) * (depth[i] * (1 - tx) + depth[i + 1] * tx) +
        ty * (depth[i + 193] * (1 - tx) + depth[i + 194] * tx)) /
      255
    )
  }
  return { map, relief }
}

// Measure upper-sky and lower-terrain average RGB so the rear panorama
// inherits the front scene's lighting temperature and atmospheric mist.
function bandStats(map) {
  const w = 32,
    h = 16
  const cvs = document.createElement('canvas')
  cvs.width = w
  cvs.height = h
  const ctx = cvs.getContext('2d')
  drawTexture(ctx, map, w, h)
  const d = ctx.getImageData(0, 0, w, h).data
  const mean = (y0, y1) => {
    let r = 0,
      g = 0,
      b = 0,
      count = 0
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        r += d[i]
        g += d[i + 1]
        b += d[i + 2]
        count++
      }
    const n = count * 255
    return [r / n, g / n, b / n]
  }
  return { sky: mean(0, 6), ground: mean(6, 16), mid: mean(4, 11) }
}

function harmonize(front, rear) {
  const f = bandStats(front)
  const r = bandStats(rear)
  const gain = (a, b, strength) =>
    new T.Vector3(
      ...[0, 1, 2].map((i) => {
        const ratio = (a[i] + 0.08) / (b[i] + 0.08)
        return T.MathUtils.clamp(1 + (ratio - 1) * strength, 0.72, 1.38)
      }),
    )
  const bias = (a, b, g, strength) =>
    new T.Vector3(
      ...[0, 1, 2].map((i) => T.MathUtils.clamp((a[i] - b[i] * g.getComponent(i)) * strength, -0.14, 0.14)),
    )
  const skyGain = gain(f.sky, r.sky, 0.65)
  const skyBias = bias(f.sky, r.sky, skyGain, 0.45)
  const groundGain = gain(f.ground, r.ground, 0.55)
  const groundBias = bias(f.ground, r.ground, groundGain, 0.35)
  // Soft atmospheric mist color sampled from the mid-horizon of the front scene.
  const seamMist = new T.Vector3(
    f.mid[0] * 0.72 + f.sky[0] * 0.28,
    f.mid[1] * 0.72 + f.sky[1] * 0.28,
    f.mid[2] * 0.72 + f.sky[2] * 0.28,
  )
  return { skyGain, skyBias, groundGain, groundBias, seamMist }
}

// A closed ring with a single elevation at each azimuth. Both slopes of
// the valley share these vertices even during the 24 metre ascent.
export async function horizon(loader, name, back, anisotropy) {
  const [front, rear] = await Promise.all([
    terrain(loader, { dragons: 'skyfire', birds: 'grove' }[name] || name, anisotropy),
    terrain(loader, back, anisotropy),
  ])
  const tone = harmonize(front.map, rear.map)
  const mirrored = flipRear.has(name)
  const stairs = name === 'stairs'
  const offset =
    { moonlight: -0.086, dawn: -0.073, dragons: -0.058, river: 0.038, tiger: -0.017, shu: 0.02 }[name] || 0
  const w = stairs ? 2.94 : 2.51,
    h = (w * front.map.image.height) / front.map.image.width
  const wide = ['moonlight', 'dawn', 'west', 'city'].includes(name)
  const n = 192,
    m = 72
  const geo = new T.PlaneGeometry(1, 1, n, m)
  const { position: pos, uv } = geo.attributes
  const ret = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  geo.setAttribute('opposite', ret)
  geo.deleteAttribute('normal')
  for (let i = 0; i < pos.count; i++) {
    const angle = pos.getX(i) * 2 * PI,
      a = abs(angle),
      t = pos.getY(i) * 2
    const side = Math.sign(angle)
    // A continuous horizon. The outermost strip rolls up to meet the zenith.
    const phi = t * (0.74 + 0.56 * t ** 6)
    const k =
      1.13 + 0.095 * sin(4 * phi + side * 0.72) + 0.042 * sin(10 * phi + side * 0.32) + 0.02 * sin(21 * phi)
    const blend = smooth(a, k - 0.46, k + 0.46)
    const lon = min(a, 1.68)
    let u = 0.5 + side * (lon * (stairs ? 0.398 : 0.382) - 0.024 * lon ** 3)
    if (a >= 1.68) u = side > 0 ? 0.998 : 0.002
    if (wide) {
      const edge = Math.max(0, lon - 0.66)
      u = 0.5 + side * (0.385 * lon - 0.135 * edge * edge)
    }
    // One vertical scale across each latitude keeps cloud banks level.
    // Move the horizon only gradually with longitude, anchoring both poles.
    const latitude = t * 0.495
    const centre = T.MathUtils.clamp(1.41 / h, 0.82, 1.06)
    const lift = (latitude * (centre - 1) - offset) * (1 - t * t) * (1 - smooth(a, 0.31, 1.57))
    const skyLift = (1 - t * t) * (0.145 * t - offset) * (1 - smooth(a, 0.56, 1.82))
    let v = 0.5 + (stairs ? t * 0.498 : latitude + (wide ? skyLift : lift))
    if (name === 'moonlight') {
      const projected = Math.tan(phi) / cos(min(lon, 0.67)) / h - offset
      const bounded = T.MathUtils.clamp(projected, -0.462, 0.468)
      const focus = 1 - smooth(a, 0.66, 1.17)
      v = T.MathUtils.lerp(v, 0.5 + bounded + 0.046 * Math.tanh((projected - bounded) / 0.046), focus)
      const arc = Math.max(0, lon - 0.607)
      u = 0.5 + side * (Math.tan(min(lon, 0.607)) / w + 0.382 * arc - 0.158 * arc * arc)
    }
    const f = a - PI
    let bx = 0.5 + side * (f * 0.268 - 0.0102 * f ** 3)
    if (mirrored) bx = 1 - bx
    const by = 0.5 + (stairs ? 0.498 * t : t * 0.495)
    u = T.MathUtils.clamp(u, 0.002, 0.998)
    v = T.MathUtils.clamp(v, 0.002, 0.998)
    bx = T.MathUtils.clamp(bx, 0.002, 0.998)
    const byClamped = T.MathUtils.clamp(by, 0.002, 0.998)
    const near = front.relief(u, v) * (1 - blend) + rear.relief(bx, byClamped) * blend
    const distance = stairs ? 26 - 6.5 * near : 1 / (0.023 + 0.049 * near)
    const r = stairs ? distance : distance * cos(phi)
    pos.setXYZ(i, r * sin(angle), stairs ? t * 22 * h * 0.498 : distance * sin(phi), -r * cos(angle))
    uv.setXY(i, u, v)
    ret.setXYZ(i, bx, byClamped, a - k)
  }
  // Only the rows near the poles fade into the sky. The rest is opaque and can
  // hide whatever stands behind it before that is shaded.
  const solid = [],
    fade = []
  let reach = 2
  const grid = geo.index.array
  for (let i = 0; i < grid.length; i += 3) {
    const face = [grid[i], grid[i + 1], grid[i + 2]]
    const clear = face.every((j) => abs(uv.getY(j) - 0.5) < 0.412 && abs(ret.getY(j) - 0.5) < 0.412)
    ;(clear ? solid : fade).push(...face)
    if (clear) continue
    for (const j of face) reach = min(reach, abs(Math.atan2(pos.getY(j), Math.hypot(pos.getX(j), pos.getZ(j)))))
  }
  geo.setIndex([...solid, ...fade])
  geo.addGroup(0, solid.length, 0)
  geo.addGroup(solid.length, fade.length, 1)
  // Elevation at which the first translucent row begins, less the eye's travel.
  geo.userData.reach = reach - 0.05
  geo.computeBoundingSphere()
  return { geo, map: front.map, farMap: rear.map, tone }
}

// Carry the broad light gradient across the saddle, harmonize rear lighting to
// match the front atmosphere, and veil the transition with soft mountain mist.
export const horizonColour = `
    vec2 rear=backUV.xy;
    float ridge=backUV.z;
    float band=smoothstep(-.48,.48,ridge);
    float skyBand=smoothstep(.42,.74,rear.y);
    vec3 rearGain=mix(rearGroundGain,rearSkyGain,skyBand);
    vec3 rearBias=mix(rearGroundBias,rearSkyBias,skyBand);
    vec3 art;
    float seamVeil=0.;
    if(abs(ridge)<.54){
      vec2 sceneUV=vec2(abs(st.x-.5),st.y);
      float drift=wash(sceneUV*vec2(16.,9.)+vec2(clock*.012,0.));
      float cut=ridge+.14*(drift-.5)+.04*(noise(sceneUV*vec2(48.,28.))-.5);
      vec3 daylight=textureLod(painting,st,7.).rgb;
      vec3 duskLight=clamp(textureLod(returnView,rear,7.).rgb*rearGain+rearBias,0.,1.2);
      vec3 rockA=textureLod(painting,st,4.).rgb;
      vec3 rockB=clamp(textureLod(returnView,rear,4.).rgb*rearGain+rearBias,0.,1.2);
      vec3 fineA=texture2D(painting,st).rgb-rockA;
      vec3 fineB=clamp(texture2D(returnView,rear).rgb*rearGain+rearBias,0.,1.2)-rockB;
      art=mix(daylight,duskLight,band)+mix(rockA-daylight,rockB-duskLight,smoothstep(-.26,.26,cut))
        +mix(fineA,fineB,smoothstep(-.11,.11,cut));
      // Soft Chinese-landscape mountain mist along the saddle hides structural discontinuities.
      float saddle=exp(-pow(cut/.17,2.));
      float mistBand=smoothstep(.04,.24,st.y)*(1.-smoothstep(.76,.96,st.y));
      seamVeil=saddle*(.22+.36*drift)*(.55+.45*mistBand);
      art=mix(art,seamMist*(.92+.14*drift),seamVeil);
    }else{
      if(ridge>0.){
        art=clamp(texture2D(returnView,rear).rgb*rearGain+rearBias,0.,1.2);
      }else{
        art=texture2D(painting,st).rgb;
      }
    }
    vec2 localUV=mix(st,rear,step(0.,ridge));
    #ifdef FINE
      // A painting pixel covers two or three screen pixels here. Restore the
      // edges lost to magnification, then let ink settle into silk fibres.
      // Skies and highlights carry little ink and stay smooth.
      float whole=smoothstep(.12,.34,abs(ridge));
      vec3 soft=ridge>0.?clamp(textureLod(returnView,rear,1.7).rgb*rearGain+rearBias,0.,1.2):textureLod(painting,st,1.7).rgb;
      art+=whole*clamp((art-soft)*.4,-.06,.06);
      float ink=1.-smoothstep(.25,.85,dot(art,vec3(.2126,.7152,.0722)));
      float fibre=noise(localUV*vec2(3100.,1100.))*.5+noise(localUV.yx*vec2(2300.,900.)+7.)*.5-.5;
      art*=1.+whole*ink*fibre*.13;
    #endif
    float cap=mix(abs(st.y-.5),abs(rear.y-.5),band);
    alpha=1.-smoothstep(.422,.486,cap+.015*(wash(localUV*24.)-.5));
    #ifdef MOON
      if(ridge<-.08 && st.y>.90){
        art=mix(art,vec3(.035,.066,.135)+.04*wash(st*36.),smoothstep(.94,.992,st.y));
        alpha=mix(alpha,1.-smoothstep(.48,.88,normalize(p).y),1.-smoothstep(.28,.46,abs(st.x-.5)));
      }
    #endif
    if(alpha<.004) discard;
    col=art*grade+flash*.68;
`
