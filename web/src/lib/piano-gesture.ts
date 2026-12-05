/**
 * One finger, button or key held on the on-screen piano (#1103): the note it sounds is held for as long as the gesture lasts,
 * follows the pointer from key to key (a glissando), and ends whatever ends the gesture: release, release outside any key,
 * cancel, loss of focus. `on` and `off` are the commands the page runs (`live.input_note_on`, `live.input_note_off`); the
 * gesture sends one `off` for every `on`, so no note stays down.
 */
export class PianoGesture {
  private held: number | null = null

  constructor(
    private readonly on: (note: number) => void,
    private readonly off: (note: number) => void,
  ) {}

  /** The note sounding now, or null. */
  get note(): number | null {
    return this.held
  }

  /** The gesture starts on a key, or moves to another one: the note it held ends first. A null (outside any key) only ends it. */
  moveTo(note: number | null): void {
    if (note === this.held) return
    this.release()
    if (note === null) return
    this.held = note
    this.on(note)
  }

  /** The gesture ends, whichever way: the held note, if any, is switched off. Safe to call again. */
  release(): void {
    const note = this.held
    if (note === null) return
    this.held = null
    this.off(note)
  }
}
