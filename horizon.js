import * as T from 'three'
const { PI, cos, sin, abs, min } = Math
const smooth = T.MathUtils.smoothstep

async function terrain(loader, name) {
  const url = './art/' + name
  async function elevation() {
    const response = await fetch(url + '.depth')
    if (!response.ok) throw Error('山体加载失败 ' + name)
    const data = new Uint8Array(await response.arrayBuffer())
    if (data.length !== 193 * 121) throw Error('地形数据错误 ' + name)
    return data
  }
  const [map, depth] = await Promise.all([
    loader.loadAsync(url + '.webp').catch(() => loader.loadAsync(url + '.webp')),
    elevation().catch(elevation),
  ])
  map.anisotropy = 2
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

// A closed ring with a single elevation at each azimuth. Both slopes of
// the valley share these vertices even during the 24 metre ascent.
export async function horizon(loader, name, back) {
  const [front, rear] = await Promise.all([
    terrain(loader, { dragons: 'skyfire', birds: 'grove' }[name] || name),
    terrain(loader, back),
  ])
  const stairs = name === 'stairs'
  const offset =
    { moonlight: -0.086, dawn: -0.073, dragons: -0.058, river: 0.038, tiger: -0.017, shu: 0.02 }[name] || 0
  const w = stairs ? 2.94 : 2.51,
    h = (w * front.map.image.height) / front.map.image.width
  const wide = ['moonlight', 'dawn', 'west'].includes(name)
  const n = 384,
    m = 126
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
    const phi = t * (0.74 + 0.58 * t ** 6)
    const k =
      1.13 + 0.099 * sin(5 * phi + side * 0.72) + 0.048 * sin(12 * phi + side * 0.32) + 0.025 * sin(27 * phi)
    const blend = smooth(a, k - 0.35, k + 0.35)
    const lon = min(a, 1.68)
    let u = 0.5 + side * (lon * (stairs ? 0.405 : 0.392) - 0.0365 * lon ** 3)
    if (a >= 1.68) u = side > 0 ? 1 : 0
    if (wide) {
      const edge = Math.max(0, lon - 0.62)
      u = 0.5 + side * (0.397 * lon - 0.156 * edge * edge)
    }
    // One vertical scale across each latitude keeps cloud banks level.
    // Move the horizon only gradually with longitude, anchoring both poles.
    const latitude = t * 0.515
    const centre = T.MathUtils.clamp(1.41 / h, 0.79, 1.08)
    const lift = (latitude * (centre - 1) - offset) * (1 - t * t) * (1 - smooth(a, 0.31, 1.57))
    const skyLift = (1 - t * t) * (0.189 * t - offset) * (1 - smooth(a, 0.56, 1.82))
    let v = 0.5 + (stairs ? t * 0.524 : latitude + (wide ? skyLift : lift))
    if (name === 'moonlight') {
      const projected = Math.tan(phi) / cos(min(lon, 0.67)) / h - offset
      const bounded = T.MathUtils.clamp(projected, -0.462, 0.472)
      const focus = 1 - smooth(a, 0.66, 1.17)
      v = T.MathUtils.lerp(v, 0.5 + bounded + 0.054 * Math.tanh((projected - bounded) / 0.054), focus)
      const arc = Math.max(0, lon - 0.607)
      u = 0.5 + side * (Math.tan(min(lon, 0.607)) / w + 0.391 * arc - 0.171 * arc * arc)
    }
    const f = a - PI
    const bx =
      0.5 + side * (f * 0.268 - 0.0102 * f ** 3) + (name === 'gate' ? 0.079 * smooth(a, 1.28, 2.95) : 0)
    const by = 0.5 + (stairs ? 0.524 * t : t * 0.515)
    const near = front.relief(u, v) * (1 - blend) + rear.relief(bx, by) * blend
    const distance = stairs ? 26 - 7 * near : 1 / (0.019 + 0.066 * near)
    const r = stairs ? distance : distance * cos(phi)
    pos.setXYZ(i, r * sin(angle), stairs ? t * 22 * h * 0.524 : distance * sin(phi), -r * cos(angle))
    uv.setXY(i, u, v)
    ret.setXYZ(i, bx, by, a - k)
  }
  geo.computeBoundingSphere()
  return { geo, map: front.map, farMap: rear.map }
}

// Carry the broad light gradient across the saddle. Restore fine surface
// detail along a much narrower ridge so there are no translucent double images.
export const horizonColour = `
    vec2 rear=backUV.xy;
    float ridge=backUV.z;
    float band=smoothstep(-.43,.43,ridge);
    vec3 art;
    if(abs(ridge)<.48){
      vec2 sceneUV=vec2(abs(st.x-.5),st.y);
      float cut=ridge+.086*(wash(sceneUV*vec2(46.,25.))-.5);
      vec3 daylight=textureLod(painting,st,7.).rgb;
      vec3 duskLight=textureLod(returnView,rear,7.).rgb;
      vec3 rockA=textureLod(painting,st,4.).rgb;
      vec3 rockB=textureLod(returnView,rear,4.).rgb;
      vec3 fineA=texture2D(painting,st).rgb-rockA;
      vec3 fineB=texture2D(returnView,rear).rgb-rockB;
      art=mix(daylight,duskLight,band)+mix(rockA-daylight,rockB-duskLight,smoothstep(-.14,.14,cut))
        +mix(fineA,fineB,smoothstep(-.024,.024,cut));
    }else art=ridge>0.?texture2D(returnView,rear).rgb:texture2D(painting,st).rgb;
    vec2 localUV=mix(st,rear,step(0.,ridge));
    float cap=mix(abs(st.y-.5),abs(rear.y-.5),band);
    alpha=1.-smoothstep(.453,.499,cap+.013*(wash(localUV*27.)-.5));
    #ifdef MOON
      if(ridge<-.08 && st.y>.91){
        art=mix(art,vec3(.035,.066,.135)+.045*wash(st*45.),smoothstep(.963,.998,st.y));
        alpha=mix(alpha,1.-smoothstep(.5,.92,normalize(p).y),1.-smoothstep(.28,.46,abs(st.x-.5)));
      }
    #endif
    if(alpha<.004) discard;
    col=art*grade+flash*.68;
`
