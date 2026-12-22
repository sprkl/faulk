/**
 * The fades field's reading (#1237): a length in beats as a musician types it ("2", "0.5", "1,5"; empty is none), turned into
 * ticks of the clip's beat. Pure, no DOM.
 */

/**
 * The ticks of `text` beats of `beat` ticks each, rounded to the tick; empty or blank is 0. `null` for anything else: a
 * negative number, a word, more than three decimals or more than five digits before them.
 */
export function parseFadeBeats(text: string, beat: number): number | null {
  const s = text.trim()
  if (s === '') return 0
  if (!/^\d{1,5}([.,]\d{1,3})?$/.test(s)) return null
  return Math.round(Number(s.replace(',', '.')) * beat)
}
