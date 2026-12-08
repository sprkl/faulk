<script lang="ts">
  /**
   * One device of the chain: its name, bypass, and for an effect (audio or MIDI) its place in the chain and its
   * removal, its presets (#191), then one control per parameter of its descriptor (`ParamControl`). Generic: no device
   * has a panel of its own. Every action is a command (`device-commands.ts`).
   */
  import { onDestroy, tick } from 'svelte'
  import ParamControl from '../../lib/components/ParamControl.svelte'
  import ReductionMeter from '../../lib/components/ReductionMeter.svelte'
  import SourceMeter from '../../lib/components/SourceMeter.svelte'
  import PresetBar from './PresetBar.svelte'
  import ContourCurve from './ContourCurve.svelte'
  import { setDeviceParam } from '../../lib/device-commands'
  import { setSidechain, sourceOptions, sourceUnheard } from '../../lib/sidechain'
  import {
    gateHolding,
    gateState,
    thresholdLabelKeys,
    SLUICE_LEVEL_READOUT,
    SLUICE_PEAK_READOUT,
    SLUICE_STATE_READOUT,
    sourceLevel,
    thresholdMarks,
  } from '../../lib/sluice'
  import { createLane, createMasterLane } from '../../lib/automation-commands'
  import { cardGestures, controlGroups, curveRate } from '../../lib/contour/card'
  import { cardActions, type ChainEntry } from '../../lib/project/chain'
  import { deviceText, labelKey, shownParams, type ParamDescriptor } from '../../lib/devices'
  import { MASTER_METER, useStores } from '../../lib/stores'
  import type { MenuItem } from '../../lib/context-menu'

  let { entry, chain, master = false, track }: { entry: ChainEntry; chain: readonly ChainEntry[]; master?: boolean; track?: string } = $props()

  const { ui, dispatcher, automated, project, meters, engine } = useStores()
  const t = ui.t

  const descriptor = $derived(entry.descriptor)
  const name = $derived(descriptor?.name ?? entry.kind ?? t('devices.unknown'))
  const bypassed = $derived(!entry.device.enabled)
  // An audio or a MIDI effect moves (within its section) and is removed; the instrument does neither.
  const isEffect = $derived(entry.section !== 'instrument')
  const actions = $derived(cardActions(chain, entry))
  // The Compressor and Ceiling show the gain they take off (the engine reports the largest reduction of the strip's enabled devices).
  const reduces = $derived(entry.kind === 'faulk.compressor' || entry.kind === 'faulk.ceiling')
  const reduction = $derived(bypassed ? 0 : meters.snap(master ? MASTER_METER : (track ?? MASTER_METER)).reductionDb)
  // Sluice (#158) shows its own state and reduction: the gate reports them in its readout, not through the strip's largest reduction.
  const gate = $derived(entry.kind === 'faulk.sluice')
  const gateNow = $derived(bypassed ? null : gateState(meters.readout(entry.id, SLUICE_STATE_READOUT)))
  // The meter's scale is the gate's depth (at least a few decibels), so a 12 dB gate fills its bar.
  const gateScale = $derived(Math.max(6, entry.device.params.depth ?? descriptor?.params.find((p) => p.key === 'depth')?.default ?? 24))
  // A device that can listen to another track (#952, the Compressor, Sluice) chooses it here, on a track's chain only: the master's listens to the mix.
  const keyed = $derived(!!descriptor?.sidechain && !master && !!track)
  const sources = $derived(keyed && track && project.view ? sourceOptions(project.view.project, track, t) : [])
  const source = $derived(entry.device.sidechain ?? '')
  // A source that is not heard (muted, a solo elsewhere) still triggers the detection: the card says so.
  const unheard = $derived(
    source && project.view && sourceUnheard(project.view.project, project.soloed, source) ? (sources.find((o) => o.id === source)?.label ?? null) : null,
  )
  /**
   * The device's name for the accessible name of a setting whose label another device of the chain also has (#1104: the master's
   * Compressor and Ceiling both have an "Anticipation"), else undefined: a lone label keeps its plain name.
   */
  function scopeOf(param: ParamDescriptor): string | undefined {
    if (!descriptor) return undefined
    const own = deviceText(ui.lang, labelKey(descriptor, param.key)) ?? param.key
    const shared = chain.some(
      (other) =>
        other.id !== entry.id &&
        other.descriptor !== null &&
        other.descriptor.params.some((p) => (deviceText(ui.lang, labelKey(other.descriptor!, p.key)) ?? p.key) === own),
    )
    return shared ? name : undefined
  }
  /** The source chosen in the select: one command; a refused one (a loop) leaves the select on what the project holds. */
  async function chooseSource(select: HTMLSelectElement) {
    dispatcher.run(setSidechain(entry.id, select.value || null))
    await tick()
    select.value = source
  }
  // Contour draws its response curve and the spectrum of its output above its controls (#156).
  const curve = $derived(entry.kind === 'faulk.contour')
  /** A parameter's value as the controls show it: an automation lane's, else the project's, else the default. */
  const valueOf = (key: string): number =>
    automated.device(entry.id, key) ?? entry.device.params[key] ?? descriptor?.params.find((p) => p.key === key)?.default ?? 0

  // Sluice's detection level (#1104) is the engine's, read from its readout: the value the gate compared at the report, so it agrees with
  // the state (#1153); its recent peak is a separate mark. The two thresholds are marked on the same scale. An open gate under its closing
  // threshold is in its hold, and the state says so.
  const levelNow = $derived(bypassed ? null : sourceLevel(meters.readout(entry.id, SLUICE_LEVEL_READOUT)))
  const peakNow = $derived(bypassed ? null : sourceLevel(meters.readout(entry.id, SLUICE_PEAK_READOUT)))
  const marks = $derived(thresholdMarks(valueOf('threshold'), valueOf('close')))
  const inverted = $derived(valueOf('invert') >= 0.5)
  const holding = $derived(gate && gateHolding(gateNow, levelNow, marks, inverted))
  // The inverted gate turns the sound down at the opening threshold: its marks are named for what it does, matching the state shown.
  const markKeys = $derived(thresholdLabelKeys(inverted))

  // A chip of the mixer or of a track header asked for this device (#1104): the card scrolls to itself and takes the focus. It runs when
  // the card mounts (the panel opens after the request) and when a request lands on a card already there; a stale one is dropped.
  let card = $state<HTMLElement | null>(null)
  $effect(() => {
    // The effect reads the request, so a new one reruns it.
    if (!ui.deviceRequest || !card) return
    if (!ui.takeDeviceRequest(entry.id)) return
    const el = card
    void tick().then(() => {
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      el.focus({ preventScroll: true })
    })
  })

  // A knob drag is one history group: one undo takes it back whole. Contour's curve (#156) has its own, and either one
  // beginning ends the other's: the curve's wheel rest never cuts a knob's drag.
  const gestures = cardGestures((command, options) => dispatcher.run(command, options))
  const gesture = gestures.knobs
  const curveGesture = gestures.curve
  onDestroy(() => gestures.end())

  /** The right click on the card (#524): bypass, and for an effect its place in the chain and its removal. A control inside answers for itself. */
  function onContextMenu(event: MouseEvent) {
    if (event.defaultPrevented) return
    const items: MenuItem[] = [
      { id: 'bypass', label: t('devices.bypass', { name }), detail: bypassed ? '✓' : undefined, run: () => dispatcher.run(actions.bypass) },
    ]
    if (isEffect) {
      items.push(
        {
          id: 'move-left',
          label: t('devices.moveLeft', { name }),
          disabled: actions.moveLeft === null,
          separator: true,
          run: () => actions.moveLeft && dispatcher.run(actions.moveLeft),
        },
        {
          id: 'move-right',
          label: t('devices.moveRight', { name }),
          disabled: actions.moveRight === null,
          run: () => actions.moveRight && dispatcher.run(actions.moveRight),
        },
        { id: 'remove', label: t('devices.remove', { name }), separator: true, run: () => dispatcher.run(actions.remove) },
      )
    }
    ui.openMenu(event, items, name)
  }

  /** Whether the owner (the master, or the track) already has a lane on a device parameter (the Automate button is then a navigate-only action). */
  function hasDeviceLane(paramKey: string): boolean {
    const lanes = master ? project.view?.project.master_automation : track ? project.tracks.find((e) => e.id === track)?.track.automation : undefined
    return Object.values(lanes ?? {}).some(
      (lane) => lane && 'device' in lane.target && lane.target.device.device === entry.id && lane.target.device.param === paramKey,
    )
  }

  /** Automate a device parameter: create the lane if absent, then navigate to the arrangement and unfold the owner's lanes. */
  function automateParam(paramKey: string) {
    const target = { device: { device: entry.id, param: paramKey } }
    if (master) {
      if (!hasDeviceLane(paramKey)) dispatcher.run(createMasterLane(target))
      ui.showMasterLanes()
    } else if (track) {
      if (!hasDeviceLane(paramKey)) dispatcher.run(createLane(track, target))
      ui.showLanes(track)
    }
  }
</script>

{#snippet control(param: ParamDescriptor, named = true)}
  {#if descriptor}
    <div class="param-wrap">
      <ParamControl
        device={descriptor}
        scope={scopeOf(param)}
        {param}
        {named}
        value={automated.device(entry.id, param.key) ?? entry.device.params[param.key] ?? param.default}
        automated={automated.deviceMark(entry.id, param.key)}
        onchange={(value) => dispatcher.run(setDeviceParam(entry.id, param.key, value))}
        onbegin={gesture.begin}
        onend={gesture.end}
        live={bypassed ? undefined : meters.readout(entry.id, param.id)}
      />
      {#if master || track}
        <button
          class="param-automate"
          type="button"
          title={t('automation.automateHint')}
          aria-label={t('automation.automateParam', {
            param: scopeOf(param)
              ? t('why.scoped', { label: deviceText(ui.lang, labelKey(descriptor, param.key)) ?? param.key, device: name })
              : (deviceText(ui.lang, labelKey(descriptor, param.key)) ?? param.key),
          })}
          data-testid="device-param-automate"
          onclick={() => automateParam(param.key)}
        >
          {t('automation.automate')}
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

<article
  bind:this={card}
  tabindex="-1"
  class="card"
  class:bypassed
  oncontextmenu={onContextMenu}
  data-testid="device-card"
  data-kind={entry.kind}
  data-device={entry.id}
  data-role={entry.section === 'midi' ? 'midi_effect' : entry.section}
  data-bypassed={bypassed}
>
  <header>
    <h3 title={name}>{name}</h3>
    <div class="actions">
      <button
        aria-label={t('devices.bypass', { name })}
        aria-pressed={bypassed}
        title={t('devices.bypass', { name })}
        data-testid="device-bypass"
        onclick={() => dispatcher.run(actions.bypass)}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"
          ><path d="M7 1 V 7 M3.8 3.2 A 5 5 0 1 0 10.2 3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg
        >
      </button>
      {#if isEffect}
        <button
          aria-label={t('devices.moveLeft', { name })}
          title={t('devices.moveLeft', { name })}
          data-testid="device-left"
          disabled={actions.moveLeft === null}
          onclick={() => actions.moveLeft && dispatcher.run(actions.moveLeft)}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"
            ><path d="M9 2 L 4 7 L 9 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg
          >
        </button>
        <button
          aria-label={t('devices.moveRight', { name })}
          title={t('devices.moveRight', { name })}
          data-testid="device-right"
          disabled={actions.moveRight === null}
          onclick={() => actions.moveRight && dispatcher.run(actions.moveRight)}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"
            ><path d="M5 2 L 10 7 L 5 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg
          >
        </button>
        <button
          aria-label={t('devices.remove', { name })}
          title={t('devices.remove', { name })}
          data-testid="device-remove"
          onclick={() => dispatcher.run(actions.remove)}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"
            ><path d="M3 3 L 11 11 M11 3 L 3 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg
          >
        </button>
      {/if}
    </div>
  </header>
  {#if descriptor}
    <PresetBar device={entry.id} {name} />
  {/if}
  {#if reduces}
    <ReductionMeter reductionDb={reduction} label={t('devices.gainReduction')} />
  {/if}
  {#if gate}
    <div class="gate">
      <span class="state" data-testid="gate-state" data-state={gateNow ? (gateNow.open ? 'open' : 'closed') : 'none'} data-holding={holding}>
        {#if gateNow}
          {holding
            ? t('devices.gateHolding', { state: t(gateNow.open ? 'devices.gateOpen' : 'devices.gateClosed') })
            : t(gateNow.open ? 'devices.gateOpen' : 'devices.gateClosed')}
        {:else}
          –
        {/if}
      </span>
      <ReductionMeter reductionDb={gateNow?.reductionDb ?? 0} label={t('devices.gainReduction')} scaleDb={gateScale} />
    </div>
    <SourceMeter
      levelDb={levelNow}
      peakDb={peakNow}
      openDb={marks.open}
      closeDb={marks.close}
      label={t('why.level')}
      hint={t('why.levelHint')}
      openLabel={t(markKeys.open, { value: marks.open.toFixed(1).replace('-', '−') })}
      closeLabel={t(markKeys.close, { value: marks.close.toFixed(1).replace('-', '−') })}
      noneLabel={t('why.levelNone')}
      peakLabel={peakNow === null ? '' : t('why.peak', { value: peakNow.toFixed(1).replace('-', '−') })}
    />
  {/if}
  {#if keyed}
    <label class="sidechain" title={t('devices.sidechainHint')}>
      <span>{t('devices.sidechain')}</span>
      <select data-testid="device-sidechain" value={source} onchange={(e) => void chooseSource(e.currentTarget)}>
        <option value="">{t('devices.sidechainOwn')}</option>
        {#each sources as option (option.id)}
          <option value={option.id}>{option.label}</option>
        {/each}
      </select>
    </label>
    {#if unheard}
      <p class="muted sidechain-note" data-testid="device-sidechain-unheard">{t('devices.sidechainUnheard', { track: unheard, name })}</p>
    {/if}
  {/if}
  {#if curve && descriptor}
    <ContourCurve
      {descriptor}
      {name}
      {valueOf}
      spectrum={bypassed ? null : meters.spectrum(entry.id)}
      sampleRate={curveRate(engine.status?.sampleRate, meters.spectrumRate(entry.id))}
      {bypassed}
      onchange={(key, value) => dispatcher.run(setDeviceParam(entry.id, key, value))}
      onbegin={curveGesture.begin}
      onend={curveGesture.end}
    />
  {/if}
  {#if descriptor}
    {@const shown = shownParams(descriptor, (key) => automated.device(entry.id, key) ?? entry.device.params[key])}
    {#if curve}
      <!-- Contour's controls by band (#855): a legend (the handle's number and the band's name) over each band's switch and knobs. -->
      <div class="bands">
        {#each controlGroups(shown) as group (group.key)}
          {@const title = deviceText(ui.lang, labelKey(descriptor, `${group.key}_on`)) ?? group.key}
          <!-- The group of no band (the output) has one knob that names itself: no legend. -->
          <div
            class="band"
            role={group.number === null ? undefined : 'group'}
            aria-labelledby={group.number === null ? undefined : `${entry.id}-${group.key}-legend`}
            data-testid="contour-band"
            data-band={group.key}
          >
            {#if group.number !== null}
              <div class="band-head">
                <span class="legend" id="{entry.id}-{group.key}-legend" data-testid="contour-band-legend">
                  <span class="num" aria-hidden="true">{group.number}</span>
                  {title}
                </span>
                {#if group.on}{@render control(group.on, false)}{/if}
              </div>
            {/if}
            <div class="params">
              {#each group.params as param (param.key)}{@render control(param)}{/each}
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="params">
        {#each shown as param (param.key)}{@render control(param)}{/each}
      </div>
    {/if}
  {:else}
    <p class="muted">{t('devices.noParams')}</p>
  {/if}
</article>

<style>
  .card {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    display: flex;
    flex-direction: column;
    gap: var(--fk-space-3);
    padding: var(--fk-space-3) var(--fk-space-4);
    border-radius: var(--fk-radius-panel);
    border: 1px solid var(--fk-line);
    background: var(--fk-bg);
  }
  .card.bypassed .params {
    opacity: 0.45;
  }
  header {
    display: flex;
    align-items: center;
    gap: var(--fk-space-2);
  }
  h3 {
    margin: 0;
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
  }
  .actions {
    display: flex;
    gap: 2px;
  }
  .actions button {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: var(--fk-radius-pill);
    background: transparent;
    color: var(--fk-text-muted);
    cursor: pointer;
  }
  .actions button:hover:not(:disabled) {
    background: var(--fk-surface-2);
    color: var(--fk-text);
  }
  .actions button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .actions button[aria-pressed='true'] {
    background: var(--fk-text);
    color: var(--fk-bg);
  }
  .params {
    display: flex;
    flex-wrap: wrap;
    gap: var(--fk-space-4);
    align-items: flex-end;
  }
  .bands {
    display: flex;
    flex-wrap: wrap;
    gap: var(--fk-space-3);
    align-items: flex-start;
  }
  .band {
    display: flex;
    flex-direction: column;
    gap: var(--fk-space-2);
    padding: var(--fk-space-2) var(--fk-space-3) var(--fk-space-3);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-work);
  }
  .band-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--fk-space-3);
  }
  .legend {
    display: inline-flex;
    align-items: center;
    gap: var(--fk-space-2);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--fk-text-muted);
    white-space: nowrap;
  }
  .num {
    display: inline-grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--fk-accent);
    color: var(--fk-on-accent);
    font-size: 10px;
    letter-spacing: 0;
  }
  .param-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .param-automate {
    height: 18px;
    padding: 0 var(--fk-space-1);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: transparent;
    color: var(--fk-text-muted);
    font-size: 11px;
    cursor: pointer;
  }
  .param-automate:hover {
    background: var(--fk-surface-2);
    color: var(--fk-text);
  }
  .muted {
    margin: 0;
    color: var(--fk-text-muted);
  }
  .gate {
    display: flex;
    align-items: center;
    gap: var(--fk-space-3);
  }
  .gate :global(.gr) {
    flex: 1;
  }
  .state {
    min-width: 7ch;
    padding: 0 var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    color: var(--fk-text-muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-align: center;
    text-transform: uppercase;
  }
  .state[data-state='open'] {
    color: var(--fk-text);
    border-color: var(--fk-text);
  }
  .sidechain {
    display: flex;
    align-items: center;
    gap: var(--fk-space-2);
    font-size: 12px;
    color: var(--fk-text-muted);
  }
  .sidechain select {
    min-width: 0;
    max-width: 14em;
    height: 24px;
    padding: 0 var(--fk-space-1);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: var(--fk-bg);
    color: var(--fk-text);
    font: inherit;
  }
  .sidechain-note {
    font-size: 12px;
    max-width: 28em;
  }
</style>
