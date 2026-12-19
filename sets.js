import * as T from 'three'
const { sin, cos, PI } = Math
export const V = (...v) => new T.Vector3(...v)
export const sides = [-1, 1]
const box = new T.BoxGeometry(),
  trunk = new T.CylinderGeometry(0.73, 1, 1, 9),
  rod = new T.CylinderGeometry(1, 1, 1, 8)
const globe = new T.SphereGeometry(1, 14, 10),
  hoop = new T.TorusGeometry(1, 0.088, 5, 18)
const up = V(0, 1, 0)
export function builder(group, ink, rnd, sprays) {
  const batches = new Map()
  function add(shape, p, size, hex, q = new T.Quaternion()) {
    if (!batches.has(shape)) batches.set(shape, [])
    batches
      .get(shape)
      .push([new T.Matrix4().compose(p, q, size), new T.Color().setHex(hex, T.LinearSRGBColorSpace)])
  }
  const block = (p, w, h, l, col, rot = 0) =>
    add(box, p, V(w, h, l), col, new T.Quaternion().setFromAxisAngle(up, rot))
  function beam(a, b, r, hex = 0x573624, thin = false) {
    const delta = b.clone().sub(a),
      len = delta.length()
    add(
      thin ? trunk : rod,
      a.clone().lerp(b, 0.5),
      V(r, len + 0.004, r),
      hex,
      new T.Quaternion().setFromUnitVectors(up, delta.normalize()),
    )
  }
  function finish() {
    for (const [shape, data] of batches) {
      const mesh = new T.InstancedMesh(
        shape,
        shape === sprays.shape ? sprays.material : ink.wood,
        data.length,
      )
      data.forEach(([m, c], i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, c)
      })
      group.add(mesh)
    }
  }
  function lantern(p, s) {
    const lift = (h) => p.clone().add(V(0, h * s, 0))
    beam(lift(0.32), lift(0.85), 0.012 * s)
    add(globe, p, V(0.27, 0.36, 0.27).multiplyScalar(s), 0xfa4614)
    for (let j = -3; j <= 3; j++) {
      const r = 0.278 * s * Math.sqrt(1 - ((j * 0.086) / 0.36) ** 2)
      add(
        hoop,
        lift(j * 0.086),
        V(r, r, 0.09 * s),
        0x942506,
        new T.Quaternion().setFromAxisAngle(V(1, 0, 0), PI / 2),
      )
    }
    for (const k of sides) {
      beam(lift(k * 0.31), lift(k * 0.37), 0.17 * s, 0x382116)
      beam(lift(k * 0.302), lift(k * 0.319), 0.171 * s, 0xc29141)
    }
    for (let j = 0; j < 9; j++)
      beam(
        lift(-0.37),
        lift(-0.73 + rnd() * 0.06).add(V(0.065 + rnd() * 0.05, 0, rnd() * 0.055).multiplyScalar(s)),
        s * 0.01,
        0xad2917,
      )
  }
  function pine(p, h, lean = 0, dead = false) {
    const phase = rnd() * 3.2
    // Buttress roots grip the ledge, even when the trunk leans out over empty air.
    for (let j = 0; j < 7; j++) {
      const a = j * 0.898
      const joint = p.clone().add(V(0.78 * cos(a), -0.33, 0.63 * sin(a)))
      beam(p.clone().add(V(0, 0.12, 0)), joint, h * 0.024, 0x38291b, true)
      beam(
        joint,
        joint.clone().add(V(0.62 * cos(a + 0.4), -0.88, 0.48 * sin(a + 0.4))),
        h * 0.012,
        0x30241b,
        true,
      )
    }
    const curve = new T.CatmullRomCurve3(
      Array.from({ length: 8 }, (_, j) => {
        const t = j / 7
        return p
          .clone()
          .add(
            V(
              lean * (1.2 * Math.sqrt(t) - 0.2 * t) + 0.083 * sin(t * 7),
              t + 0.04 * sin(t * 10),
              0.084 * sin(t * 8 + phase) - 0.084 * sin(phase),
            ).multiplyScalar(h),
          )
      }),
    )
    let prev = p
    for (let i = 1; i <= 20; i++) {
      const t = i / 20,
        point = curve.getPoint(t)
      const r = (0.039 - 0.035 * t) * h
      beam(prev, point, r, 0x392d24)
      if (i % 2 === 0) add(globe, point, V(r, r, r), 0x352923)
      prev = point
      if (i < 5 || i % 2) continue
      const a = i * 2.41 + phase
      for (let j = 0; j < 2; j++) {
        const angle = a + j * 2.7,
          extent = (1.3 - t) * (0.2 + rnd() * 0.3)
        let node = point
        for (let b = 0; b < 4; b++) {
          const arm = V(
            cos(angle + 0.15 * sin(b)) * extent * 0.285,
            [0.035, -0.027, 0.024, 0.039][b],
            sin(angle) * extent * 0.26,
          ).multiplyScalar(h)
          const end = node.clone().add(arm)
          beam(node, end, h * 0.0039 * (4 - b) * (1 - 0.49 * t), 0x382b24, true)
          if (b > 0)
            for (let f = 0; f < 2; f++) {
              const side = angle + (f ? 1 : -1)
              const tip = end
                .clone()
                .add(V(0.095 * cos(side), 0.044 + rnd() * 0.029, 0.1 * sin(side)).multiplyScalar(h))
              beam(end, tip, 0.005 * h, 0x33271f, true)
              if (dead) continue
              for (let z = 0; z < 3; z++) {
                const size = h * (0.12 + rnd() * 0.11)
                const rot = new T.Quaternion().setFromEuler(
                  new T.Euler(0.42 * rnd(), z * 1.05 + side, 0.6 * rnd() - 0.3, 'YXZ'),
                )
                add(sprays.shape, tip, V(size, size * 0.48, 1), 0x152c24, rot)
              }
            }
          node = end
        }
      }
    }
  }
  return { add, block, beam, finish, lantern, pine }
}

export function bridge(b, path, from, to, w, steps, ropes = true) {
  const { beam, add } = b
  const near = (z, k, y) => path(z).add(V(k * w, y, 0))
  for (let j = 0; j < steps; j++) {
    const z = from + ((to - from) * j) / steps,
      next = z + (to - from) / steps
    const a = path(z),
      e = path(next),
      mid = a.clone().lerp(e, 0.5)
    const q = new T.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.atan2(e.y - a.y, a.z - e.z))
    add(
      box,
      mid,
      V(w * 2.16 + 0.056 * sin(j * 37), 0.107, ((a.z - e.z) * 0.952) / Math.cos(2 * Math.asin(q.x))),
      [0x937053, 0x977556, 0x73523a, 0xa38060, 0x856549][j % 5],
      q,
    )
    if (j % 6) continue
    const dz = Math.min(to - z, (next - z) * 6)
    beam(near(z, -1.27, -0.15), near(z, 1.28, -0.15), 0.127)
    beam(near(z, -1.07, -0.26), near(z, 4.28, -3.6), 0.11)
    for (const k of sides) {
      beam(near(z, k * 0.85, -0.17), near(z + dz, k * 0.85, -0.17), 0.092)
      if (!ropes) continue
      const edge = (u, y) => near(z + dz * u, k * 0.926, y)
      const pole = edge(0, 1.03 + 0.073 * sin(j * 2))
      beam(edge(0, -0.31), pole, 0.074, 0x573e2f, true)
      for (let r = 0; r < 5; r++) {
        const origin = edge(0, 0.77 + r * 0.029)
        add(
          hoop,
          origin,
          V(0.078, 0.078, 0.145),
          0xb69871,
          new T.Quaternion().setFromAxisAngle(V(1, 0, 0), PI / 2),
        )
      }
      for (let r = 0; r < 7; r++) {
        const point = (u) => edge(u, 0.83 - 0.128 * sin(u * PI))
        beam(point(r / 7), point((r + 1) / 7), 0.029, 0xa3845a)
      }
      if (j % 24 === 0) {
        const tip = near(z, 4.38, -4.7)
        beam(edge(0, -0.21), tip, 0.14)
      }
    }
  }
}
