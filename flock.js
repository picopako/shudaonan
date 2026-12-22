import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, sides } from './sets.js'
const { sin, cos } = Math

// A curved neck, legs and tail, articulated wrists and overlapping flight feathers.
function birdModel(mountain = false) {
  const bird = new T.Group()
  const bits = new Map()
  function shape(col, geo) {
    if (!bits.has(col)) bits.set(col, [])
    bits.get(col).push(geo.toNonIndexed())
  }
  const ivory = mountain ? 0xb3c8d8 : 0xf2e5c8,
    ink = mountain ? 0x536b86 : 0x171b1c
  function oval(col, x, y, z, a, b, c, turn = 0) {
    shape(col, new T.SphereGeometry(1, 12, 8).scale(a, b, c).rotateY(turn).translate(x, y, z))
  }
  const tube = (points, r, col) =>
    shape(col, new T.TubeGeometry(new T.CatmullRomCurve3(points), 16, r, 7, false))
  if (mountain) {
    // Short-necked woodland birds. The barred breast and tail are separate
    // from the warm grey mantle and the two banks of flight feathers.
    oval(ivory, 0, 0, 0, 0.181, 0.176, 0.425)
    oval(0x667f99, 0, 0.062, -0.035, 0.168, 0.158, 0.39)
    oval(0xa09e95, 0, 0.15, -0.306, 0.153, 0.141, 0.166)
    oval(0xe1ded7, 0, 0.037, -0.31, 0.141, 0.082, 0.13)
    shape(0x48301e, new T.ConeGeometry(0.043, 0.221, 12).rotateX(-Math.PI / 2).translate(0, 0.144, -0.542))
    for (const k of sides) {
      oval(0xca9b53, k * 0.134, 0.17, -0.361, 0.023, 0.033, 0.033)
      oval(0x100d0b, k * 0.144, 0.17, -0.363, 0.023, 0.026, 0.026)
      for (let j = 0; j < 6; j++)
        oval(0x645a52, k * (0.085 + 0.006 * j), -0.114, j * 0.059 - 0.199, 0.041, 0.03, 0.019, k * 0.4)
    }
    for (let j = 0; j < 5; j++) {
      const z = -0.16 + 0.074 * j
      for (const k of sides) oval(0x7e7d7b, k * 0.119, -0.103 + 0.006 * j, z, 0.045, 0.018, 0.012, 0.22 * k)
    }
    for (let j = -3; j <= 3; j++) {
      oval(ink, 0.035 * j, 0.023, 0.5, 0.052, 0.022, 0.367 - 0.023 * Math.abs(j), j * 0.083)
      oval(0xbfb9af, 0.054 * j, 0.015, 0.829 - 0.024 * Math.abs(j), 0.05, 0.018, 0.036, j * 0.09)
    }
  } else {
    oval(ivory, 0, 0, 0, 0.161, 0.17, 0.46)
    oval(ink, 0, 0.018, 0.27, 0.138, 0.117, 0.31)
    tube([V(0, 0.02, -0.27), V(0, 0.056, -0.51), V(0, 0.132, -0.735), V(0, 0.139, -0.899)], 0.056, ink)
    oval(ink, 0, 0.151, -0.92, 0.076, 0.084, 0.144)
    oval(0xc32e12, 0, 0.207, -0.93, 0.07, 0.043, 0.098)
    shape(0x92764a, new T.ConeGeometry(0.041, 0.33, 9).rotateX(-Math.PI / 2).translate(0, 0.14, -1.172))
    for (const k of sides) {
      oval(ivory, 0.047 * k, 0.18, -0.865, 0.029, 0.029, 0.118)
      tube([V(0.062 * k, -0.05, 0.21), V(0.067 * k, -0.09, 0.49), V(0.092 * k, -0.085, 0.88)], 0.016, ink)
      for (let j = 0; j < 3; j++)
        tube(
          [
            V(0.09 * k, -0.084, 0.85),
            V(0.09 * k + j * 0.01, -0.085, 0.948),
            V(0.09 * k + (j - 1) * 0.033, -0.088, 1.048),
          ],
          0.008,
          ink,
        )
    }
  }
  function finish(node) {
    for (const [col, geos] of bits)
      node.add(
        new T.Mesh(
          mergeGeometries(geos),
          new T.MeshStandardMaterial({
            color: col,
            roughness: 0.88,
            emissive: mountain ? col : 0,
            emissiveIntensity: mountain ? 0.217 : 0,
          }),
        ),
      )
    bits.clear()
  }
  finish(bird)
  for (const k of sides) {
    const shoulder = new T.Group(),
      wrist = new T.Group()
    bird.add(shoulder)
    shoulder.add(wrist)
    wrist.position.set(k * 0.602, 0, -0.11)
    oval(ivory, k * 0.354, 0.016, -0.09, 0.412, 0.061, 0.217, k * 0.17)
    for (let i = 0; i < 13; i++)
      oval(
        mountain ? [0x8299ab, 0x93aaba, 0x6c8197, 0x99b0c0][i % 4] : i < 10 ? ivory : ink,
        k * (0.11 + i * 0.044),
        -0.025,
        i * 0.006 + 0.113,
        0.064,
        0.024,
        0.22 + 0.038 * sin(i * 0.35),
        k * 0.13,
      )
    if (mountain) {
      for (let j = 0; j < 10; j++)
        oval(
          j % 2 ? 0x6a849b : 0x8097a8,
          k * (0.133 + 0.047 * j),
          0.054,
          0.033 + 0.004 * j,
          0.048,
          0.016,
          0.134,
          k * 0.18,
        )
    }
    finish(shoulder)
    oval(ivory, k * 0.195, 0.005, 0.014, 0.305, 0.045, 0.175, -k * 0.21)
    for (let i = 0; i < 12; i++) {
      const angle = k * (0.11 + i * 0.089)
      if (mountain) {
        const x = k * (0.062 + i * 0.039)
        const r = 0.214 + i * 0.013
        const z = 0.23 - i * 0.017
        oval([0x485c71, 0x687f9c, 0x647c95][i % 3], x, -0.052 + i * 0.002, z, 0.05, 0.018, r, angle)
        oval(0x9aaec4, x + 0.033 * k, -0.058 + i * 0.002, z, 0.014, 0.013, r * 0.92, angle)
        oval(
          0xbed0d5,
          x + sin(angle) * r * 0.81,
          -0.054,
          z + cos(angle) * r * 0.81,
          0.035,
          0.014,
          0.042,
          angle,
        )
      } else
        oval(ink, k * (0.09 + i * 0.034), -0.038, 0.164 - i * 0.004, 0.066, 0.019, 0.253 + i * 0.011, angle)
    }
    finish(wrist)
  }
  return bird
}
export function flock(scene) {
  scene.add(new T.HemisphereLight(0xfff5e0, 0x96866f, 1.51))
  const sun = new T.DirectionalLight(0xffedd4, 1.94)
  sun.position.set(-3, 6, 1)
  scene.add(sun)
  const original = birdModel()
  const small = birdModel(true)
  const pair = [small, small.clone()]
  scene.add(...pair)
  const route = new T.CatmullRomCurve3([
    V(-12, 2, 4),
    V(-10, 0.92, -4),
    V(-7, 1.4, -10),
    V(-2, 0.16, -8),
    V(2, 1.3, -6),
    V(7, 1.12, -8),
    V(11, 3, -2),
    V(8, 2, 6),
  ])
  const path = V(),
    direction = V()
  function wheel(t, active) {
    for (const [i, bird] of pair.entries()) {
      bird.visible = active
      if (!active) continue
      const fraction = 0.115 + (t - 93) * 0.088 - i * 0.068
      route.getPointAt(T.MathUtils.clamp(fraction, 0, 1), path)
      route.getTangentAt(T.MathUtils.clamp(fraction, 0, 1), direction)
      const phase = (t - 93) * (i ? 8.1 : 7.6) + i * 1.72
      const glide = T.MathUtils.smoothstep(sin(1.45 * t + i * 1.1), -0.18, 0.58)
      bird.position.copy(path)
      bird.position.y += i * 0.46 + 0.03 * (1 - glide) * sin(phase - 0.82)
      bird.position.z -= i * 0.63
      bird.rotation.set(
        Math.asin(direction.y),
        Math.atan2(-direction.x, -direction.z),
        0.18 * sin(fraction * 10.5 + i * 0.22),
        'YXZ',
      )
      bird.scale.setScalar(i ? 0.71 : 0.84)
      let side = -1
      for (const wing of bird.children)
        if (wing.isGroup) {
          wing.rotation.z = side * (0.12 + 0.05 * glide + 0.56 * (1 - glide) * sin(phase))
          wing.children[0].rotation.z = side * (-0.09 + 0.42 * (1 - glide) * sin(phase - 1.05))
          wing.children[0].rotation.y = -side * 0.15 * (1 + cos(phase)) * (1 - glide)
          side = 1
        }
    }
  }
  const birds = Array.from({ length: 5 }, () => {
    const bird = original.clone()
    scene.add(bird)
    return bird
  })

  return (t, name) => {
    wheel(t, name === 'birds')
    const from = name === 'birdpass' && t > 56 ? 56.3 : -50
    const crossing = from === 56.3
    const u = (t - from) / (crossing ? 5 : from === 30 ? 8 : 13)
    birds.forEach((bird, i) => {
      const f = u - i * 0.071
      bird.visible = i < 2 && f >= 0 && f <= 1
      if (!bird.visible) return
      const phase = t * 2.9 + i * 1.41
      const angle = crossing ? 1.52 * sin(f * 3.4) - 1 : f * 2.58 - 1.26
      const x = sin(angle) * 14,
        z = -9 * cos(angle) - 3 - i * 1.68
      const y = 0.55 + i * 0.45 + f * (crossing ? 3 : 1.77) + sin(phase) * 0.06
      bird.position.set(x, y, z)
      const retreat = crossing ? T.MathUtils.smoothstep(f, 0.35, 0.67) : 0
      bird.rotation.set(
        0.065,
        -Math.PI / 2 - angle * 0.68 + retreat * Math.PI,
        0.135 * sin(3 * f) + 0.83 * sin(Math.PI * retreat),
        'YXZ',
      )
      bird.scale.setScalar((crossing ? 1.16 : 0.83) * (1 - f * 0.27))
      let side = -1
      for (const joint of bird.children)
        if (joint.isGroup) {
          joint.rotation.z = side * (0.19 + 0.51 * sin(phase))
          joint.children[0].rotation.z = side * (-0.11 + 0.57 * sin(phase - 1.16))
          side = 1
        }
    })
  }
}
