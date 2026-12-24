<script lang="ts">
  /**
   * The command palette (#108), opened by Ctrl or Cmd + K in every view: it lists every command of the catalogue (`edit`,
   * `live`, `setting`), finds them by what is typed and runs the one chosen through the dispatcher, like any other action.
   * A command that takes input asks for it in a form (the fields of its schema; the selected track fills a track field).
   * A native modal dialog like the shortcut list: the page behind is inert, the focus stays inside, Escape closes it and the
   * focus goes back to what opened it.
   */
  import type { CatalogEntry, CommandField } from '../../lib/generated/protocol'
  import { audioClipOf, loopRefusal } from '../../lib/audio/clip-loop'
  import { poolNames, poolOf } from '../../lib/clip-pool'
  import {
    buildCommand,
    fieldHint,
    fieldLabel,
    listFor,
    MAX_RESULTS,
    paletteEntries,
    parseQuery,
    type FieldProblem,
    type PaletteEntry,
  } from '../../lib/command-palette'
  import { runGesture } from '../../lib/palette-gestures'
  import {
    LOOP_BOUND_REF,
    loopRegionFields,
    playheadFields,
    resolveFields,
    tickUnit,
    usesKey,
    type PaletteContext,
    type ResolvedField,
  } from '../../lib/palette-fields'
  import { closedChoices, isListIndex, OTHER } from '../../lib/palette-choices'
  import { DEVICES, type Project } from '../../lib/generated/protocol'
  import { sortedTracks } from '../../lib/project/tracks'
  import { boardOf, type Block } from '../arrangement/arrangement'
  import { commandShortcutText, labelShortcutText } from '../../lib/shortcuts'
  import { tick } from 'svelte'
  import type { MessageKey } from '../../lib/i18n'
  import { useStores } from '../../lib/stores'

  const { engine, project, dispatcher, ui } = useStores()
  const t = ui.t

  let dialog = $state<HTMLDialogElement | null>(null)
  let search = $state<HTMLInputElement | null>(null)
  let list = $state<HTMLElement | null>(null)
  let query = $state('')
  let active = $state(0)
  /** The command being filled in, or `null` while the list is shown. */
  let chosen = $state<PaletteEntry | null>(null)
  let texts = $state<Record<string, string>>({})
  let problems = $state<Record<string, FieldProblem>>({})
  /** The text fields the musician typed in, even to write what they showed. */
  let typed = $state<Record<string, boolean>>({})
  /** The fields of a list the musician answered with "Other": the value is then typed in the field next to it. */
  let others = $state<Record<string, boolean>>({})
  let refused = $state(false)
  /** Why the project refused, when the page has better words than the general ones (#1008). */
  let refusedWhy = $state<string | null>(null)

  /** The keys that run a command, as the platform and the keyboard layout write them (empty when none does). */
  const keysOf = (item: PaletteEntry) =>
    item.shortcut ? labelShortcutText(item.shortcut, undefined, ui.keyLayout) : commandShortcutText(item.entry.name, undefined, ui.keyLayout)

  const entries = $derived(paletteEntries(t))
  const found = $derived(listFor(entries, query, keysOf))
  /** A `>` first: the whole catalogue, hidden commands and agents' names included. */
  const showAll = $derived(parseQuery(query).all)
  const shown = $derived(found.slice(0, MAX_RESULTS))
  const signature = $derived(project.view?.project.meter[0]?.signature ?? { numerator: 4, denominator: 4 })
  const selectedTrack = $derived(project.selected?.id ?? null)
  /** The audio clip last picked, named as its row of the Clips panel names it: a number tells two clips of one name apart. */
  const pickedAudio = $derived.by(() => {
    const clip = audioClipOf(project.view?.project, ui.pickedAudioClip)
    if (!clip || !project.view) return null
    return { ...clip, name: poolNames(poolOf(project.view.project, clip.track), t('clips.audio'))[clip.id] ?? clip.name }
  })
  /** The selected placements as `arrangement.paste` takes them (#1157): each as it is, with its track and row, and its clip's content. */
  function copyOfPicked(p: Project, picked: readonly { id: string }[]) {
    const order = sortedTracks(p)
    const owned = picked.flatMap((x) => {
      const entry = order.find((e) => e.track.placements[x.id])
      return entry ? [{ id: x.id, track: entry.id, row: entry.index } as Block] : []
    })
    return owned.length > 0 ? boardOf(owned, p.tracks) : null
  }
  /** What fills the forms in: the selected track, the open clip, the selected clips and notes, the track's devices, current values. */
  const context = $derived.by<PaletteContext>(() => {
    const view = project.view
    const track = project.selected?.track
    const placements = ui.pickedPlacements
    const clip = ui.rollSelection.clip
    const devices = Object.entries(track?.devices ?? {})
      .filter((entry): entry is [string, NonNullable<(typeof entry)[1]>] => entry[1] !== undefined)
      .sort((a, b) => (a[1].order < b[1].order ? -1 : a[1].order > b[1].order ? 1 : 0))
      .map(([id, device]) => {
        const kind = 'builtin' in device.source ? device.source.builtin.id : ''
        return { id, name: DEVICES.find((d) => d.kind === kind)?.name ?? kind, kind }
      })
    const current: Record<string, string> = {}
    if (view) {
      current['project.rename.name'] = view.project.name
      const bpm = view.project.tempo[0]?.bpm
      if (bpm !== undefined) current['transport.set_tempo.bpm'] = String(Math.round(bpm * 100) / 100)
      current['transport.set_time_signature.numerator'] = String(signature.numerator)
      current['transport.set_time_signature.denominator'] = String(signature.denominator)
    }
    const scale = view?.project.scale
    if (scale) {
      current['project.set_scale.root'] = String(scale.root)
      current['project.set_scale.mode'] = scale.mode
    }
    if (track) current['track.rename.name'] = track.name
    const wanted = clip ?? (placements.length === 1 ? placements[0]!.clip : null)
    const clipName = wanted ? Object.values(view?.project.tracks ?? {}).find((t) => t?.clips[wanted])?.clips[wanted]?.name : undefined
    if (clipName !== undefined) current['clip.rename.name'] = clipName
    const named = (items: Record<string, { name: string } | undefined> | undefined) =>
      Object.entries(items ?? {}).flatMap(([id, item]) => (item ? [{ id, name: item.name }] : []))
    const scenes = named(view?.project.scenes)
    const markers = named(view?.project.markers)
    const lanes = Object.entries(track?.automation ?? {}).flatMap(([id, lane]) => {
      if (!lane) return []
      const target = lane.target
      const name = 'device' in target ? `${devices.find((d) => d.id === target.device.device)?.name ?? ''} ${target.device.param}`.trim() : target.mixer.param
      return [{ id, name }]
    })
    return {
      selectedTrack,
      clip,
      audioClip: pickedAudio,
      scenes,
      markers,
      lanes,
      placements,
      copy: view ? copyOfPicked(view.project, placements) : null,
      notes: ui.rollSelection.notes,
      devices,
      signature: project.view?.project.meter ?? signature,
      current,
    }
  })
  /** The form of the command being filled in: its fields resolved against the selection. */
  let resolved = $state<ResolvedField[]>([])
  let missing = $state<string | null>(null)
  /** What to say when a command did not run: the audio is not started (the project loads with it), or the project refused. */
  const refusedText = $derived(engine.started && project.view !== null ? (refusedWhy ?? t('palette.refused')) : t('palette.notReady'))

  // The store says whether it is open; the element follows (and tells the store when the browser closed it: Escape).
  $effect(() => {
    if (!dialog) return
    if (ui.paletteOpen && !dialog.open) {
      query = ''
      active = 0
      chosen = null
      refused = false
      dialog.showModal()
    } else if (!ui.paletteOpen && dialog.open) dialog.close()
  })

  // The search holds the focus whenever the palette is open and the search is drawn. It is drawn only once the list replaced the
  // form the palette was closed on (`chosen` is reset when it opens) or that Back left: until then `search` is empty or the
  // old input, and the focus fell on the page, where a key plays or selects (#1249).
  $effect(() => {
    if (ui.paletteOpen && dialog?.open && search) search.focus()
  })

  // A new query starts at its best result.
  $effect(() => {
    void query
    active = 0
    refused = false
  })

  // The active result stays in view as the arrows move through a long list.
  $effect(() => {
    if (chosen) return
    list?.querySelector<HTMLElement>(`#palette-option-${active}`)?.scrollIntoView({ block: 'nearest' })
  })

  async function choose(item: PaletteEntry) {
    if (item.gesture) {
      // A gesture of the interface: the palette closes first (its dialog is modal), then the gesture runs like its shortcut.
      ui.paletteOpen = false
      await tick()
      runGesture(item.gesture, ui)
      return
    }
    if (item.entry.fields.length === 0) {
      // Nothing to ask: it runs now. When it did not run, the palette stays open and says why.
      run(item.entry, {})
      return
    }
    // The playhead is read here, once, when the form opens: not in `context`, which would be rebuilt at each report of the engine.
    const view = project.view
    const playhead = view ? playheadFields(view.project.meter, engine.started ? (engine.feedback?.playheadTick ?? 0) : 0) : {}
    const loop = view
      ? loopRegionFields(view.project.meter, view.project.transport.loop_region ?? null, engine.started ? (engine.feedback?.playheadTick ?? 0) : 0)
      : {}
    const form = resolveFields(item.entry, { ...context, current: { ...context.current, ...playhead, ...loop } })
    resolved = form.fields
    missing = form.missing
    texts = Object.fromEntries(form.fields.map((f) => [f.field.name, f.text]))
    problems = {}
    typed = {}
    others = {}
    refused = false
    chosen = item
    // The first field takes the focus once the form is drawn, and a text it starts on is selected: typing replaces it (#1249).
    void tick().then(() => {
      const first = dialog?.querySelector<HTMLElement>('form [data-field]')
      first?.focus()
      if (first instanceof HTMLInputElement) first.select()
    })
  }

  function run(entry: CatalogEntry, given: Record<string, string>): boolean {
    const built = buildCommand(entry, given, project.view?.project.meter ?? signature, {
      clip: audioClipOf(project.view?.project, given['clip'] ?? null),
      typed: { start: typed['loop_start'] ?? false, end: typed['loop_end'] ?? false },
    })
    if (!built.ok) {
      problems = built.problems
      return false
    }
    // The one path of every action: the dispatcher. A refusal of the project is told by its own toast, as for any caller;
    // a command that cannot run yet (no audio, so no project) gives no toast, so the palette says it.
    // A loop the clip cannot lose says which placement needs it, in the form, so no toast says less (#1008).
    const why = loopRefusal(project.view?.project, built.command)
    refusedWhy = why ? t(why.key, why.vars) : null
    if (dispatcher.run(built.command, { quiet: why !== null })) {
      ui.paletteOpen = false
      return true
    }
    refused = true
    return false
  }

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (chosen) run(chosen.entry, texts)
  }

  /** An answer picked in a list: its value, or "Other", which opens the text field to type it. */
  function pick(name: string, value: string) {
    delete problems[name]
    refused = false
    if (value === OTHER) {
      others[name] = true
      texts[name] = ''
      queueMicrotask(() => dialog?.querySelector<HTMLElement>(`#palette-field-${name}-other`)?.focus())
    } else {
      others[name] = false
      texts[name] = value
      // The knobs listed are the chosen device's: another device starts again.
      if (name === 'device' && 'param' in texts) texts.param = ''
    }
  }

  /** The kind of a device of the selected track, `null` for none. */
  function deviceKindOf(id: string | undefined): string | null {
    return context.devices.find((d) => d.id === id)?.kind ?? null
  }

  function back() {
    chosen = null
  }

  function onSearchKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      active = Math.min(active + 1, shown.length - 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      active = Math.max(active - 1, 0)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = shown[active]
      if (item) void choose(item)
    }
  }

  /** A click on the backdrop (the dialog element itself, outside its box) closes it. */
  function onBackdrop(event: MouseEvent) {
    if (event.target === dialog) ui.paletteOpen = false
  }

  function problemText(problem: FieldProblem, field: CommandField): string {
    if (problem === 'required') return t('palette.required')
    return problem === 'invalid' ? t('palette.invalid', { kind: kindWords(field) }) : t(problem.key, problem.vars)
  }

  function kindWords(field: CommandField): string {
    return t(`palette.kind.${field.kind}` as const)
  }
</script>

<!-- svelte-ignore a11y_no_redundant_roles -->
<dialog
  bind:this={dialog}
  class="palette-dialog"
  role="dialog"
  aria-modal={ui.paletteOpen ? 'true' : undefined}
  aria-labelledby="palette-title"
  data-testid="palette-dialog"
  onclose={() => (ui.paletteOpen = false)}
  onclick={onBackdrop}
>
  <h2 id="palette-title" class="sr-only">{t('palette.title')}</h2>
  {#if chosen === null}
    <label for="palette-search" class="sr-only">{t('palette.label')}</label>
    <input
      id="palette-search"
      bind:this={search}
      bind:value={query}
      type="text"
      role="combobox"
      aria-expanded="true"
      aria-controls="palette-list"
      aria-autocomplete="list"
      aria-activedescendant={shown.length > 0 ? `palette-option-${active}` : undefined}
      autocomplete="off"
      spellcheck="false"
      placeholder={t('palette.placeholder')}
      data-testid="palette-search"
      onkeydown={onSearchKey}
    />
    <ul id="palette-list" bind:this={list} role="listbox" aria-label={t('palette.results')} data-testid="palette-list">
      {#each shown as item, i (item.entry.name)}
        <!-- Keyboard: the search field holds the focus and drives the list (combobox pattern). -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id={`palette-option-${i}`}
          role="option"
          aria-selected={i === active}
          class:active={i === active}
          data-command={item.entry.name}
          title={item.gesture ? undefined : item.entry.name}
          onclick={() => void choose(item)}
          onpointermove={() => (active = i)}
        >
          <span class="label">{item.label}</span>
          <span class="side">
            {#if keysOf(item) !== ''}<kbd data-testid="palette-keys">{keysOf(item)}</kbd>{/if}
            {#if showAll && !item.gesture}<code class="name">{item.entry.name}</code>{/if}
          </span>
          <span class="summary">{item.summary}</span>
        </li>
      {/each}
    </ul>
    {#if refused}<p class="error status" role="alert" data-testid="palette-refused">{refusedText}</p>{/if}
    <p class="status" aria-live="polite" data-testid="palette-status">
      {#if shown.length === 0}{t('palette.none')}{:else}{t('palette.count', { shown: shown.length, total: found.length })}{/if}
    </p>
    <p class="hint">{t('palette.hint')}</p>
  {:else}
    <form onsubmit={submit} data-testid="palette-form">
      <h3>{chosen.label}</h3>
      {#if showAll}<code class="name">{chosen.entry.name}</code>{/if}
      <p class="summary">{chosen.summary}</p>
      {#if chosen.entry.destructive}<p class="note warning" data-testid="palette-destructive">{t('palette.destructive')}</p>{/if}
      {#if missing}
        <p class="note warning" role="status" data-testid="palette-needs">{t(`palette.needs.${missing}` as MessageKey)}</p>
      {:else}
        {#each resolved as item (item.field.name)}
          {@const field = item.field}
          {@const id = `palette-field-${field.name}`}
          {@const unit = tickUnit(field)}
          {@const list = item.choices
            ? { choices: item.choices }
            : closedChoices(chosen.entry, field, t, {
                lang: ui.lang,
                deviceKind: deviceKindOf(texts['device']),
                trackKind: project.selected?.track.kind ?? null,
              })}
          {#if item.shown && !(field.ref === LOOP_BOUND_REF && texts['looped'] === 'false')}
            <div class="field">
              <label for={id}>
                {fieldLabel(t, chosen.entry.name, field)}
                {#if !field.required || isListIndex(field)}<span class="muted">{t('palette.optional')}</span>{/if}
              </label>
              {#if list}
                <select
                  {id}
                  data-field
                  aria-invalid={problems[field.name] ? 'true' : undefined}
                  value={others[field.name] ? OTHER : (texts[field.name] ?? '')}
                  onchange={(event) => pick(field.name, event.currentTarget.value)}
                >
                  {#if !field.required && !item.choices}<option value="">{t('palette.default')}</option
                    >{:else if (texts[field.name] ?? '') === '' && !others[field.name]}<option value=""></option>{/if}
                  {#each list.choices as choice (choice.value)}<option value={choice.value}>{choice.label}</option>{/each}
                  {#if 'other' in list && list.other}<option value={OTHER}>{t('palette.other')}</option>{/if}
                </select>
                {#if others[field.name]}
                  <input
                    id={`${id}-other`}
                    type="text"
                    autocomplete="off"
                    spellcheck="false"
                    aria-label={t('palette.other')}
                    aria-invalid={problems[field.name] ? 'true' : undefined}
                    bind:value={texts[field.name]}
                  />
                {/if}
              {:else}
                <input
                  {id}
                  data-field
                  type="text"
                  autocomplete="off"
                  spellcheck="false"
                  inputmode={unit ? undefined : field.kind === 'integer' || field.kind === 'number' ? 'decimal' : undefined}
                  aria-invalid={problems[field.name] ? 'true' : undefined}
                  aria-describedby={problems[field.name] ? `${id}-error` : undefined}
                  bind:value={texts[field.name]}
                  oninput={() => {
                    typed[field.name] = true
                    delete problems[field.name]
                    refused = false
                  }}
                />
              {/if}
              {#if unit}
                <p class="note">
                  {t(
                    unit === 'position'
                      ? 'palette.hintPosition'
                      : unit === 'beats'
                        ? 'palette.hintBeats'
                        : field.name === 'by'
                          ? 'palette.hintBarsSigned'
                          : 'palette.hintBars',
                  )}
                </p>
              {/if}
              {#if fieldHint(t, chosen.entry.name, field)}<p class="note">{fieldHint(t, chosen.entry.name, field)}</p>{/if}
              {#if field.ref === LOOP_BOUND_REF}<p class="note">{t(field.name === 'loop_start' ? 'palette.hintLoopStart' : 'palette.hintLoopEnd')}</p>{/if}
              {#if isListIndex(field)}<p class="note">{t('palette.hintIndex')}</p>{/if}
              {#if field.nullable && field.required && !list}<p class="note">{t('palette.nullable')}</p>{/if}
              {#if problems[field.name]}
                <p id={`${id}-error`} class="error" role="alert">
                  {problemText(problems[field.name]!, field)}
                </p>
              {/if}
            </div>
          {:else if item.source !== 'none' && item.source !== 'ask'}
            <p class="note" data-testid="palette-uses">
              {t(usesKey(item.source, item.count ?? 0), { count: item.count ?? 0, name: item.name ?? '' })}
            </p>
          {/if}
        {/each}
      {/if}
      {#if refused}<p class="error" role="alert" data-testid="palette-refused">{refusedText}</p>{/if}
      <div class="actions">
        <button type="button" class="ghost" onclick={back} data-testid="palette-back">{t('palette.back')}</button>
        <button type="submit" disabled={missing !== null} data-testid="palette-run">{t('palette.run')}</button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  .palette-dialog {
    width: min(640px, calc(100vw - 2 * var(--fk-space-4)));
    max-height: min(560px, calc(100dvh - 2 * var(--fk-space-6)));
    margin: 12vh auto auto;
    padding: var(--fk-space-3);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-card);
    background: var(--fk-surface);
    color: var(--fk-text);
    box-shadow: var(--fk-shadow-float);
    overflow: auto;
  }
  .palette-dialog::backdrop {
    background: var(--fk-scrim);
  }
  #palette-search {
    width: 100%;
    box-sizing: border-box;
  }
  ul {
    list-style: none;
    margin: var(--fk-space-2) 0 0;
    padding: 0;
    max-height: 340px;
    overflow: auto;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--fk-space-3);
    padding: var(--fk-space-1) var(--fk-space-2);
    border-radius: var(--fk-radius-panel);
    cursor: pointer;
  }
  li.active {
    background: var(--fk-surface-2);
  }
  .label {
    font-weight: 600;
  }
  .side {
    display: flex;
    align-items: center;
    gap: var(--fk-space-2);
  }
  kbd {
    font-family: var(--fk-font-mono);
    font-size: 11px;
    padding: 0 var(--fk-space-1);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-panel);
  }
  .name {
    font-family: var(--fk-font-mono);
    font-size: 11px;
    color: var(--fk-text-muted);
    align-self: center;
  }
  .summary {
    grid-column: 1 / -1;
    color: var(--fk-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status,
  .hint {
    margin: var(--fk-space-2) var(--fk-space-1) 0;
    color: var(--fk-text-muted);
    font-size: 12px;
  }
  .hint {
    margin-top: 0;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: var(--fk-space-2);
  }
  h3 {
    margin: 0;
    font-size: 15px;
  }
  form .summary {
    white-space: normal;
    margin: 0;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--fk-space-1);
  }
  input,
  select {
    font-family: var(--fk-font-mono);
  }
  .muted,
  .note {
    margin: 0;
    color: var(--fk-text-muted);
    font-size: 12px;
  }
  .error {
    margin: 0;
    color: var(--fk-danger);
  }
  .warning {
    color: var(--fk-danger);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--fk-space-2);
    margin-top: var(--fk-space-2);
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
