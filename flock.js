import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { V, sides } from './sets.js'
const { sin, cos } = Math

// A curved neck, legs and tail, articulated wrists and overlapping flight feathers.
function crane() {
  const bird = new T.Group()
  const bits = new Map()
  function shape(col, geo) {
    if (!bits.has(col)) bits.set(col, [])
    bits.get(col).push(geo.toNonIndexed())
  }
  const ivory = 0xf2e5c8,
    ink = 0x171b1c
  function oval(col, x, y, z, a, b, c, turn = 0) {
    shape(col, new T.SphereGeometry(1, 12, 8).scale(a, b, c).rotateY(turn).translate(x, y, z))
  }
  const tube = (points, r, col) =>
    shape(col, new T.TubeGeometry(new T.CatmullRomCurve3(points), 16, r, 7, false))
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
  function finish(node) {
    for (const [col, geos] of bits)
      node.add(new T.Mesh(mergeGeometries(geos), new T.MeshStandardMaterial({ color: col, roughness: 0.88 })))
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
        i < 10 ? ivory : ink,
        k * (0.11 + i * 0.044),
        -0.025,
        i * 0.006 + 0.113,
        0.064,
        0.024,
        0.22 + 0.038 * sin(i * 0.35),
        k * 0.13,
      )
    finish(shoulder)
    oval(ivory, k * 0.195, 0.005, 0.014, 0.305, 0.045, 0.175, -k * 0.21)
    for (let i = 0; i < 12; i++) {
      const angle = k * (0.11 + i * 0.089)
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
  const original = crane()
  const birds = Array.from({ length: 5 }, () => {
    const bird = original.clone()
    scene.add(bird)
    return bird
  })

  return (t, name) => {
    const circling = [
      'shu',
      'birds',
      'moonlight',
      'gibbon',
      'barrier',
      'qingni',
      'homeward',
      'pine',
    ].includes(name)
    const from =
      name === 'dawn' ? 2 : name === 'birdpass' ? (t < 39 ? 30 : 56.3) : name === 'west' ? 187 : -50
    const crossing = from === 56.3
    const u = (t - from) / (crossing ? 5 : from === 30 ? 8 : 13)
    birds.forEach((bird, i) => {
      const f = u - i * 0.071
      bird.visible = circling ? i < 3 : f >= 0 && f <= 1
      if (!bird.visible) return
      const phase = t * (circling ? 6.2 : 3.9) + i * 1.41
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
      if (circling) {
        const theta =
          (name === 'moonlight' ? (t - 105) * 0.39 - 0.4 : name === 'birds' ? (t - 97) * 0.44 : t * 0.28) +
          i * 0.28
        const d = 11 + i * 1.5
        bird.position.set(d * sin(theta), 1.22 + 0.69 * sin(t * 0.97 + i) + 0.31 * i, -d * cos(theta))
        bird.rotation.set(0.03, -Math.PI / 2 - theta, 0.2 * sin(theta * 2.5), 'YXZ')
        bird.scale.setScalar(name === 'moonlight' ? 0.25 : 0.39)
      }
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
