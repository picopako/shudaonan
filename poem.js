export const chapters = [
  [
    '秦蜀茫茫',
    [
      '噫吁嚱，危乎高哉！',
      '蜀道之难，难于上青天！',
      '蚕丛及鱼凫，开国何茫然！',
      '尔来四万八千岁，不与秦塞通人烟。',
    ],
  ],
  [
    '天梯石栈',
    [
      '西当太白有鸟道，可以横绝峨眉巅。',
      '地崩山摧壮士死，然后天梯石栈相钩连。',
      '上有六龙回日之高标，下有冲波逆折之回川。',
      '黄鹤之飞尚不得过，猿猱欲度愁攀援。',
    ],
  ],
  [
    '青泥盘盘',
    [
      '青泥何盘盘，百步九折萦岩峦。',
      '扪参历井仰胁息，以手抚膺坐长叹。',
      '问君西游何时还？',
      '畏途巉岩不可攀。',
    ],
  ],
  [
    '空山夜月',
    [
      '但见悲鸟号古木，雄飞雌从绕林间。',
      '又闻子规啼夜月，愁空山。',
      '蜀道之难，难于上青天，',
      '使人听此凋朱颜！',
    ],
  ],
  [
    '飞湍瀑流',
    [
      '连峰去天不盈尺，枯松倒挂倚绝壁。',
      '飞湍瀑流争喧豗，砯崖转石万壑雷。',
      '其险也如此，',
      '嗟尔远道之人胡为乎来哉！',
    ],
  ],
  [
    '剑阁峥嵘',
    [
      '剑阁峥嵘而崔嵬，一夫当关，万夫莫开。',
      '所守或匪亲，化为狼与豺。',
      '朝避猛虎，夕避长蛇，磨牙吮血，杀人如麻。',
      '锦城虽云乐，不如早还家。',
      '蜀道之难，难于上青天，侧身西望长咨嗟！',
    ],
  ],
]
export const numerals = '壹贰叁肆伍陆'
export const verses = chapters.flatMap(([name, lines]) => lines)
// Cue boundaries, in seconds, in the pre-mixed recital.
export const cues = [
  0, 8, 16, 23, 31, 39, 48, 57, 65, 73, 82, 88, 93, 101, 110, 118, 124, 132, 140, 145, 152, 162, 169, 179,
  188, 204,
]
export const length = cues.at(-1)
export const at = (t) =>
  Math.min(
    verses.length - 1,
    cues.findLastIndex((x) => x <= t),
  )
export const chapter = (t) => Math.min(5, Math.floor(at(t) / 4))
export const start = (i) => cues[i * 4]

// Follow the breath breaks in the recitation, including the two changes of scene.
const breaks = {
  3: [26.9],
  4: [34.85],
  5: [43.03],
  6: [52.1],
  7: [60.8],
  8: [68.48],
  9: [78.1],
  12: [97.02],
  13: [106.08],
  16: [127.72],
  17: [135.66],
  20: [156.46, 158.73],
  21: [165.6],
  22: [171.43, 173.3, 175.34],
  23: [183.4],
  24: [191.08, 194.98],
}
export function spokenVerse(t) {
  const i = at(t),
    points = breaks[i]
  if (!points) return verses[i]
  return verses[i].split(/(?<=，)/u)[points.filter((x) => t >= x).length]
}
