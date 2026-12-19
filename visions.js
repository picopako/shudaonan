import * as T from 'three'
import { flock } from './flock.js'
const { sin, cos } = Math
const fade = (x, a, b) => T.MathUtils.smoothstep(x, a, b)
export function drama(scene, groups, ink, rnd) {
  const birds = flock(scene)
  const glow = ink.paint('col=vec3(1.,.826,.405);')
  const starGroup = new T.Group()
  groups[2].add(starGroup)
  const stars = [
    [-13, 18],
    [-10, 17],
    [-6, 21],
    [-8, 14],
    [-7, 13],
    [-6, 12],
    [-11, 10],
    [-3, 8],
    [2, 15],
    [5, 17],
    [9, 17],
    [14, 19],
    [3, 11],
    [7, 12],
    [10, 14],
    [15, 14],
  ]
  for (const [x, y] of stars) {
    const star = new T.Mesh(new T.SphereGeometry(0.12 + rnd() * 0.12, 12, 10), glow)
    star.position.set(x, y, 0)
    starGroup.add(star)
  }
  const lines = []
  for (const [i, j] of [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 5],
    [3, 4],
    [4, 5],
    [3, 6],
    [5, 7],
    [8, 9],
    [9, 10],
    [10, 11],
    [8, 12],
    [9, 13],
    [10, 14],
    [11, 15],
    [12, 13],
    [13, 14],
    [14, 15],
  ]) {
    lines.push(...stars[i], 0, ...stars[j], 0)
  }
  const lineGeo = new T.BufferGeometry()
  lineGeo.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  starGroup.add(
    new T.LineSegments(
      lineGeo,
      new T.LineBasicMaterial({ color: 0xffdd93, transparent: true, opacity: 0.48 }),
    ),
  )
  // Each drop wraps independently, well outside the viewing volume.
  const weather = (count, rain) => {
    const positions = [],
      seeds = []
    for (let i = 0; i < count; i++) {
      const x = rnd() * 30 - 15,
        z = rnd() * 30 - 15,
        y = rnd() * 22 - 11,
        speed = 0.6 + rnd() * 0.72
      for (let end = 0; end < (rain ? 2 : 1); end++) {
        positions.push(x, y, z)
        seeds.push(end, speed)
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(seeds, 2))
    const mat = ink.paint(
      rain
        ? 'col=vec3(.84,.96,1.);alpha=(.28-.19*st.x)*smoothstep(1.,5.,length(p-cameraPosition));'
        : 'col=vec3(.86,.96,1.);alpha=.51*(1.-smoothstep(.0,.5,length(gl_PointCoord-.5)))*smoothstep(1.2,3.,length(p-cameraPosition));',
      { transparent: true, depthWrite: false },
      rain
        ? `v.y=mod(position.y-clock*14.*st.y,22.)-11.+st.x*.28*st.y;
       v.x+=.17*v.y+.32*sin(clock+position.z);`
        : `float u=fract(position.y+clock*.59*st.y);
       v.y=-5.9+4.3*sin(u*3.14)*st.y;
       v.x+=u*2.;
       gl_PointSize=clamp(17./length(v),1.,6.);`,
    )
    const obj = rain ? new T.LineSegments(geo, mat) : new T.Points(geo, mat)
    groups[3].add(obj)
    return obj
  }
  weather(1850, false)
  const shower = weather(2600, true)
  return (t, name) => {
    birds(t, name)
    shower.visible = name === 'falls'

    stars.forEach((_, i) => starGroup.children[i].scale.setScalar(0.81 + 0.24 * sin(t * 2.4 + i * 4.1)))
    starGroup.visible = name === 'stars'
    starGroup.scale.setScalar(0.49 + 0.18 * fade(t, 73, 80))
    starGroup.position.set(-2.4, -4.5, -18 + 3 * fade(t, 73, 78))
  }
}
