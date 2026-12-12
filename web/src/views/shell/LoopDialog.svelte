<script lang="ts">
  /**
   * "Loop bars" (#1171), opened by Ctrl+Shift+G in every view, by the command palette and by the arrangement's "…" menu: the first
   * and the last bar of the loop region, typed like "Go to" (`33`, `33.3`), set with `transport.set_loop`, which turns the loop on
   * in the same undo step. A native modal dialog like "Go to": the page behind is inert, the focus stays inside, Escape closes it
   * and the focus goes back to what opened it. A position that means nothing is said, not guessed.
   */
  import { setLoopRegion } from '../../lib/transport-commands'
  import { useStores } from '../../lib/stores'
  import { loopFieldTexts, parseLoopRegion } from '../../lib/loop-region'

  const { project, dispatcher, ui, engine } = useStores()
  const t = ui.t

  let dialog = $state<HTMLDialogElement | null>(null)
  let fromField = $state<HTMLInputElement | null>(null)
  let from = $state('')
  let to = $state('')
  let problem = $state<'from' | 'to' | 'order' | null>(null)

  const meter = $derived(project.view?.project.meter ?? [])

  // The store says whether it is open; the element follows (and tells the store when the browser closed it: Escape).
  $effect(() => {
    if (!dialog) return
    if (ui.loopOpen && !dialog.open) {
      const texts = loopFieldTexts(project.view?.project.transport.loop_region ?? null, meter, engine.feedback?.playheadTick ?? 0)
      from = texts.from
      to = texts.to
      problem = null
      dialog.showModal()
      fromField?.select()
    } else if (!ui.loopOpen && dialog.open) dialog.close()
  })

  function submit(event: SubmitEvent) {
    event.preventDefault()
    const region = parseLoopRegion(from, to, meter)
    if (!region.ok) {
      problem = region.reason
      fromField?.focus()
      return
    }
    // A refusal of the project is told by its own toast and keeps the dialog open, with what was typed.
    if (dispatcher.run(setLoopRegion(region.start, region.end, true))) ui.loopOpen = false
  }

  /** A click on the backdrop (the dialog element itself, outside its box) closes it. */
  function onBackdrop(event: MouseEvent) {
    if (event.target === dialog) ui.loopOpen = false
  }
</script>

<!-- svelte-ignore a11y_no_redundant_roles -->
<dialog
  bind:this={dialog}
  class="loop-dialog"
  role="dialog"
  aria-modal={ui.loopOpen ? 'true' : undefined}
  aria-labelledby="loop-title"
  data-testid="loop-dialog"
  onclose={() => (ui.loopOpen = false)}
  onclick={onBackdrop}
>
  <form onsubmit={submit}>
    <h2 id="loop-title">{t('loop.title')}</h2>
    <label for="loop-from">{t('loop.from')}</label>
    <input
      id="loop-from"
      bind:this={fromField}
      bind:value={from}
      type="text"
      inputmode="decimal"
      autocomplete="off"
      placeholder="33"
      aria-invalid={problem === 'from' ? 'true' : undefined}
      aria-describedby="loop-hint{problem ? ' loop-error' : ''}"
      data-testid="loop-from"
      oninput={() => (problem = null)}
    />
    <label for="loop-to">{t('loop.to')}</label>
    <input
      id="loop-to"
      bind:value={to}
      type="text"
      inputmode="decimal"
      autocomplete="off"
      placeholder="40"
      aria-invalid={problem === 'to' || problem === 'order' ? 'true' : undefined}
      aria-describedby="loop-hint{problem ? ' loop-error' : ''}"
      data-testid="loop-to"
      oninput={() => (problem = null)}
    />
    <p id="loop-hint" class="hint">{t('loop.hint')}</p>
    {#if problem}<p id="loop-error" class="error" role="alert" data-testid="loop-error">
        {t(problem === 'from' ? 'loop.invalidFrom' : problem === 'to' ? 'loop.invalidTo' : 'loop.order')}
      </p>{/if}
    <div class="actions">
      <button type="button" class="ghost" onclick={() => (ui.loopOpen = false)}>{t('loop.cancel')}</button>
      <button type="submit" data-testid="loop-submit">{t('loop.set')}</button>
    </div>
  </form>
</dialog>

<style>
  .loop-dialog {
    width: min(380px, calc(100vw - 2 * var(--fk-space-4)));
    margin: auto;
    padding: var(--fk-space-4) var(--fk-space-5);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-card);
    background: var(--fk-surface);
    color: var(--fk-text);
    box-shadow: var(--fk-shadow-float);
  }
  .loop-dialog::backdrop {
    background: var(--fk-scrim);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: var(--fk-space-2);
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  label {
    color: var(--fk-text-muted);
  }
  input {
    font-family: var(--fk-font-mono);
  }
  .hint {
    margin: 0;
    color: var(--fk-text-muted);
  }
  .error {
    margin: 0;
    color: var(--fk-danger);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--fk-space-2);
    margin-top: var(--fk-space-2);
  }
</style>
