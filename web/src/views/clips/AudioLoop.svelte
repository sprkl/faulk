<script lang="ts">
  /**
   * The loop of an audio clip in its row of the Clips panel (#1008): a button that loops the whole clip or removes the loop, and
   * where it starts and ends, typed in bars and beats of the clip. The two bounds are sent as one command, when Enter is
   * pressed or the focus leaves them, so that a loop can be moved past itself in one gesture. What is refused is said here.
   */
  import { audioClipOf, loopOfTexts, loopRefusal, loopTexts, type AudioLoopClip, type LoopProblem, type LoopTexts } from '../../lib/audio/clip-loop'
  import { setAudioLoop } from '../../lib/clip-commands'
  import type { FrameLoop } from '../../lib/generated/protocol'
  import { useStores } from '../../lib/stores'

  let { clip, name }: { clip: AudioLoopClip; name: string } = $props()

  const { project, dispatcher, ui } = useStores()
  const t = ui.t

  const texts = $derived(loopTexts(clip))
  /** What is being typed; `null` for a bound nobody typed in, which keeps its exact frames. */
  let typed = $state<LoopTexts<string | null>>({ start: null, end: null })
  let problem = $state<LoopProblem | null>(null)
  /** A removal was refused: the reason is read from the project, so it goes away once the placement is shortened. */
  let keptAsked = $state(false)
  const remove = $derived(setAudioLoop(clip.id, null))
  const kept = $derived(keptAsked ? loopRefusal(project.view?.project, remove) : null)
  const said = $derived(problem ? t(problem.key, problem.vars) : kept ? t(kept.key, kept.vars) : null)

  // A reason does not outlive what it was about: a removal that became possible, a loop that changed.
  $effect(() => {
    if (keptAsked && !kept) keptAsked = false
  })
  const loopKey = $derived(clip.looping ? `${clip.looping.start}-${clip.looping.end}` : '')
  $effect(() => {
    void loopKey
    problem = null
  })
  /** The reason is read where it shows: a row at the bottom of the panel scrolls to it. */
  let saidEl = $state<HTMLElement | null>(null)
  $effect(() => {
    if (said) saidEl?.scrollIntoView({ block: 'nearest' })
  })

  function drop() {
    typed = { start: null, end: null }
  }

  function type(field: 'start' | 'end', text: string) {
    // Typing what is shown is typing it: a bound off the sixteenths shows the one before, which it then takes.
    typed[field] = text
    problem = null
    keptAsked = false
  }

  function send(looping: FrameLoop | null) {
    const command = setAudioLoop(clip.id, looping)
    // A removal a placement forbids is explained in the row; any other refusal keeps the page's toast.
    const why = loopRefusal(project.view?.project, command)
    keptAsked = !dispatcher.run(command, { quiet: why !== null }) && why !== null
  }

  /** Sends what was typed, if anything was; a text that is no loop is said and kept to be corrected. */
  function commit(): void {
    if (typed.start === null && typed.end === null) return
    // The clip as it is now: an undo or an agent may have deleted it, or removed its loop, under the fields.
    const now = audioClipOf(project.view?.project, clip.id)
    if (!now?.looping) return drop()
    const read = loopOfTexts(now, typed)
    if (!('looping' in read)) {
      problem = read
      return
    }
    drop()
    problem = null
    if (read.looping.start !== now.looping.start || read.looping.end !== now.looping.end) send(read.looping)
  }

  /** Leaving the bounds sends them; texts that are no loop are put back, and the reason stays. */
  function onFocusOut(event: FocusEvent) {
    const next = event.relatedTarget as Node | null
    if (next && (event.currentTarget as HTMLElement).contains(next)) return
    commit()
    drop()
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault()
      commit()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      drop()
      problem = null
    }
  }

  function toggle() {
    drop()
    problem = null
    send(clip.looping ? null : { start: 0, end: clip.frames })
  }
</script>

<span class="loop" role="group" aria-label={t('audio.loopOf', { name })} onfocusout={onFocusOut}>
  <!-- A press drops what is being typed before the field loses the focus, whether or not the browser focuses the button. -->
  <button
    class="ghost"
    type="button"
    aria-pressed={clip.looping !== null}
    title={t('audio.loopHint')}
    data-testid="pool-loop"
    onpointerdown={drop}
    onclick={toggle}>{t('audio.loop')}</button
  >
  {#if clip.looping}
    {#each ['start', 'end'] as const as field (field)}
      <label title={t(field === 'start' ? 'audio.loopStartHint' : 'audio.loopEndHint')}>
        <span>{t(field === 'start' ? 'audio.loopStart' : 'audio.loopEnd')}</span>
        <input
          type="text"
          autocomplete="off"
          spellcheck="false"
          value={typed[field] ?? texts[field]}
          aria-label={t(field === 'start' ? 'audio.loopStartOf' : 'audio.loopEndOf', { name })}
          aria-invalid={problem?.field === field && typed[field] !== null ? 'true' : undefined}
          data-testid="pool-loop-{field}"
          oninput={(event) => type(field, event.currentTarget.value)}
          onkeydown={onKey}
        />
      </label>
    {/each}
  {/if}
</span>
{#if said}<p class="said" role="alert" data-selectable data-testid="pool-loop-said" bind:this={saidEl}>{said}</p>{/if}

<style>
  button[aria-pressed='true'] {
    background: var(--fk-text);
    border-color: var(--fk-text);
    color: var(--fk-bg);
  }
  .loop {
    display: inline-flex;
    align-items: center;
    gap: var(--fk-space-1);
    margin-right: var(--fk-space-2);
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: var(--fk-space-1);
    color: var(--fk-text-muted);
    font-size: 0.85em;
  }
  input {
    width: 56px;
    padding: 0 var(--fk-space-1);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .said {
    /* On a line of its own, as wide as the row's actions: it wraps rather than widen them. */
    order: 1;
    width: 0;
    min-width: 100%;
    margin: 0;
    text-align: right;
    font-size: 0.85em;
  }
</style>
