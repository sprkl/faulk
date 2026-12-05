<script lang="ts">
  /**
   * The level Sluice's detection sees, in dB, with the gate's two thresholds marked on it (#1104): the bar grows from the left, the
   * opening mark and the closing mark stand on the same scale, and the number in mono says the level (the bar alone is not the
   * information). The level is the engine's own (the card's readout, a peak meter with a slow fall), never computed here.
   */
  import { meterShare, SOURCE_METER_MAX_DB, SOURCE_METER_MIN_DB } from '../sluice'

  let {
    levelDb,
    openDb,
    closeDb,
    label,
    hint,
    openLabel,
    closeLabel,
    noneLabel,
  }: {
    /** The level in decibels, or null when the engine reports none. */
    levelDb: number | null
    /** The opening threshold and the closing one, as the gate uses them (the closing one is never above the opening one). */
    openDb: number
    closeDb: number
    label: string
    hint: string
    openLabel: string
    closeLabel: string
    noneLabel: string
  } = $props()

  const share = $derived(levelDb === null ? 0 : meterShare(levelDb))
  const text = $derived(levelDb === null ? '–' : `${levelDb <= SOURCE_METER_MIN_DB - 0.05 ? '<' : ''}${levelDb.toFixed(1).replace('-', '−')}`)
  const description = $derived(`${openLabel}. ${closeLabel}.`)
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
    <span class="mark open" style:--at={meterShare(openDb)} title={openLabel} data-testid="source-mark-open" data-db={openDb}></span>
    <span class="mark close" style:--at={meterShare(closeDb)} title={closeLabel} data-testid="source-mark-close" data-db={closeDb}></span>
  </div>
  <span class="value" data-testid="source-meter-value">{text} dB</span>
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
  .value {
    min-width: 9ch;
    text-align: right;
    font-family: var(--fk-font-mono);
    font-size: 11px;
  }
</style>
