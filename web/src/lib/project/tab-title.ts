/**
 * The browser tab's title: the project's name and the brand, with a dot in front while changes to the
 * project itself are not yet in its home (a change to the view, the selection or the zoom is not one).
 * Not translated: a project's name and the brand are the same in every language.
 */
export function tabTitle(name: string | null, modified: boolean): string {
  if (name === null || name.trim() === '') return 'Faulk'
  return `${modified ? '● ' : ''}${name.trim()} — Faulk`
}
