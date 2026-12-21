<script lang="ts">
  /**
   * The fades field of an audio clip (#1237): its fade-in and its fade-out, in beats ("2", "0.5"; 0 or empty is none), the way
   * to them from the keyboard (the clip's menu, "Fades…"), as the handles at the top of the clip are the mouse's. A native
   * modal dialog like the bar fields (`BarDialog`): the page behind is inert, the focus stays inside, Escape closes it and the
   * focus goes back to what opened it. It only reads two lengths within the clip (together at most its length); the view turns
   * them into one `arrangement.set_fades`.
   */
  import { useStores } from '../../lib/stores'
  import { parseFadeBeats } from './fades'

  let {
    open = false,
    length,
    beat,
    fadeIn,
    fadeOut,
    onsubmit,
    onclose,
  }: {
    open: boolean
    /** The clip's length and its beat, in ticks. */
    length: number
    beat: number
    /** The fades it has, in ticks. */
    fadeIn: number
    fadeOut: number
    onsubmit: (fadeIn: number, fadeOut: number) => void
    onclose: () => void
  } = $props()

  const { ui } = useStores()
  const t = ui.t

  let dialog = $state<HTMLDialogElement | null>(null)
  let first = $state<HTMLInputElement | null>(null)
  let inText = $state('')
  let outText = $state('')
  let invalid = $state(false)

  /** A length in beats as the field shows it: up to three decimals, no trailing zero. */
  const shown = (ticks: number) => String(Number((ticks / Math.max(1, beat)).toFixed(3)))
  const maxBeats = $derived(Number((length / Math.max(1, beat)).toFixed(3)))

  $effect(() => {
    if (!dialog) return
    if (open && !dialog.open) {
      inText = shown(fadeIn)
      outText = shown(fadeOut)
      invalid = false
      dialog.showModal()
      first?.focus()
      first?.select()
    } else if (!open && dialog.open) dialog.close()
  })

  function submit(event: SubmitEvent) {
    event.preventDefault()
    const a = parseFadeBeats(inText, beat)
    const b = parseFadeBeats(outText, beat)
    if (a === null || b === null || a + b > length) {
      invalid = true
      first?.focus()
      return
    }
    onsubmit(a, b)
  }

  /** A click on the backdrop (the dialog element itself, outside its box) closes it. */
  function onBackdrop(event: MouseEvent) {
    if (event.target === dialog) onclose()
  }
</script>

<!-- svelte-ignore a11y_no_redundant_roles -->
<dialog
  bind:this={dialog}
  class="fade-dialog"
  role="dialog"
  aria-modal={open ? 'true' : undefined}
  aria-labelledby="fades-title"
  data-testid="fades-dialog"
  {onclose}
  onclick={onBackdrop}
>
  <form onsubmit={submit}>
    <h2 id="fades-title">{t('arrangement.fadesTitle')}</h2>
    <label for="fades-in">{t('arrangement.fadeInField')}</label>
    <input
      id="fades-in"
      bind:this={first}
      bind:value={inText}
      type="text"
      inputmode="decimal"
      autocomplete="off"
      aria-invalid={invalid ? 'true' : undefined}
      aria-describedby={invalid ? 'fades-error' : undefined}
      data-testid="fades-in"
      oninput={() => (invalid = false)}
    />
    <label for="fades-out">{t('arrangement.fadeOutField')}</label>
    <input
      id="fades-out"
      bind:value={outText}
      type="text"
      inputmode="decimal"
      autocomplete="off"
      aria-invalid={invalid ? 'true' : undefined}
      aria-describedby={invalid ? 'fades-error' : undefined}
      data-testid="fades-out"
      oninput={() => (invalid = false)}
    />
    {#if invalid}<p id="fades-error" class="error" role="alert" data-testid="fades-error">{t('arrangement.fadesInvalid', { max: maxBeats })}</p>{/if}
    <div class="actions">
      <button type="button" class="ghost" onclick={onclose}>{t('arrangement.repeatCancel')}</button>
      <button type="submit" data-testid="fades-submit">{t('arrangement.fadesGo')}</button>
    </div>
  </form>
</dialog>

<style>
  .fade-dialog {
    width: min(360px, calc(100vw - 2 * var(--fk-space-4)));
    margin: auto;
    padding: var(--fk-space-4) var(--fk-space-5);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-card);
    background: var(--fk-surface);
    color: var(--fk-text);
    box-shadow: var(--fk-shadow-float);
  }
  .fade-dialog::backdrop {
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
