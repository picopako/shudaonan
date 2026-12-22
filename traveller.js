import * as T from 'three'
import { V } from './sets.js'

const { PI, sin, cos } = Math
export function traveller(parent, ink, path) {
  const root = new T.Group(),
    body = new T.Group()
  parent.add(root)
  root.add(body)
  function piece(g, colour, x, y, z, target = body) {
    const mat = ink.paint(
      `col=mist(vec3(${colour})*(.67+.27*dot(normalize(n),normalize(vec3(-.3,.72,-.6)))+.21*wash(st*32.)));`,
    )
    const mesh = new T.Mesh(g, mat)
    mesh.position.set(x, y, z)
    target.add(mesh)
    return mesh
  }
  const dark = '.105,.088,.081',
    cloth = '.49,.16,.085',
    reed = '.71,.49,.256'
  piece(new T.SphereGeometry(0.127, 18, 13), dark, 0, 0.571, 0.076)
  const hat = piece(
    new T.LatheGeometry(
      [
        [0.001, 0.17],
        [0.083, 0.164],
        [0.265, 0.048],
        [0.368, 0.0],
        [0.352, -0.019],
        [0.08, 0.042],
      ].map((v) => new T.Vector2(...v)),
      36,
    ),
    reed,
    0,
    0.625,
    0.11,
  )
  hat.rotation.x = 0.19
  piece(new T.CylinderGeometry(0.167, 0.232, 0.48, 18), cloth, 0, 0.264, 0)
  piece(new T.CylinderGeometry(0.221, 0.223, 0.064, 18), dark, 0, 0.118, 0)
  piece(new T.CylinderGeometry(0.14, 0.136, 0.52, 16), reed, 0, 0.34, -0.237).rotation.z = PI / 2
  for (const x of [-0.17, 0.17])
    piece(new T.CylinderGeometry(0.148, 0.148, 0.023, 16), dark, x, 0.34, -0.237).rotation.z = PI / 2
  // The cloak is pinned at the shoulders and bellows away from the stride.
  const cloak = new T.Mesh(
    new T.PlaneGeometry(1, 1, 16, 19),
    ink.paint(
      `
    float hem=smoothstep(.011,.036,min(min(st.x,1.-st.x),st.y));
    col=mist(mix(vec3(.72,.41,.105),vec3(.54,.107,.044),hem)*(.82+.18*sin(31.*st.x+st.y*2.)));
  `,
      {},
      `
    float k=1.-uv.y;
    v.x=v.x*(.4+.19*k)+k*k*(.14+.075*sin(clock*1.5+uv.x*2.6));
    v.y=.49-k*.97+.032*k*sin(clock*2.1+uv.x*4.2);
    v.z=-.19-.36*k*k-.024*cos(uv.x*16.+k*2.4+clock*1.7);
  `,
    ),
  )
  body.add(cloak)
  const sleeves = [-1, 1].map((k) =>
    piece(new T.CylinderGeometry(0.086, 0.073, 0.46, 12), cloth, k * 0.212, 0.284, 0.066),
  )
  const staff = piece(new T.CylinderGeometry(0.019, 0.017, 1.41, 10), reed, 0, 0, 0, root)
  const feet = [-1, 1].map((k) => ({
    k,
    shoe: piece(new T.SphereGeometry(1, 12, 8), dark, 0, 0, 0, root),
    thigh: piece(new T.CylinderGeometry(0.092, 0.072, 1, 11), dark, 0, 0, 0, root),
    shin: piece(new T.CylinderGeometry(0.071, 0.046, 1, 11), '.214,.178,.143', 0, 0, 0, root),
  }))
  const up = V(0, 1, 0)
  function segment(mesh, a, b) {
    mesh.position.lerpVectors(a, b, 0.5)
    mesh.scale.y = a.distanceTo(b)
    mesh.quaternion.setFromUnitVectors(up, a.clone().sub(b).normalize())
  }
  return (t, name) => {
    root.visible = ['qingni', 'homeward', 'gibbon'].includes(name)
    if (!root.visible) return
    const start = name === 'qingni' ? 65 : name === 'gibbon' ? 60.8 : t < 93 ? 82 : 110
    const stride = (t - start) * 0.79
    const point = (s) => path(-4.2 - s * 0.51)
    const base = point(stride)
    const angle = Math.atan2(point(stride + 0.1).x - base.x, 0.051)
    const right = V(cos(angle), 0, -sin(angle)),
      forward = V(sin(angle), 0, cos(angle))
    body.position.copy(base).add(V(0, 0.913 + 0.029 * sin(4 * PI * stride), 0))
    body.rotation.set(0.092, angle + 0.077 * sin(2 * PI * stride), 0.038 * cos(2 * PI * stride), 'YXZ')
    for (const [i, { k, shoe, thigh, shin }] of feet.entries()) {
      // A loaded foot stays on one plank until the other foot lands.
      const beat = stride + i * 0.5,
        phase = beat % 1
      const swing = T.MathUtils.smoothstep(phase, 0.52, 1)
      const contact = Math.floor(beat) - i * 0.5 + 0.26 + swing
      const ankle = point(contact).addScaledVector(right, 0.1 * k)
      ankle.y += 0.129 + 0.127 * sin(PI * swing)
      shoe.position.copy(ankle).addScaledVector(forward, 0.043)
      shoe.rotation.set(0.38, angle, 0, 'YXZ')
      shoe.scale.set(0.069, 0.062, 0.134)
      const hip = body.position.clone().addScaledVector(right, 0.098 * k)
      const reach = hip.distanceTo(ankle)
      const knee = hip
        .clone()
        .lerp(ankle, 0.5)
        .addScaledVector(forward, Math.sqrt(Math.max(0.003, 0.436 ** 2 - reach ** 2 * 0.25)))
      segment(thigh, hip, knee)
      segment(shin, knee, ankle)
      sleeves[i].rotation.x = -0.37 + 0.29 * k * cos(2 * PI * stride)
      if (k === 1) {
        staff.position.copy(ankle).addScaledVector(right, 0.234).addScaledVector(forward, 0.196)
        staff.position.y += 0.55
        staff.rotation.set(-0.095 + 0.23 * sin(2 * PI * stride), angle, 0, 'YXZ')
      }
    }
  }
}
