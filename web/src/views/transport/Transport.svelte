<script lang="ts">
  /**
   * The transport bar: play, stop, back to start, record (MIDI, the armed tracks, #470), loop,
   * metronome, position in bars.beats.ticks and minutes:seconds, tempo and time signature, the project's
   * key and scale (`ScalePicker.svelte`, #695), and the launch quantization (`transport.set_launch_quantize`). It holds no state of its own
   * but the text being typed: it reads the stores and every control is a command (`transport-commands.ts`)
   * through the dispatcher.
   */
  import { editSignatureAt, signatureOwner } from '../../lib/signature-changes'
  import { onMount } from 'svelte'
  import { ignoreKeyEvent, isHistoryInput, isTapChord, spaceTogglesTransport, tapShortcut, trackFocusOrigin } from '../../lib/keyboard'
  import type { MessageKey } from '../../lib/i18n/index'
  import { useStores } from '../../lib/stores'
  import { inGroup } from '../../lib/history-group'
  import { offTimeline } from '../../lib/off-timeline'
  import { backToArrangement } from '../../lib/scene-commands'
  import { loopLabel } from '../../lib/loop-region'
  import { pause, play, seek, setLaunchQuantize, setLoopRegion, setMetronome, setTempo, stop, toggleLoop } from '../../lib/transport-commands'
  import { allSoundOff } from '../../lib/synth-commands'
  import { withShortcut } from '../../lib/shortcuts'
  import {
    DEFAULT_LOOP_BARS,
    DENOMINATORS,
    QUANTIZE_ORDER,
    formatPosition,
    barNumberOf,
    barStartOf,
    formatTempo,
    formatTime,
    MAX_TEMPO,
    MIN_TEMPO,
    parseNumerator,
    parseTempo,
    secondsOf,
    stepTempo,
    type Signature,
  } from './time'
  import ScalePicker from './ScalePicker.svelte'
  import { createSeries } from './series'
  import { NO_TAPS, TAP_RESET_MS, tap, type TapState } from './tap-tempo'

  /**
   * What the top bar folds away when it is full (#604, `TopBar.svelte`): the take's target text turns screen-reader-only
   * (the record button's title still says it), and the key and scale button, then the launch quantization, leave for the
   * bar's overflow menu (the scale's panel then opens from that menu).
   */
  let {
    hideTarget = false,
    hideQuantize = false,
    hideScale = false,
    hideTap = false,
    hideSignature = false,
    hideToggles = false,
  }: { hideTarget?: boolean; hideQuantize?: boolean; hideScale?: boolean; hideTap?: boolean; hideSignature?: boolean; hideToggles?: boolean } = $props()

  const { engine, project, ui, dispatcher, recorder } = useStores()
  const t = ui.t

  const settings = $derived(project.view?.project.transport ?? null)
  const bpm = $derived(project.view?.project.tempo[0]?.bpm ?? null)
  /** The meter (#990), and the signature the fields edit: the one in force at the playhead (the starting one, or a change). */
  const meterList = $derived(project.view?.project.meter ?? [])
  /** The Loop button's name and tooltip say the region (#1171): "Loop, bars 33 to 40". */
  const loopName = $derived(loopLabel(settings?.loop_region ?? null, meterList, t))
  const ready = $derived(engine.started && project.view !== null)
  const playing = $derived(engine.feedback?.transport === 'playing' || engine.feedback?.transport === 'recording')
  const tick = $derived(engine.feedback?.playheadTick ?? 0)
  const owner = $derived(project.view ? signatureOwner(meterList, tick) : null)
  const meter = $derived(owner?.signature ?? null)
  // Before the project exists the bar shows the defaults it would start from, disabled.
  const signature = $derived<Signature>(meter ?? { numerator: 4, denominator: 4 })
  // Lit while at least one track plays from the launch grid instead of its timeline.
  const detached = $derived(engine.started && offTimeline(engine.feedback, project.view?.slots).size > 0)
  const position = $derived(formatPosition(tick, meterList))
  const clock = $derived(bpm === null ? formatTime(0) : formatTime(secondsOf(tick, bpm)))

  let tempoDraft = $state('')
  let numeratorDraft = $state('')
  // Follow the project (undo, another author) except while the user is typing in the field.
  let tempoFocus = $state(false)
  let numeratorFocus = $state(false)
  // True while the field's text is the user's own typing since it took the focus or its last commit: the browser's own undo or redo ends it (#1175).
  let tempoTyped = false
  let numeratorTyped = false
  $effect(() => {
    if (!tempoFocus) tempoDraft = bpm === null ? '' : formatTempo(bpm)
  })
  $effect(() => {
    if (!numeratorFocus) numeratorDraft = meter === null ? '' : String(meter.numerator)
  })

  const run = dispatcher.run.bind(dispatcher)

  // --- recording (#470) ----------------------------------------------------------------------------

  /** The armed MIDI tracks: the ones a take records. */
  const armedMidi = $derived(project.armed.filter((id) => project.view?.project.tracks[id]?.kind === 'midi'))
  const scenes = $derived(
    Object.entries(project.view?.project.scenes ?? {})
      .filter((entry): entry is [string, NonNullable<(typeof entry)[1]>] => entry[1] !== undefined)
      .sort(([a, x], [b, y]) => (x.order < y.order ? -1 : x.order > y.order ? 1 : a < b ? -1 : 1)),
  )
  /** Where the next take goes: the scene of the grid's last cell, or the play position of the arrangement. */
  const recordScene = $derived.by(() => {
    if (ui.recordView !== 'grid' || scenes.length === 0) return null
    const index = Math.max(
      0,
      scenes.findIndex(([id]) => id === ui.recordScene),
    )
    const [id, scene] = scenes[index]!
    return { id, name: scene.name.trim() || t('grid.sceneDefault', { n: index + 1 }) }
  })
  const recordBar = $derived(barNumberOf(meterList, Math.max(0, tick)))
  const recordTarget = $derived(recordScene ? t('transport.recordIntoScene', { scene: recordScene.name }) : t('transport.recordAtBar', { bar: recordBar }))
  const recording = $derived(recorder.phase === 'recording')
  const countingIn = $derived(recording && engine.feedback?.transport === 'recording' && !engine.feedback.recordCapturing)
  const recordBlocked = $derived(
    !ready
      ? t('transport.needsAudio')
      : engine.mode === 'native'
        ? t('transport.recordBoost')
        : recorder.phase === 'closing'
          ? t('transport.recordClosing')
          : !recording && armedMidi.length === 0
            ? t('transport.recordNoArm')
            : null,
  )
  const recordTitle = $derived(recording ? t('transport.recordStop') : (recordBlocked ?? `${t('transport.record')}: ${recordTarget}`))

  /** What the last take lost, said until the next take starts (spec § 9: a lost note is shown, never hidden). */
  const takeNotice = $derived(
    recorder.phase !== 'idle'
      ? null
      : recorder.dropped === 'engine'
        ? t('transport.takeDroppedEngine')
        : recorder.dropped === 'refused'
          ? t('transport.takeDroppedRefused')
          : recorder.lost > 0
            ? t('transport.takeLost', { n: recorder.lost })
            : recorder.dropped === 'empty'
              ? t('transport.takeEmpty')
              : null,
  )

  /** The target as it was when the take started: the play position moves on during the take, the target does not. */
  let takeTarget = $state<string | null>(null)
  $effect(() => {
    if (recorder.phase === 'idle') takeTarget = null
  })

  function onRecord() {
    if (recording) run({ type: 'record.stop' })
    else if (recorder.phase === 'idle') {
      takeTarget = recordTarget
      run({
        type: 'record.start',
        target: recordScene ? { at: 'scene', scene: recordScene.id } : { at: 'arrangement' },
        latency_ms: engine.status?.estimatedLatencyMs ?? null,
      })
    }
  }

  // What the tempo field says when its text is refused (#474): the range, never a silent return to the old value.
  let tempoError = $state(false)
  let tempoErrorTimer: ReturnType<typeof setTimeout> | undefined
  function showTempoError() {
    tempoError = true
    clearTimeout(tempoErrorTimer)
    tempoErrorTimer = setTimeout(() => (tempoError = false), 6000)
  }

  /** Applies the field's text. Refused text: kept and said while the field has the focus (Enter), put back when it loses it. */
  function commitTempo(leaving = false) {
    // Only a text the user changed counts: leaving the field untouched must not round a tempo with more than two decimals.
    const unchanged = bpm !== null && tempoDraft === formatTempo(bpm)
    const value = unchanged ? null : parseTempo(tempoDraft)
    if (!unchanged && value === null && tempoDraft.trim() !== '') {
      showTempoError()
      if (!leaving) return
    } else tempoError = false
    // A refused text stays the user's typing (Enter keeps it in the field), so leaving says the refusal again.
    tempoTyped = false
    if (value !== null && value !== bpm) run(setTempo(value))
    // A refused text on leaving, or an applied one, shows what the project holds.
    tempoDraft = bpm === null ? '' : formatTempo(bpm)
  }

  // --- tap tempo and the wheel (#195): a series of tempo changes is one history entry ---------------------

  /**
   * How long after its last tap or wheel notch a series stays one history entry: a little longer than the tap window of
   * `tap-tempo.ts` (a tap at exactly its limit still belongs to the series), shorter for the wheel.
   */
  const tapSeries = createSeries(run, TAP_RESET_MS + 100)
  const wheelSeries = createSeries(run, 600)
  let tapState: TapState = NO_TAPS
  /** What the tap button says to a screen reader: the tempo the last tap measured (the field shows it too). */
  let tapped = $state('')

  function onTap() {
    if (!ready) return
    wheelSeries.end()
    tapState = tap(tapState, performance.now())
    // A tap that starts a new series (the first, or after a pause) closes the history entry of the one before.
    if (tapState.taps.length === 1) tapSeries.end()
    if (tapState.bpm === null) return
    tapped = t('transport.tapped', { bpm: formatTempo(tapState.bpm) })
    // A tap that gives the same tempo changes nothing but still belongs to the series: it keeps the entry open.
    if (tapState.bpm !== bpm) tapSeries.apply(setTempo(tapState.bpm))
    else tapSeries.touch()
  }

  /** Anything but a tap closes the series, so an undo right after the last tap is not refused by an open group. */
  function endSeries(event: Event) {
    // The tap key (a held one repeats) and the modifier that goes with it belong to the series.
    if (event instanceof KeyboardEvent && (isTapChord(event) || ['Alt', 'Shift', 'Control', 'Meta'].includes(event.key))) return
    // The tap button and the tap entry of the top bar's more menu (#878) belong to the series too.
    if ((event.target as Element | null)?.closest?.('[data-tap], [data-testid="ctx-more-tap"]')) return
    tapSeries.end()
    wheelSeries.end()
  }

  /** Steps the tempo, one notch or one arrow press: the tempo field's text is the base when it is a valid tempo. */
  function stepBy(direction: 1 | -1, fine: boolean): number | null {
    const base = parseTempo(tempoDraft) ?? bpm
    return base === null ? null : stepTempo(base, direction, fine)
  }

  /** The wheel over the tempo field: up raises, Shift or Ctrl (Cmd) steps by 0.1. Listens non-passively to keep the page from scrolling. */
  function wheelTempo(node: HTMLElement) {
    const onWheel = (event: WheelEvent) => {
      // Some browsers turn Shift+wheel into a horizontal wheel: the notch is then in deltaX.
      const delta = event.deltaY || event.deltaX
      if (!ready || delta === 0) return
      event.preventDefault()
      const next = stepBy(delta < 0 ? 1 : -1, event.shiftKey || event.ctrlKey || event.metaKey)
      if (next === null) return
      tempoError = false
      tapSeries.end()
      if (next !== bpm) wheelSeries.apply(setTempo(next))
      tempoDraft = formatTempo(next)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return { destroy: () => node.removeEventListener('wheel', onWheel) }
  }

  function onTempoKey(event: KeyboardEvent) {
    if (event.key === 'Enter') commitTempo()
    else if (event.key === 'Escape') {
      tempoError = false
      tempoDraft = bpm === null ? '' : formatTempo(bpm)
      ;(event.currentTarget as HTMLElement).blur()
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const next = stepBy(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey || event.ctrlKey || event.metaKey)
      if (next === null) return
      tempoDraft = formatTempo(next)
      commitTempo()
    }
  }

  /** Sets the signature in force at the playhead (the starting one, or the change in force there). */
  /** Where the playhead stood when the numerator field took the focus: the signature typed is the one it showed then. */
  let editTick: number | null = null
  function editSignature(numerator: number, denominator: number, at: number = tick) {
    const edit = editSignatureAt(meterList, at, { numerator, denominator })
    if (!edit) return
    // A change it would leave inside a bar: the core refuses, and the refusal names its bar.
    run(edit.command)
  }

  function commitNumerator() {
    numeratorTyped = false
    const value = parseNumerator(numeratorDraft)
    const at = editTick ?? tick
    const shown = signatureOwner(meterList, at).signature
    if (value !== null && project.view && value !== shown.numerator) editSignature(value, shown.denominator, at)
    editTick = null
    numeratorDraft = meter === null ? '' : String(meter.numerator)
  }

  function onNumeratorKey(event: KeyboardEvent) {
    if (event.key === 'Enter') commitNumerator()
    else if (event.key === 'Escape') {
      numeratorDraft = meter === null ? '' : String(meter.numerator)
      ;(event.currentTarget as HTMLElement).blur()
    }
  }

  function onDenominator(event: Event) {
    const value = Number((event.currentTarget as HTMLSelectElement).value)
    if (meter && value !== meter.denominator) editSignature(meter.numerator, value)
  }

  function onQuantize(event: Event) {
    const value = (event.currentTarget as HTMLSelectElement).value
    const quantize = QUANTIZE_ORDER.find((q) => q === value)
    if (quantize && quantize !== settings?.launch_quantize) run(setLaunchQuantize(quantize))
  }

  /** The loop needs a region: a project without one gets the first bars, in the same history group. */
  function onLoop() {
    if (!settings) return
    if (settings.loop_region) {
      run(toggleLoop())
      return
    }
    inGroup(run, () => {
      run(setLoopRegion(0, barStartOf(meterList, DEFAULT_LOOP_BARS)))
      run(toggleLoop())
    })
  }

  /** One tap of the tap button, for the bar's more menu when the button has folded away (#878). */
  export function tapTempo() {
    onTap()
  }

  /** The loop button's action, for the bar's more menu when the button has folded away (#878). */
  export function toggleLoopRegion() {
    onLoop()
  }

  /**
   * A button's click handler. After a mouse click the button lets go of the focus, so the space
   * bar keeps toggling the transport instead of pressing the same button again; a key press
   * (`detail` 0) keeps the focus.
   */
  const press = (action: () => void) => (event: MouseEvent) => {
    action()
    if (event.detail > 0) (event.currentTarget as HTMLElement).blur()
  }

  // `:focus-visible` is not enough (it turns on at the first key press), so the origin of the focus is followed.
  onMount(() => {
    const stopOrigin = trackFocusOrigin()
    window.addEventListener('keydown', endSeries, true)
    window.addEventListener('pointerdown', endSeries, true)
    return () => {
      stopOrigin?.()
      window.removeEventListener('keydown', endSeries, true)
      window.removeEventListener('pointerdown', endSeries, true)
      tapSeries.end()
      wheelSeries.end()
    }
  })

  function onSpace(event: KeyboardEvent) {
    if (tapShortcut(event) && ready && !ui.helpOpen) {
      event.preventDefault()
      onTap()
      return
    }
    if (event.code !== 'Space' || !ready || ignoreKeyEvent(event) || ui.helpOpen) return
    // A text field or a keyboard-focused control keeps the space bar (`spaceTogglesTransport`); a clicked one does not.
    if (!spaceTogglesTransport(event.target)) return
    event.preventDefault()
    if (playing) {
      // Pause: stops where the playhead is and keeps the marker, so the next Space resumes from here and Stop still goes back to the marker (#360).
      run(pause(tick))
    } else run(play())
  }
</script>

<svelte:window onkeydown={onSpace} />

<div class="transport" role="group" aria-label={t('transport.label')} data-testid="transport" title={ready ? undefined : t('transport.needsAudio')}>
  <button
    class="tool"
    disabled={!ready}
    aria-label={t('transport.rewind')}
    title={t('transport.rewind')}
    data-testid="transport-rewind"
    onclick={press(() => run(seek(0)))}
  >
    <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"
      ><path d="M2 1.5 V12.5 M12 1.5 L5 7 L12 12.5 Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg
    >
  </button>
  <button
    class="tool"
    class:playing
    disabled={!ready}
    aria-pressed={playing}
    aria-label={t('transport.play')}
    title={withShortcut(t('transport.play'), ['Space'])}
    data-testid="transport-play"
    onclick={press(() => run(play()))}
  >
    <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"
      ><path d="M3 1.5 L12 7 L3 12.5 Z" fill={playing ? 'var(--fk-play)' : 'currentColor'} /></svg
    >
  </button>
  <button
    class="tool"
    disabled={!ready}
    aria-label={t('transport.stop')}
    title={t('transport.stopHint')}
    data-testid="transport-stop"
    onclick={press(() => run(stop()))}
    ondblclick={() => run(allSoundOff())}
  >
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="1" fill="currentColor" /></svg>
  </button>
  <button
    class="tool"
    class:on={detached}
    disabled={!ready}
    aria-pressed={detached}
    aria-label={t('transport.backToArrangement')}
    title={detached ? t('transport.backToArrangementHint') : t('transport.backToArrangementIdle')}
    data-testid="transport-back-to-arrangement"
    onclick={press(() => run(backToArrangement()))}
  >
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"><path d="M2 4 H14 M2 8 H14 M2 12 H8 M12 14 L9 11 L12 8" /></svg
    >
  </button>
  <button
    class="tool"
    class:recording
    disabled={recordBlocked !== null && !recording}
    aria-pressed={recording}
    aria-label={t('transport.record')}
    title={recordTitle}
    data-testid="transport-record"
    onclick={press(onRecord)}
  >
    <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.5" fill="var(--fk-rec)" /></svg>
  </button>
  <!-- A live region present from the start, filled when a take ends: one inserted already filled is not announced (#1085). -->
  <span class="sr-only" role="status" data-testid="transport-record-said">{takeNotice ?? ''}</span>
  {#if takeNotice}
    <span class="rec-target warn" data-testid="transport-record-notice" aria-hidden="true" title={takeNotice}>{takeNotice}</span>
  {:else if recording || (armedMidi.length > 0 && recordBlocked === null)}
    <!-- The target, shown before the take starts (spec § 4.1), and the count-in while it runs. -->
    <span class="rec-target" class:live={recording} class:sr-only={hideTarget && !recording} data-testid="transport-record-target" aria-live="polite">
      {countingIn ? t('transport.countIn') : recording ? (takeTarget ?? recordTarget) : recordTarget}
    </span>
  {/if}
  <button
    class="tool"
    class:on={settings?.loop_enabled}
    hidden={hideToggles}
    data-folds
    disabled={!ready}
    aria-pressed={settings?.loop_enabled ?? false}
    aria-label={loopName}
    title={loopName}
    data-testid="transport-loop"
    onclick={press(onLoop)}
  >
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"
      ><path d="M3 6 V5 a2 2 0 0 1 2-2 h7 M10 1 l2 2 -2 2 M13 10 v1 a2 2 0 0 1-2 2 H4 M6 15 l-2-2 2-2" /></svg
    >
  </button>
  <button
    class="tool"
    class:on={settings?.metronome.enabled}
    hidden={hideToggles}
    data-folds
    disabled={!ready}
    aria-pressed={settings?.metronome.enabled ?? false}
    aria-label={t('transport.metronome')}
    title={t('transport.metronome')}
    data-testid="transport-metronome"
    onclick={press(() => run(setMetronome(!settings?.metronome.enabled)))}
  >
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"
      ><path d="M5.5 14.5 L7 2 H9 L10.5 14.5 Z M8 11 L11.5 4.5" /></svg
    >
  </button>

  <dl class="readouts">
    <div>
      <dt class="sr-only">{t('transport.position')}</dt>
      <dd class="value pos" data-testid="transport-position">{position}</dd>
    </div>
    <div>
      <dt class="sr-only">{t('transport.time')}</dt>
      <dd class="value muted" data-testid="transport-time">{clock}</dd>
    </div>
  </dl>

  <label class="field">
    <span class="sr-only">{t('transport.tempo')}</span>
    <input
      class="value tempo"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      size="6"
      disabled={!ready}
      aria-label={t('transport.tempo')}
      title={t('transport.tempo')}
      aria-invalid={tempoError}
      aria-describedby={tempoError ? 'tempo-error' : undefined}
      data-testid="transport-tempo"
      use:wheelTempo
      bind:value={tempoDraft}
      onfocus={() => {
        tempoFocus = true
        tempoTyped = false
      }}
      oninput={(event) => {
        tempoTyped = !isHistoryInput(event)
      }}
      onblur={() => {
        // Only text the user typed is applied on leaving: a text the browser's own undo put back is not their edit (#1175).
        if (tempoTyped) commitTempo(true)
        else {
          tempoError = false
          tempoDraft = bpm === null ? '' : formatTempo(bpm)
        }
        tempoFocus = false
        tempoTyped = false
      }}
      onkeydown={onTempoKey}
    />
    {#if tempoError}
      <span class="tempo-error" id="tempo-error" role="alert" data-testid="tempo-error">{t('transport.tempoRange', { min: MIN_TEMPO, max: MAX_TEMPO })}</span>
    {/if}
  </label>
  <button
    class="tool tap"
    data-tap
    hidden={hideTap}
    data-folds
    disabled={!ready}
    title={withShortcut(t('transport.tapHint'), ['Alt', 'T'])}
    data-testid="transport-tap"
    onclick={press(onTap)}
  >
    {t('transport.tap')}
  </button>
  <span class="sr-only" role="status" data-testid="transport-tapped">{tapped}</span>

  <div
    class="field"
    role="group"
    aria-label={owner?.tick != null ? t('signature.fieldsFrom', { bar: barNumberOf(meterList, owner.tick) }) : t('transport.signature')}
    title={owner?.tick != null ? t('signature.fieldsFrom', { bar: barNumberOf(meterList, owner.tick) }) : undefined}
    hidden={hideSignature}
    data-folds
    data-testid="transport-signature"
  >
    <input
      class="value sig"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      size="2"
      disabled={!ready}
      aria-label={t('transport.numerator')}
      title={t('transport.numerator')}
      data-testid="transport-numerator"
      bind:value={numeratorDraft}
      onfocus={() => {
        numeratorFocus = true
        numeratorTyped = false
        editTick = tick
      }}
      oninput={(event) => {
        numeratorTyped = !isHistoryInput(event)
      }}
      onblur={() => {
        // As for the tempo: a text the browser's own undo put back is not applied on leaving (#1175).
        if (numeratorTyped) commitNumerator()
        else {
          editTick = null
          numeratorDraft = meter === null ? '' : String(meter.numerator)
        }
        numeratorFocus = false
        numeratorTyped = false
      }}
      onkeydown={onNumeratorKey}
    />
    <span class="unit" aria-hidden="true">/</span>
    <select
      class="value"
      disabled={!ready}
      aria-label={t('transport.denominator')}
      title={t('transport.denominator')}
      data-testid="transport-denominator"
      value={String(signature.denominator)}
      onchange={onDenominator}
    >
      {#each DENOMINATORS as d (d)}<option value={String(d)}>{d}</option>{/each}
    </select>
  </div>

  <ScalePicker disabled={!ready} folded={hideScale} />

  <label class="field" hidden={hideQuantize} data-folds>
    <span class="sr-only">{t('transport.launchQuantize')}</span>
    <select
      class="value quant"
      disabled={!ready}
      aria-label={t('transport.launchQuantize')}
      title={t('transport.launchQuantizeHint')}
      data-testid="transport-quantize"
      value={settings?.launch_quantize ?? 'bar'}
      onchange={onQuantize}
    >
      {#each QUANTIZE_ORDER as q (q)}<option value={q}>{t(`transport.quantize.${q}` satisfies MessageKey)}</option>{/each}
    </select>
  </label>
</div>

<style>
  .transport {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    flex: none;
    gap: var(--fk-space-1);
  }
  .tool {
    width: 30px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid transparent;
    border-radius: var(--fk-radius-panel);
    background: var(--fk-surface-2);
    color: var(--fk-text);
    cursor: pointer;
  }
  .tool[hidden] {
    display: none;
  }
  .tool:hover:not(:disabled) {
    border-color: var(--fk-line);
  }
  .tool {
    position: relative;
  }
  /*
   * One voice: the on state of a toggle is a fill and a frame in the text colour with a dot in the
   * corner (never a hue); playback running is the one green, with its triangle; violet stays for
   * selection, focus, the main action and Boost.
   */
  .tool.on,
  .tool.on:hover:not(:disabled) {
    background: var(--fk-text);
    border-color: var(--fk-text);
    color: var(--fk-bg);
  }
  .tool.on::after {
    content: '';
    position: absolute;
    top: 3px;
    right: 3px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }
  .tool.playing,
  .tool.playing:hover:not(:disabled) {
    background: color-mix(in srgb, var(--fk-play) 22%, transparent);
    border-color: var(--fk-play);
  }
  .tool.playing::after {
    content: none;
  }
  /* Recording: the red of the dot frames the button (the pressed state and the words say it too). */
  .tool.recording,
  .tool.recording:hover:not(:disabled) {
    background: color-mix(in srgb, var(--fk-rec) 22%, transparent);
    border-color: var(--fk-rec);
  }
  .rec-target {
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    color: var(--fk-text-muted);
  }
  .rec-target.live,
  .rec-target.warn {
    color: var(--fk-text);
  }
  .tool.tap {
    width: auto;
    min-width: 28px;
    padding: 0 var(--fk-space-1);
    font-size: 11px;
  }
  .tool:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .readouts {
    display: flex;
    flex-direction: column;
    margin: 0 var(--fk-space-1) 0 var(--fk-space-2);
    line-height: 1.15;
    color: var(--fk-text-muted);
  }
  .readouts dd {
    margin: 0;
    white-space: nowrap;
  }
  .pos {
    font-size: 14px;
    font-weight: 500;
    color: var(--fk-text);
  }
  .muted {
    font-size: 11px;
  }
  .field[hidden] {
    display: none;
  }
  .field {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: var(--fk-space-1);
    position: relative;
  }
  /* The range a refused tempo must fit, under the field: text on a surface, the record hue only on its border. */
  .tempo-error {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 30;
    width: max-content;
    max-width: 260px;
    padding: var(--fk-space-2) var(--fk-space-3);
    border: 1px solid var(--fk-rec);
    border-radius: var(--fk-radius-panel);
    background: var(--fk-surface);
    color: var(--fk-text);
    font-size: 12px;
    line-height: 1.4;
    box-shadow: var(--fk-shadow-float);
  }
  select.quant {
    width: 100px;
    padding: 0 var(--fk-space-1);
    font-size: 11px;
  }
  .unit {
    font-size: 11px;
    color: var(--fk-text-muted);
  }
  input.value,
  select.value {
    height: 28px;
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-panel);
    background: var(--fk-bg);
    font-size: 13px;
    padding: 0 var(--fk-space-2);
    text-align: center;
  }
  input.tempo {
    width: 52px;
    font-weight: 500;
  }
  input.sig {
    width: 30px;
    padding: 0;
  }
  select.value:disabled,
  input.value:disabled {
    opacity: 0.45;
  }
  /* The top bar is full at this width (the back-to-arrangement button joined the tools): tighter tools. */
  @media (max-width: 1399px) {
    .tool {
      width: 28px;
    }
    select.quant {
      width: 84px;
    }
    .field {
      margin-left: 2px;
    }
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
