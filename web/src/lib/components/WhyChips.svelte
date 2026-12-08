<script lang="ts">
  /**
   * The chips that say why a track is silent or pumps (#1104), on the mixer strip and on the track header: "plays from the grid"
   * (the launch grid holds the track, its timeline is silent) and "listens to <track>" (a device of its chain is moved by another
   * track's sound). A listening chip is a button: it opens that device, the way the strip's Devices button opens the chain (it
   * selects the track, shows the devices panel and asks the card to take the focus). Read only: nothing here changes the project.
   */
  import { listenings } from '../why-silent'
  import { trackLabel, type TrackEntry } from '../project/tracks'
  import { selectTrack } from '../track-commands'
  import { useStores } from '../stores'

  let { entry, held = false, compact = false }: { entry: TrackEntry; held?: boolean; compact?: boolean } = $props()

  const { project, ui, dispatcher } = useStores()
  const t = ui.t

  const name = $derived(trackLabel(entry, t))
  const links = $derived(project.view ? listenings(project.view.project, entry, t) : [])

  /** Opens the device the chip names: selects its track, shows the devices panel, asks the card to scroll to itself and take the focus. */
  function open(device: string) {
    if (project.selected?.id !== entry.id) dispatcher.run(selectTrack(entry.id))
    ui.requestDevice(device)
    ui.showDevices(false)
  }
</script>

{#if held || links.length > 0}
  <ul class="chips" class:compact aria-label={t('why.chips', { name })} data-testid="why-chips">
    {#if held}
      <li>
        <span class="chip grid" title={t('why.gridHint', { name })} data-testid="why-grid">{t('why.grid')}</span>
      </li>
    {/if}
    {#each links as link (link.device)}
      {@const hint = link.deviceName
        ? t('why.listensHint', { device: link.deviceName, name, source: link.sourceLabel })
        : t('why.listensUnnamed', { name, source: link.sourceLabel })}
      <li>
        <button
          class="chip listen"
          type="button"
          title={hint}
          aria-label={hint}
          data-testid="why-listens"
          data-device={link.device}
          data-source={link.source}
          onclick={() => open(link.device)}>{t('why.listens', { source: link.sourceLabel })}</button
        >
      </li>
    {/each}
  </ul>
{/if}

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
    min-width: 0;
    max-width: 100%;
  }
  .chips li {
    min-width: 0;
    max-width: 100%;
    display: flex;
  }
  .chip {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0 var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: transparent;
    color: var(--fk-text-muted);
    font: inherit;
    font-size: 11px;
    line-height: 16px;
  }
  /* The status of the grid is a plain label, dashed like the other "held elsewhere" marks; the listening chip is a button, solid. */
  .grid {
    border-style: dashed;
  }
  .listen {
    cursor: pointer;
  }
  .listen:hover {
    background: var(--fk-surface-2);
    color: var(--fk-text);
  }
  /* On a header the chips yield to the track name (#1149): they shrink, to their first letters at the least, and stay clickable. */
  .compact {
    flex: 0 1 auto;
    flex-wrap: nowrap;
    overflow: hidden;
  }
  .compact li {
    flex: 0 1 auto;
    min-width: 20px;
  }
  .compact .chip {
    font-size: 10px;
    line-height: 14px;
  }
</style>
