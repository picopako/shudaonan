// The recital and score stay centred. Ambient effects keep their positions in
// the gorge as the listener turns. Nothing runs until the first user gesture.
import { Quaternion, Vector3, MathUtils } from 'three'
const windowGain = (t, start, end, edge) =>
  MathUtils.smoothstep(t, start, start + edge) * (1 - MathUtils.smoothstep(t, end - edge, end))
export function surroundings() {
  let context,
    master,
    sources = []
  const facing = new Vector3(),
    up = new Vector3(),
    rotation = new Quaternion(),
    axis = new Vector3(0, 1, 0)
  function open() {
    if (!window.AudioContext) return
    if (context) {
      if (context.state === 'suspended') context.resume()
      return
    }
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = 0
    master.connect(context.destination)
    for (const [x, y, z, hz] of [
      [-6, 1, -1, 2300],
      [4, -3, -6, 650],
      [-3, 6, -7, 145],
      [2, 3, 5, 340],
    ]) {
      const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const source = context.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const band = context.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = hz
      band.Q.value = 0.84
      const gain = context.createGain()
      gain.gain.value = 0
      const pan = context.createPanner()
      pan.panningModel = 'HRTF'
      pan.refDistance = 7
      pan.setPosition(x, y, z)
      source.connect(band).connect(gain).connect(pan).connect(master)
      source.start()
      sources.push(gain.gain)
    }
  }
  function enable(on) {
    if (context) master.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.016)
  }
  function look(q, turn = 0) {
    if (!context) return
    rotation.copy(q)
    if (turn) rotation.premultiply(new Quaternion().setFromAxisAngle(axis, turn))
    facing.set(0, 0, -1).applyQuaternion(rotation)
    up.set(0, 1, 0).applyQuaternion(rotation)
    context.listener.setOrientation(facing.x, facing.y, facing.z, up.x, up.y, up.z)
  }
  function play(t) {
    if (!context) return
    const falls = windowGain(t, 128, 150, 4)
    const torrent = windowGain(t, 52, 57, 0.64)
    const slip = windowGain(t, 39.4, 43.83, 0.69)
    const wind = windowGain(t, 0, 204, 4) * (0.53 + 0.31 * Math.sin(1.12 * t) + 0.14 * Math.sin(4.01 * t))
    const gains = [
      0.068 * falls + 0.02 * torrent,
      0.049 * torrent + 0.036 * falls + 0.093 * slip,
      0.31 * slip + 0.08 * falls,
      0.076 * wind,
    ]
    sources.forEach((source, i) => source.setTargetAtTime(gains[i], context.currentTime, 0.049))
  }
  return { open, enable, look, play }
}
