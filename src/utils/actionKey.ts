/** The platform's action key: Cmd (`meta`) on macOS and iOS / iPadOS, Ctrl elsewhere. */
export const ACTION_KEY: 'ctrl' | 'meta' = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? 'meta' : 'ctrl'

/** Whether a DOM event holds the action key. */
export function holdsActionKey(event: {ctrlKey: boolean; metaKey: boolean}) {
  return ACTION_KEY === 'meta' ? event.metaKey : event.ctrlKey
}
