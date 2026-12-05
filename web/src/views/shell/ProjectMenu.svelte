<script lang="ts">
  /**
   * The project in the top bar (SV-2): its name, the menu (new, open, save, save as, recent projects)
   * and, always in sight, whether it is saved: "Saved at 14:32", "Saving…", "Unsaved changes", "Not saved"
   * (no folder yet). A musician reads it to know whether the tab can be closed.
   */
  import { tick } from 'svelte'
  import {
    deleteBrowserProject,
    exportPack,
    importPack,
    newProject,
    openBrowserProject,
    openFolder,
    openRecent,
    renameProject,
    save,
    saveAs,
  } from '../../lib/project-commands'
  import { chordText } from '../../lib/shortcuts'
  import { useStores } from '../../lib/stores'
  import { setTheme, THEME_CHOICES } from '../../lib/theme'

  const { ui, storage, project, dispatcher, audioExport } = useStores()
  const t = ui.t

  let open = $state(false)
  let root = $state<HTMLElement | null>(null)

  const ready = $derived(project.view !== null)
  const name = $derived(project.view?.project.name ?? t('project.untitled'))
  const time = $derived(storage.savedAt === null ? null : new Intl.DateTimeFormat(ui.lang, { timeStyle: 'short' }).format(storage.savedAt))
  const LABELS = {
    saving: 'save.saving',
    pending: 'save.pending',
    paused: 'save.paused',
    failed: 'save.failed',
    conflict: 'save.conflict',
    unsaved: 'save.unsaved',
  } as const
  // A project kept in the browser's storage is a draft where a folder can be chosen, and the project itself where not.
  const savedKey = $derived(storage.place === 'browser' ? (storage.supported ? 'save.savedDraft' : 'save.savedBrowser') : 'save.saved')
  // A project reopened has no write time yet: a draft still says "Draft", never plain "Saved".
  const savedPlainKey = $derived(storage.place === 'browser' ? (storage.supported ? 'save.savedDraftPlain' : 'save.savedBrowserPlain') : 'save.savedPlain')
  const status = $derived(storage.status === 'saved' ? (time ? t(savedKey, { time }) : t(savedPlainKey)) : t(LABELS[storage.status]))
  const where = $derived(
    storage.folder
      ? t('save.folder', { name: storage.folder.name })
      : storage.place === 'browser'
        ? t(storage.supported ? 'save.draft' : 'save.browser')
        : t('save.noFolder'),
  )

  // --- rename: the menu, a double click or F2 on the name (#627); the field replaces the name, Enter commits, Escape cancels ---
  let renaming = $state(false)
  let draft = $state('')
  let field = $state<HTMLInputElement | null>(null)
  let trigger = $state<HTMLButtonElement | null>(null)
  /** The project the field was opened on: a field left open while another project replaces it renames nothing. */
  let renamingId: string | null = null

  async function startRename() {
    if (!ready) return
    open = false
    draft = name
    renamingId = project.view?.project.id ?? null
    renaming = true
    await tick()
    field?.focus()
    field?.select()
  }

  function finishRename(commit: boolean) {
    if (!renaming) return
    renaming = false
    const next = draft.trim()
    if (commit && next !== '' && next !== name && renamingId === (project.view?.project.id ?? null)) dispatcher.run(renameProject(next))
  }

  function onRenameKey(event: KeyboardEvent) {
    event.stopPropagation()
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    finishRename(event.key === 'Enter')
    void tick().then(() => trigger?.focus())
  }

  function onTriggerKey(event: KeyboardEvent) {
    if (event.key !== 'F2' || event.repeat || !ready) return
    event.preventDefault()
    void startRename()
  }

  function choose(action: () => unknown) {
    open = false
    void action()
  }

  function toggle() {
    open = !open
    if (open) void storage.refreshBrowserProjects()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      open = false
      root?.querySelector<HTMLElement>('.trigger')?.focus()
    }
  }

  function onPointerDown(event: PointerEvent) {
    if (open && root && !root.contains(event.target as Node)) open = false
  }
</script>

<svelte:window onpointerdown={onPointerDown} />

<div class="project" bind:this={root} onkeydown={onKeyDown} role="presentation">
  {#if renaming}
    <input
      class="rename"
      type="text"
      maxlength="200"
      bind:this={field}
      bind:value={draft}
      aria-label={t('project.rename')}
      data-testid="project-rename"
      onkeydown={onRenameKey}
      onblur={() => finishRename(true)}
    />
  {:else}
    <button
      class="trigger"
      bind:this={trigger}
      ondblclick={startRename}
      onkeydown={onTriggerKey}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={t('project.menu')}
      title={ready ? `${name}: ${status}. ${where}. ${t('project.renameHint')}` : name}
      data-testid="project-menu"
      onclick={toggle}
    >
      <svg class="doc" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3"
        ><path d="M2.5 1.5 H7 L9.5 4 V10.5 H2.5 Z M7 1.5 V4 H9.5" /></svg
      >
      <span class="name" data-testid="project-name">{name}</span>
      <svg class="chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"
        ><path d="M2 3.5 L5 6.5 L8 3.5" /></svg
      >
      {#if ready}<span class="dot" data-state={storage.status} aria-hidden="true"></span>{/if}
    </button>
  {/if}
  {#if ready}
    <span class="state" data-state={storage.status} data-testid="save-state" role="status" title={`${status}. ${where}`}>{status}</span>
  {/if}

  {#if open}
    <div class="menu" role="menu" aria-label={t('project.menu')}>
      <p class="summary" data-testid="menu-summary">{name}{ready ? ` · ${status}` : ''}</p>
      <button role="menuitem" disabled={!ready} data-testid="menu-new" onclick={() => choose(() => dispatcher.run(newProject()))}
        >{t('project.menu.new')}</button
      >
      <button role="menuitem" disabled={!storage.supported} data-testid="menu-open" onclick={() => choose(() => dispatcher.run(openFolder()))}
        >{t('project.menu.open')}</button
      >
      <hr />
      <button role="menuitem" disabled={!ready} data-testid="menu-rename" onclick={() => choose(startRename)}>{t('project.menu.rename')}</button>
      <button role="menuitem" disabled={!ready} data-testid="menu-save" onclick={() => choose(() => dispatcher.run(save()))}>
        {t('project.menu.save')}<kbd>{chordText(['Mod', 'S'])}</kbd>
      </button>
      <button role="menuitem" disabled={!ready || !storage.supported} data-testid="menu-save-as" onclick={() => choose(() => dispatcher.run(saveAs()))}>
        {t('project.menu.saveAs')}<kbd>{chordText(['Mod', 'Shift', 'S'])}</kbd>
      </button>
      <button
        role="menuitem"
        disabled={!ready}
        data-testid="menu-export-pack"
        title={t('project.menu.exportPackHint')}
        onclick={() => choose(() => dispatcher.run(exportPack()))}>{t('project.menu.exportPack')}</button
      >
      <button role="menuitem" disabled={!ready} data-testid="menu-import-pack" onclick={() => choose(() => dispatcher.run(importPack()))}
        >{t('project.menu.importPack')}</button
      >
      <hr />
      <button role="menuitem" disabled={!ready} data-testid="menu-export" onclick={() => choose(() => audioExport.show())}>
        {t('project.menu.export')}
      </button>
      {#if storage.supported}
        <hr />
        <p class="heading">{t('project.menu.recent')}</p>
        {#each storage.recent as entry (entry.id)}
          <button role="menuitem" data-testid="menu-recent" onclick={() => choose(() => dispatcher.run(openRecent(entry.id)))}>{entry.name}</button>
        {:else}
          <p class="none">{t('project.menu.noRecent')}</p>
        {/each}
      {:else}
        <hr />
        <p class="none" data-testid="menu-unsupported">{t(storage.browserAvailable ? 'project.menu.browserOnly' : 'project.menu.unsupported')}</p>
      {/if}
      {#if storage.browserProjects.length > 0}
        <hr />
        <p class="heading">{t(storage.supported ? 'project.menu.drafts' : 'project.menu.browserProjects')}</p>
        {#each storage.browserProjects as entry (entry.dir)}
          <div class="entry">
            <button role="menuitem" data-testid="menu-browser-project" onclick={() => choose(() => dispatcher.run(openBrowserProject(entry.dir)))}
              >{entry.name}</button
            >
            <button
              role="menuitem"
              class="delete"
              data-testid="menu-delete-browser-project"
              aria-label={t('project.menu.deleteProject', { name: entry.name })}
              title={t('project.menu.deleteProject', { name: entry.name })}
              onclick={() => choose(() => dispatcher.run(deleteBrowserProject(entry.dir)))}>×</button
            >
          </div>
        {/each}
      {/if}
      <hr />
      <p class="heading" id="menu-theme">{t('theme.title')}</p>
      <div role="group" aria-labelledby="menu-theme" class="langs">
        {#each THEME_CHOICES as choice (choice)}
          <button
            role="menuitemradio"
            aria-checked={ui.theme.choice === choice}
            data-testid="menu-theme-{choice}"
            onclick={() => choose(() => dispatcher.run(setTheme(choice)))}>{t(`theme.${choice}`)}</button
          >
        {/each}
      </div>
      <hr />
      <p class="heading" id="menu-density">{t('density.title')}</p>
      <div role="group" aria-labelledby="menu-density" class="langs">
        {#each ['comfortable', 'compact'] as const as density (density)}
          <button
            role="menuitemradio"
            aria-checked={ui.density === density}
            data-testid="menu-density-{density}"
            onclick={() => choose(() => ui.setDensity(density))}>{t(`density.${density}`)}</button
          >
        {/each}
      </div>
      <hr />
      <p class="heading" id="menu-lang">{t('lang.title')}</p>
      <div role="group" aria-labelledby="menu-lang" class="langs">
        {#each ['en', 'fr'] as const as lang (lang)}
          <button role="menuitemradio" aria-checked={ui.lang === lang} data-testid="menu-lang-{lang}" onclick={() => choose(() => ui.setLang(lang))}
            >{t(`lang.${lang}`)}</button
          >
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  /* The project name is the one thing of the bar that shrinks (#604): from its natural width, capped by the bar's `--fk-project-max`,
     down to a minimum that still reads (about twelve characters, 70 px of name); the bar folds other things before it goes below. */
  .project {
    position: relative;
    display: inline-flex;
    flex: 0 1 auto;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: var(--fk-project-min, 124px);
    max-width: var(--fk-project-max, 160px);
  }
  .trigger {
    display: inline-flex;
    align-items: center;
    gap: var(--fk-space-2);
    height: 22px;
    min-width: 0;
    max-width: 100%;
    padding: 0 var(--fk-space-3);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-pill);
    background: transparent;
    color: var(--fk-text);
    font-weight: 600;
    font-size: 12px;
    cursor: pointer;
  }
  .trigger:hover {
    background: var(--fk-surface-2);
  }
  .rename {
    box-sizing: border-box;
    height: 22px;
    width: 100%;
    padding: 0 var(--fk-space-3);
    border: 1px solid var(--fk-accent-fg);
    border-radius: var(--fk-radius-pill);
    background: var(--fk-bg);
    color: var(--fk-text);
    font: inherit;
    font-weight: 600;
    font-size: 12px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .state {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-left: var(--fk-space-3);
    font-size: 11px;
    line-height: 1;
    color: var(--fk-text-muted);
    white-space: nowrap;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--fk-text-muted);
  }
  .dot[data-state='pending'],
  .dot[data-state='saving'] {
    background: var(--fk-text);
  }
  .dot[data-state='unsaved'] {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--fk-accent);
  }
  .dot[data-state='paused'],
  .dot[data-state='failed'],
  .dot[data-state='conflict'] {
    background: var(--fk-accent);
  }
  .doc {
    display: none;
  }
  .state[data-state='pending'],
  .state[data-state='saving'] {
    color: var(--fk-text);
  }
  .state[data-state='paused'],
  .state[data-state='failed'],
  .state[data-state='conflict'] {
    color: var(--fk-accent);
    font-weight: 600;
  }
  .menu {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    min-width: 240px;
    max-width: 320px;
    padding: var(--fk-space-1);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-panel);
    background: var(--fk-surface);
    box-shadow: var(--fk-shadow-float);
  }
  .menu button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--fk-space-3);
    padding: var(--fk-space-2) var(--fk-space-3);
    border: 0;
    border-radius: var(--fk-radius-work);
    background: transparent;
    color: var(--fk-text);
    font-size: 13px;
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover:not(:disabled) {
    background: var(--fk-surface-2);
  }
  .menu button:disabled {
    color: var(--fk-text-muted);
    cursor: default;
  }
  kbd {
    color: var(--fk-text-muted);
    font: inherit;
    font-size: 11px;
  }
  .menu .langs button[aria-checked='true'] {
    font-weight: 600;
    background: var(--fk-surface-2);
  }
  .entry {
    display: flex;
  }
  .entry > :first-child {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .menu .entry .delete {
    flex: none;
    justify-content: center;
    width: 28px;
    padding: 0;
    color: var(--fk-text-muted);
  }
  hr {
    width: 100%;
    margin: var(--fk-space-1) 0;
    border: 0;
    border-top: 1px solid var(--fk-line);
  }
  .summary {
    margin: 0;
    padding: var(--fk-space-1) var(--fk-space-3) var(--fk-space-2);
    border-bottom: 1px solid var(--fk-line);
    font-size: 12px;
    font-weight: 600;
  }
  .heading,
  .none {
    margin: 0;
    padding: var(--fk-space-1) var(--fk-space-3);
    font-size: 12px;
    color: var(--fk-text-muted);
  }
</style>
