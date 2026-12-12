<script lang="ts">
  /**
   * The level panel (#201): the peak and RMS of ranges of bars measured offline by "Measure level" (the arrangement's
   * "…" menu, Alt+Shift+M, the command palette), newest first, all of the session (the list scrolls). Not modal: the
   * arrangement stays usable. Each reading says how far its RMS is from the reading it names ("vs All tracks, bars 9–16"),
   * and "Measure without" renders the bars once more with a track left out of that render only (#1139). Escape inside it
   * closes it; the readings stay until cleared or another project opens.
   */
  import { untrack } from 'svelte'
  import { useStores } from '../../lib/stores'
  import { isTextTarget, measureShortcut } from '../../lib/keyboard'
  import { formatDb, formatDelta, type LevelReading, type ReadingState } from '../../lib/measure/level-readings.svelte'
  import { againstText, barsText, readingsText, stateText } from '../../lib/measure/readings-text'
  import type { MessageKey } from '../../lib/i18n'

  const { ui, project, levelReadings: readings } = useStores()
  const t = ui.t

  // A project opened or started: the readings were of another song.
  $effect(() => {
    void project.openedRev
    untrack(() => readings.reset())
  })

  const bars = (from: number, to: number) => barsText(t, from, to)
  const context = (r: ReadingState) => stateText(t, r)
  const against = (r: LevelReading) => againstText(t, r)

  /** What the copy button last did, said in the live region until the next measure or copy. */
  let copyNote = $state<MessageKey | { key: MessageKey; n: number } | null>(null)
  async function copyReadings() {
    const n = readings.readings.length
    const text = readingsText(readings.readings, t)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      copyNote = { key: 'measure.copied', n }
    } catch {
      copyNote = 'measure.copyFailed'
    }
  }
  $effect(() => {
    void readings.running
    void readings.readings.length
    untrack(() => (copyNote = null))
  })

  /** What the live region says: the measure that runs, its failure, or the newest reading. */
  const said = $derived.by(() => {
    if (copyNote && !readings.running) return typeof copyNote === 'string' ? t(copyNote) : t(copyNote.key, { n: copyNote.n })
    if (readings.running) return t('measure.running', { from: readings.running.fromBar, to: readings.running.toBar })
    if (readings.failure) return t(readings.failure)
    const last = readings.readings[0]
    if (!last) return ''
    if (last.without.length > 0 && last.rmsDelta !== null) {
      return t('measure.saidWithout', {
        from: last.fromBar,
        to: last.toBar,
        names: last.without.join(', '),
        rms: formatDb(last.rmsDb),
        gap: formatDelta(last.rmsDelta),
      })
    }
    return t('measure.said', { from: last.fromBar, to: last.toBar, peak: formatDb(last.peakDb), rms: formatDb(last.rmsDb) })
  })

  /** The bars "Measure again" measures: the newest reading's. */
  const again = $derived(readings.readings[0] ?? null)

  /** Alt+Shift+M, in every view and wherever the focus is (a field included): measures the bars of the fields, once per press (#1087). */
  function onWindowKeyDown(event: KeyboardEvent) {
    if (!measureShortcut(event)) return
    // A text field of the page keeps its key (Option+Shift+M types a character on some layouts); the panel's own fields do not.
    if (isTextTarget(event.target) && !(event.target as Element).closest?.('[data-testid="level-panel"]')) return
    event.preventDefault()
    if (event.repeat || document.querySelector('[aria-modal="true"]')) return
    void readings.measureChosen()
  }

  function onFieldKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void readings.measureChosen()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    readings.close()
    document.getElementById('fk-main')?.focus()
  }
</script>

<svelte:window onkeydown={onWindowKeyDown} />

{#if readings.open}
  <!-- Escape closes the panel from any of its controls. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section class="panel" aria-labelledby="fk-level-title" data-testid="level-panel" onkeydown={onKeyDown}>
    <header>
      <h2 id="fk-level-title">{t('measure.title')}</h2>
      <button class="icon" aria-label={t('measure.close')} title={t('measure.close')} onclick={() => readings.close()} data-testid="level-close">✕</button>
    </header>
    <p class="hint">{t('measure.hint')}</p>
    <fieldset class="range-fields" disabled={!!readings.running}>
      <legend class="sr">{t('measure.range')}</legend>
      <label>
        {t('measure.from')}
        <input
          type="number"
          inputmode="numeric"
          min="1"
          step="1"
          value={readings.fromText}
          oninput={(e) => readings.setFrom(e.currentTarget.value)}
          onkeydown={onFieldKeyDown}
          aria-invalid={readings.chosen === null}
          data-testid="level-from"
        />
      </label>
      <label>
        {t('measure.to')}
        <input
          type="number"
          inputmode="numeric"
          min="1"
          step="1"
          value={readings.toText}
          oninput={(e) => readings.setTo(e.currentTarget.value)}
          onkeydown={onFieldKeyDown}
          aria-invalid={readings.chosen === null}
          data-testid="level-to"
        />
      </label>
      <button class="primary" disabled={readings.chosen === null} onclick={() => void readings.measureChosen()} data-testid="level-measure"
        >{t('measure.start')}</button
      >
    </fieldset>
    {#if readings.tracks.length > 0}
      <fieldset class="range-fields" disabled={!!readings.running}>
        <button disabled={readings.chosen === null} onclick={() => void readings.measureChosenWithout()} data-testid="level-without"
          >{t('measure.without')}</button
        >
        <select
          aria-label={t('measure.withoutTrack')}
          value={readings.withoutId}
          onchange={(e) => readings.chooseWithout(e.currentTarget.value)}
          data-testid="level-without-track"
        >
          {#each readings.tracks as track (track.id)}
            <option value={track.id}>{track.name}</option>
          {/each}
        </select>
      </fieldset>
    {/if}
    <p class="status" class:warn={readings.failure && !readings.running} role="status" data-testid="level-status">{said}</p>
    {#if readings.readings.length > 0}
      <div class="readings" data-testid="level-scroll">
        <table data-testid="level-readings">
          <thead>
            <tr>
              <th scope="col"><span class="sr">{t('measure.title')}</span></th>
              <th scope="col" class="num">{t('measure.peak')}</th>
              <th scope="col" class="num">{t('measure.rms')}</th>
              <th scope="col" class="num" title={t('measure.deltaHint')}>{t('measure.delta')}</th>
            </tr>
          </thead>
          <tbody>
            {#each readings.readings as r (r.id)}
              <tr data-testid="level-reading" data-peak={r.peakDb ?? ''} data-rms={r.rmsDb ?? ''}>
                <th scope="row">
                  <span class="range">{bars(r.fromBar, r.toBar)}</span>
                  <span class="context">{context(r)}</span>
                  {#if r.reference}<span class="context" data-testid="level-reference">{against(r)}</span>{/if}
                  {#if r.limiterDb > 0.05}<span class="context warn">{t('measure.limiter', { db: formatDb(r.limiterDb) })}</span>{/if}
                </th>
                <td class="num">{formatDb(r.peakDb)}</td>
                <td class="num">{formatDb(r.rmsDb)}</td>
                <td class="num" data-testid="level-delta">{r.rmsDelta === null ? '' : formatDelta(r.rmsDelta)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="unit">{t('measure.unit')}</p>
    {:else if !readings.running}
      <p class="hint">{t('measure.empty')}</p>
    {/if}
    <div class="actions">
      {#if readings.running}
        <button onclick={() => readings.cancel()} data-testid="level-cancel">{t('measure.cancel')}</button>
      {:else}
        <button disabled={readings.readings.length === 0} title={t('measure.copyHint')} onclick={() => void copyReadings()} data-testid="level-copy"
          >{t('measure.copy')}</button
        >
        <button disabled={readings.readings.length === 0} onclick={() => readings.clear()} data-testid="level-clear">{t('measure.clear')}</button>
        {#if again}
          <button
            class="primary"
            title={t('measure.againHint', { from: again.fromBar, to: again.toBar })}
            onclick={() => void readings.measure(again.fromBar, again.toBar)}
            data-testid="level-again">{t('measure.again')}</button
          >
        {/if}
      {/if}
    </div>
  </section>
{/if}

<style>
  .panel {
    position: fixed;
    right: var(--fk-space-4);
    bottom: var(--fk-space-4);
    z-index: 40;
    width: min(360px, calc(100vw - 2 * var(--fk-space-4)));
    max-height: min(480px, calc(100dvh - 2 * var(--fk-space-4)));
    overflow: auto;
    padding: var(--fk-space-3) var(--fk-space-4);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-panel);
    background: var(--fk-surface);
    box-shadow: var(--fk-shadow-float);
    font-size: 13px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--fk-space-2);
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  p {
    margin: var(--fk-space-1) 0;
  }
  .hint,
  .unit {
    font-size: 12px;
    color: var(--fk-text-muted);
  }
  .unit {
    text-align: right;
  }
  .range-fields {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--fk-space-2);
    margin: var(--fk-space-2) 0 0;
    padding: 0;
    border: 0;
  }
  .range-fields label {
    display: flex;
    align-items: center;
    gap: var(--fk-space-1);
    font-size: 12px;
  }
  .range-fields input {
    width: 4.5em;
    height: 28px;
    padding: 0 var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: transparent;
    color: var(--fk-text);
    font: inherit;
    font-family: var(--fk-font-mono);
  }
  .range-fields input[aria-invalid='true'] {
    border-color: var(--fk-accent);
  }
  .status:empty {
    display: none;
  }
  .warn {
    color: var(--fk-accent);
  }
  .readings {
    max-height: 240px;
    overflow: auto;
    margin-top: var(--fk-space-2);
  }
  .range-fields select {
    height: 28px;
    max-width: 12em;
    padding: 0 var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: var(--fk-surface);
    color: var(--fk-text);
    font: inherit;
    font-size: 12px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    padding: var(--fk-space-1) var(--fk-space-1);
    border-bottom: 1px solid var(--fk-line);
    text-align: left;
    vertical-align: top;
  }
  thead th {
    font-size: 12px;
    font-weight: 600;
    color: var(--fk-text-muted);
  }
  tbody th {
    font-weight: normal;
  }
  .num {
    text-align: right;
    font-family: var(--fk-font-mono);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  thead .num {
    font-family: inherit;
  }
  .range {
    display: block;
    font-weight: 600;
  }
  .context {
    display: block;
    font-size: 12px;
    color: var(--fk-text-muted);
  }
  .context.warn {
    color: var(--fk-accent);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--fk-space-2);
    margin-top: var(--fk-space-2);
  }
  button {
    height: 28px;
    padding: 0 var(--fk-space-3);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: transparent;
    color: var(--fk-text);
    font-size: 12px;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    background: var(--fk-surface-2);
  }
  button:disabled {
    color: var(--fk-text-muted);
    cursor: default;
  }
  button.icon {
    width: 28px;
    padding: 0;
    border-color: transparent;
  }
  button.primary {
    border-color: var(--fk-accent);
    background: var(--fk-accent);
    color: var(--fk-on-accent);
    font-weight: 600;
  }
  button.primary:hover:not(:disabled) {
    background: var(--fk-accent-strong);
  }
</style>
