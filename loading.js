import * as T from 'three'

// Measure complete files and the fraction already received for each open request.
// Reset the timeout on every chunk so a slow, active transfer can finish.
// Decode away from the main thread. The browser would otherwise decode a
// large image a second time while uploading it, in the middle of a frame.
async function decode(blob) {
  try {
    const img = await createImageBitmap(blob, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
    const map = new T.Texture(img)
    map.flipY = false
    map.addEventListener('dispose', () => img.close())
    return map
  } catch {
    const src = URL.createObjectURL(blob)
    try {
      const img = new Image()
      img.src = src
      await img.decode()
      return new T.Texture(img)
    } finally {
      URL.revokeObjectURL(src)
    }
  }
}
// Copy a texture to a 2D canvas the right way up, whichever way it was decoded.
export function drawTexture(ctx, map, w, h) {
  ctx.save()
  if (!map.flipY) {
    ctx.translate(0, h)
    ctx.scale(1, -1)
  }
  ctx.drawImage(map.image, 0, 0, w, h)
  ctx.restore()
}
export function batch() {
  const items = new Map()
  let retry = ''
  const controllers = new Set()
  let cancelled = false
  function progress() {
    let done = 0
    for (const n of items.values()) done += n
    return { fraction: items.size ? done / items.size : 0, retry }
  }
  async function load(url, parse) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController()
      controllers.add(controller)
      let deadline
      const arm = () => {
        clearTimeout(deadline)
        deadline = setTimeout(() => controller.abort(), 15000)
      }
      items.set(url, 0)
      try {
        arm()
        const res = await fetch(url, { signal: controller.signal, cache: attempt ? 'reload' : 'default' })
        if (!res.ok) throw Error('HTTP ' + res.status)
        const size = Number(res.headers.get('content-length'))
        const reader = res.body.getReader()
        const chunks = []
        let bytes = 0
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          arm()
          chunks.push(chunk.value)
          bytes += chunk.value.byteLength
          if (size) items.set(url, Math.min(0.95, bytes / size))
        }
        const result = await parse(new Blob(chunks, { type: res.headers.get('content-type') || '' }))
        if (cancelled) throw new DOMException('跳过本景', 'AbortError')
        items.set(url, 1)
        if (retry === url) retry = ''
        return result
      } catch (err) {
        if (cancelled) throw err
        if (attempt) {
          const type = /\.(depth|bin)$/.test(url) ? '地形数据' : '场景素材'
          throw Error(type + '加载失败', { cause: err })
        }
        retry = url
      } finally {
        clearTimeout(deadline)
        controllers.delete(controller)
      }
    }
  }
  return {
    progress,
    cancel() {
      cancelled = true
      for (const controller of controllers) controller.abort()
    },
    data(url, size) {
      return load(url, async (blob) => {
        if (blob.size !== size) throw Error('数据长度异常')
        return new Uint8Array(await blob.arrayBuffer())
      })
    },
    audio(url) {
      return load(url, (blob) => {
        if (!blob.size || !blob.type.startsWith('audio/')) throw Error('朗诵数据异常')
        return blob
      })
    },
    json(url) {
      return load(url, async (blob) => JSON.parse(await blob.text()))
    },
    loadAsync(url) {
      return load(url, async (blob) => {
        const map = await decode(blob)
        map.needsUpdate = true
        return map
      })
    },
  }
}
