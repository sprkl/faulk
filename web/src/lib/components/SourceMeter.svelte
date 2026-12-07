<script lang="ts">
  /**
   * The level Sluice's detection sees, in dB, with the gate's two thresholds marked on it (#1104): the bar grows from the left, the
   * opening mark and the closing mark stand on the same scale, and the number in mono says the level (the bar alone is not the
   * information). The level is the engine's own: the value the gate compared with its thresholds at the report, so it agrees with the
   * state the card shows (#1153). The recent peak, the engine's too (a slow fall, so a short hit survives between two reports), is only a
   * short mark inside the bar, said in the accessible text; the number is never the peak. Nothing is computed here.
   */
  import { levelText, meterShare, SOURCE_METER_MAX_DB, SOURCE_METER_MIN_DB } from '../sluice'

  let {
    levelDb,
    peakDb = null,
    openDb,
    closeDb,
    label,
    hint,
    openLabel,
    closeLabel,
    noneLabel,
    peakLabel = '',
  }: {
    /** The level in decibels, or null when the engine reports none. */
    levelDb: number | null
    /** The recent peak in decibels, or null when the engine reports none. */
    peakDb?: number | null
    /** The opening threshold and the closing one, as the gate uses them (the closing one is never above the opening one). */
    openDb: number
    closeDb: number
    label: string
    hint: string
    openLabel: string
    closeLabel: string
    noneLabel: string
    /** The peak said in words ("Recent peak −14.0 dB"), for the accessible text and the mark's title. */
    peakLabel?: string
  } = $props()

  const share = $derived(levelDb === null ? 0 : meterShare(levelDb))
  const text = $derived(levelDb === null ? '–' : levelText(levelDb))
  const description = $derived(`${peakDb === null ? '' : `${peakLabel}. `}${openLabel}. ${closeLabel}.`)
</script>

<div class="src" title={hint} data-testid="source-meter">
  <span class="name">{label}</span>
  <div
    class="bar"
    role="meter"
    aria-label={label}
    aria-valuemin={SOURCE_METER_MIN_DB}
    aria-valuemax={SOURCE_METER_MAX_DB}
    aria-valuenow={levelDb === null ? undefined : Math.round(Math.min(SOURCE_METER_MAX_DB, Math.max(SOURCE_METER_MIN_DB, levelDb)))}
    aria-valuetext={`${levelDb === null ? noneLabel : `${text} dB`}. ${description}`}
  >
    <span class="fill" style:--f={share}></span>
    {#if peakDb !== null}
      <span class="peak" style:--at={meterShare(peakDb)} title={peakLabel} data-testid="source-peak" data-db={peakDb}></span>
    {/if}
    <span class="mark open" style:--at={meterShare(openDb)} title={openLabel} data-testid="source-mark-open" data-db={openDb}></span>
    <span class="mark close" style:--at={meterShare(closeDb)} title={closeLabel} data-testid="source-mark-close" data-db={closeDb}></span>
  </div>
  <span class="value" data-testid="source-meter-value" data-db={levelDb}>{text} dB</span>
</div>

<style>
  .src {
    display: flex;
    align-items: center;
    gap: var(--fk-space-2);
    min-width: 0;
  }
  .name {
    color: var(--fk-text-muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .bar {
    position: relative;
    flex: 1;
    min-width: 80px;
    height: 10px;
    border-radius: var(--fk-radius-work);
    background: var(--fk-surface-2);
  }
  .fill {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--fk-text-muted);
    transform-origin: left;
    transform: scaleX(var(--f, 0));
    mask-image: repeating-linear-gradient(to right, var(--fk-text) 0 2px, transparent 2px 3px);
  }
  /* Two marks that reach out of the bar: a solid one for the opening threshold, a dashed one for the closing one (never the colour alone). */
  .mark {
    position: absolute;
    top: -3px;
    bottom: -3px;
    left: calc(var(--at, 0) * 100%);
    width: 0;
    border-left: 2px solid var(--fk-text);
    pointer-events: auto;
  }
  .mark.close {
    border-left-style: dashed;
    border-left-width: 2px;
  }
  /* The recent peak: a short mark that stays inside the bar, unlike the thresholds' marks that reach out of it (never the colour alone). */
  .peak {
    position: absolute;
    top: 2px;
    bottom: 2px;
    left: calc(var(--at, 0) * 100%);
    width: 0;
    border-left: 2px solid var(--fk-text);
    opacity: 0.6;
    transform: translateX(-1px);
    pointer-events: none;
  }
  .value {
    min-width: 9ch;
    text-align: right;
    font-family: var(--fk-font-mono);
    font-size: 11px;
  }
</style>
