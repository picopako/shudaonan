// Where this reader left off and which chapters they have heard to the end
// of the first verse. Stays in this browser.
const key = 'shudaonan.journal'
let state = { t: 0, seen: [] }
try {
  const saved = JSON.parse(localStorage.getItem(key))
  if (Number.isFinite(saved?.t) && Array.isArray(saved.seen)) state = saved
} catch {}
const save = () => {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {}
}
export const journal = {
  get t() {
    return state.t
  },
  seen: (i) => state.seen.includes(i),
  // Called on every frame. Writes only when the position moves noticeably.
  mark(t, chapter, since) {
    const fresh = since > 5 && !state.seen.includes(chapter)
    if (fresh) state.seen.push(chapter)
    if (!fresh && Math.abs(t - state.t) < 3) return
    state.t = Math.round(t * 10) / 10
    save()
  },
  finish() {
    state.t = 0
    save()
  },
}
