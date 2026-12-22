/** Text that was typed but not saved when the editor closed: another area was opened, or the session ran out. */
export type UnsavedDraft = {
  userId: string
  /** The saved file being edited, or null for one that was never saved. */
  activeId: string | null
  name: string
  content: string
  saved: SavedVersion
}

/** What the server last confirmed for the open file. `updatedAt` is null until there is a saved version. */
export type SavedVersion = { name: string; content: string; updatedAt: string | null }

// Kept in memory only, so private notes are not left behind on a shared computer. Closing the tab still asks first.
let held: UnsavedDraft | null = null

const warn = (event: BeforeUnloadEvent): void => event.preventDefault()

export const holdDraft = (draft: UnsavedDraft): void => {
  held = draft
  window.addEventListener('beforeunload', warn)
}

/** The draft this account left behind, if any. Another account's draft stays where it is and is never handed out. */
export const heldDraft = (userId: string): UnsavedDraft | null => (held?.userId === userId ? held : null)

export const releaseDraft = (userId: string): void => {
  if (held?.userId !== userId) return
  held = null
  window.removeEventListener('beforeunload', warn)
}
