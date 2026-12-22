import { content as copy, formatContent } from '../../content.js'
import { Check, FilePlus2, Files, LoaderCircle, PencilLine, Save, Trash2, TriangleAlert } from '../../components/icons'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ApiError,
  createMarkdownDocument,
  deleteMarkdownDocument,
  fetchMarkdownDocument,
  fetchMarkdownList,
  updateMarkdownDocument,
} from '../../api'
import { formatSize } from '../../utils/format'
import type { MarkdownDocument, MarkdownLimits, MarkdownSummary, Theme } from '../../@types'
import { SplitEditor } from './SplitEditor'
import { nextCopyName, nextUntitledName } from './untitled'
import { heldDraft, holdDraft, releaseDraft, type SavedVersion, type UnsavedDraft } from './unsavedDraft'

type Notice = { kind: 'ok' | 'error'; text: string }

const DEFAULT_NAME_LENGTH = 100

const byNewest = (a: MarkdownSummary, b: MarkdownSummary): number =>
  b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name)

type MarkdownWorkspaceProps = {
  userId: string
  theme: Theme
  onToggleTheme: () => void
  /** Called when the server says the session is gone, so the app can return to sign-in. */
  onUnauthorized: () => void
}

export function MarkdownWorkspace({ userId, theme, onToggleTheme, onUnauthorized }: MarkdownWorkspaceProps) {
  const [documents, setDocuments] = useState<MarkdownSummary[]>([])
  const [limits, setLimits] = useState<MarkdownLimits | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState<SavedVersion>({ name: '', content: '', updatedAt: null })
  const [phase, setPhase] = useState<'loading' | 'ready' | 'opening' | 'saving'>('loading')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [filesOpen, setFilesOpen] = useState(true)
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)
  const openTicket = useRef(0)

  const dirty = name.trim() !== saved.name.trim() || content !== saved.content
  const tooLong = limits !== null && content.length > limits.maxContentLength

  // The latest callback is read through a ref so the helpers below stay stable.
  const unauthorized = useRef(onUnauthorized)
  useEffect(() => {
    unauthorized.current = onUnauthorized
  })

  // Leaving with unsaved text (another area, or a session that ran out) keeps it for this account's next visit. The workspace is
  // still loading when `phase` says so; then there is nothing of the user's on screen yet.
  const unsaved = useRef<UnsavedDraft | null>(null)
  useEffect(() => {
    unsaved.current = dirty && phase !== 'loading' ? { userId, activeId, name, content, saved } : null
  })
  useEffect(
    () => () => {
      if (unsaved.current) holdDraft(unsaved.current)
    },
    [],
  )

  const fail = useCallback((error: unknown, fallback: string): void => {
    if (error instanceof ApiError && error.status === 401) {
      unauthorized.current()
      return
    }
    setNotice({ kind: 'error', text: error instanceof Error ? error.message : fallback })
  }, [])

  const showDocument = useCallback((document: MarkdownDocument): void => {
    setActiveId(document.id)
    setName(document.name)
    setContent(document.content)
    setSaved({ name: document.name, content: document.content, updatedAt: document.updatedAt })
  }, [])

  const startNewDocument = useCallback((existing: MarkdownSummary[]): void => {
    const untitled = nextUntitledName(existing.map((item) => item.name))
    setActiveId(null)
    setName(untitled)
    setContent('')
    setSaved({ name: untitled, content: '', updatedAt: null })
  }, [])

  /** Puts back what this account left unsaved. A file that has been deleted since then becomes a new one. */
  const takeBackDraft = useCallback(
    (known: MarkdownSummary[] | null): boolean => {
      const draft = heldDraft(userId)
      if (!draft) return false
      releaseDraft(userId)
      const stillThere = draft.activeId !== null && (known === null || known.some((item) => item.id === draft.activeId))
      setActiveId(stillThere ? draft.activeId : null)
      setName(draft.name)
      setContent(draft.content)
      setSaved(stillThere || draft.activeId === null ? draft.saved : { name: '', content: '', updatedAt: null })
      return true
    },
    [userId],
  )

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const list = await fetchMarkdownList(controller.signal)
        const [latest] = [...list.documents].sort(byNewest)
        const opened = latest && !heldDraft(userId) ? await fetchMarkdownDocument(latest.id, controller.signal) : null
        if (controller.signal.aborted) return
        setDocuments(list.documents)
        setLimits(list.limits)
        if (takeBackDraft(list.documents)) setNotice({ kind: 'ok', text: copy.markdownWorkspace.unsavedTextIsBack })
        else if (opened) showDocument(opened.document)
        else startNewDocument(list.documents)
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) return unauthorized.current()
        if (!takeBackDraft(null)) startNewDocument([])
        fail(error, copy.markdownWorkspace.yourFilesCouldNotBeLoaded)
      } finally {
        if (!controller.signal.aborted) setPhase('ready')
      }
    })()
    return () => controller.abort()
  }, [userId, fail, showDocument, startNewDocument, takeBackDraft])

  useEffect(() => {
    if (notice?.kind !== 'ok') return
    const timer = window.setTimeout(() => setNotice(null), 3000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const confirmDiscard = (): boolean => !dirty || window.confirm(copy.markdownWorkspace.youHaveUnsavedChangesDiscardThem)

  const loadDocument = async (id: string): Promise<void> => {
    const ticket = ++openTicket.current
    setPhase('opening')
    setNotice(null)
    try {
      const { document } = await fetchMarkdownDocument(id)
      if (ticket === openTicket.current) showDocument(document)
    } catch (error) {
      if (ticket === openTicket.current) fail(error, copy.markdownWorkspace.thatFileCouldNotBeOpened)
    } finally {
      if (ticket === openTicket.current) setPhase('ready')
    }
  }

  const openDocument = (id: string): void => {
    if (id === activeId || phase === 'saving' || !confirmDiscard()) return
    void loadDocument(id)
  }

  const newDocument = (): void => {
    if (phase === 'saving' || !confirmDiscard()) return
    ++openTicket.current
    setPhase('ready')
    setNotice(null)
    startNewDocument(documents)
  }

  /** The server refused the save because the file is not what was opened here. The text stays, ready to be saved as a new file. */
  const keepAsNewFile = async (reason: 'changed' | 'deleted', sentName: string): Promise<void> => {
    const listed = await fetchMarkdownList().then(
      (list) => list.documents,
      () => documents,
    )
    const others = reason === 'deleted' ? listed.filter((item) => item.id !== activeId) : listed
    const free =
      reason === 'changed'
        ? nextCopyName(
            sentName,
            others.map((item) => item.name),
            limits?.maxNameLength ?? DEFAULT_NAME_LENGTH,
          )
        : sentName
    setDocuments(others)
    setActiveId(null)
    setSaved({ name: '', content: '', updatedAt: null })
    setName(free)
    setNotice({
      kind: 'error',
      text:
        reason === 'changed'
          ? formatContent(copy.markdownWorkspace.changedSomewhereElse, { value0: free })
          : copy.markdownWorkspace.deletedSomewhereElse,
    })
  }

  const save = async (): Promise<void> => {
    if (phase !== 'ready') return
    const sentName = name.trim()
    const sentContent = content
    if (!sentName) {
      setNotice({ kind: 'error', text: copy.markdownWorkspace.giveTheFileANameBeforeSaving })
      return
    }
    if (limits && sentContent.length > limits.maxContentLength) {
      setNotice({
        kind: 'error',
        text: formatContent(copy.markdownWorkspace.aFileCanHoldUpToValueCharacters, {
          value0: limits.maxContentLength.toLocaleString(copy.locale),
        }),
      })
      return
    }
    setPhase('saving')
    setNotice(null)
    try {
      const { document } = activeId
        ? await updateMarkdownDocument(activeId, {
            name: sentName,
            content: sentContent,
            baseUpdatedAt: saved.updatedAt ?? undefined,
          })
        : await createMarkdownDocument(sentName, sentContent)
      setActiveId(document.id)
      setSaved({ name: document.name, content: sentContent, updatedAt: document.updatedAt })
      // Keep anything typed while the request was in flight; only adopt the server's spelling of an unchanged name.
      setName((current) => (current.trim() === sentName ? document.name : current))
      const summary: MarkdownSummary = {
        id: document.id,
        name: document.name,
        size: new TextEncoder().encode(sentContent).length,
        createdAt: document.createdAt,
        updatedAt: document.updatedAt,
      }
      setDocuments((current) => [summary, ...current.filter((item) => item.id !== document.id)].sort(byNewest))
      setNotice({ kind: 'ok', text: copy.markdownWorkspace.saved })
    } catch (error) {
      if (activeId && error instanceof ApiError && error.code === 'MARKDOWN_CHANGED') await keepAsNewFile('changed', sentName)
      else if (activeId && error instanceof ApiError && error.status === 404) await keepAsNewFile('deleted', sentName)
      else fail(error, copy.markdownWorkspace.theFileCouldNotBeSaved)
    } finally {
      setPhase('ready')
    }
  }

  const remove = async (id: string): Promise<void> => {
    setConfirmingDelete(null)
    try {
      await deleteMarkdownDocument(id)
    } catch (error) {
      fail(error, copy.markdownWorkspace.theFileCouldNotBeDeleted)
      return
    }
    const remaining = documents.filter((item) => item.id !== id)
    setDocuments(remaining)
    if (id !== activeId) return
    const [next] = [...remaining].sort(byNewest)
    if (next) await loadDocument(next.id)
    else startNewDocument(remaining)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      void save()
    }
  }

  const status = dirty
    ? copy.markdownWorkspace.unsavedChanges
    : activeId
      ? copy.markdownWorkspace.allChangesSaved
      : copy.markdownWorkspace.notSavedYet

  const toolbarStart = (
    <>
      <button
        className="md-icon-button"
        type="button"
        onClick={() => setFilesOpen((open) => !open)}
        aria-label={filesOpen ? copy.markdownWorkspace.hideFileList : copy.markdownWorkspace.showFileList}
        aria-pressed={filesOpen}
        title={filesOpen ? copy.markdownWorkspace.hideFileList : copy.markdownWorkspace.showFileList}
      >
        <Files size={17} />
      </button>
      <label className="md-name">
        <PencilLine size={14} aria-hidden="true" />
        <span className="sr-only">{copy.markdownWorkspace.fileName}</span>
        <input
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setNotice(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void save()
          }}
          maxLength={limits?.maxNameLength ?? DEFAULT_NAME_LENGTH}
          placeholder={copy.markdownWorkspace.fileName}
          aria-invalid={notice?.kind === 'error' || undefined}
        />
      </label>
      <button
        className="md-save"
        type="button"
        onClick={() => void save()}
        disabled={phase !== 'ready' || tooLong || (!dirty && activeId !== null)}
        title={copy.markdownWorkspace.saveCtrlS}
      >
        {phase === 'saving' ? <LoaderCircle className="spin-icon" size={15} /> : <Save size={15} />}
        {copy.markdownWorkspace.save}
      </button>
      <span className={`md-status ${dirty ? 'is-dirty' : ''}`}>{status}</span>
      {notice && (
        <span className={`md-notice is-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          {notice.kind === 'ok' ? <Check size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}
          {notice.text}
        </span>
      )}
    </>
  )

  if (phase === 'loading')
    return (
      <div className="md-loading" role="status">
        <LoaderCircle className="spin-icon" size={20} />
        {copy.markdownWorkspace.loadingYourMarkdownFiles}
      </div>
    )

  return (
    <div className={`md-workspace ${filesOpen ? '' : 'files-hidden'}`} onKeyDown={onKeyDown}>
      {filesOpen && (
        <aside className="md-files" aria-label={copy.markdownWorkspace.yourMarkdownFiles}>
          <div className="md-files-head">
            <span className="section-kicker">{copy.markdownWorkspace.yourFiles}</span>
            <span className="count-badge">{documents.length}</span>
          </div>
          <button className="md-new" type="button" onClick={newDocument}>
            <FilePlus2 size={15} />
            {copy.markdownWorkspace.newFile}
          </button>
          <ul>
            {activeId === null && (
              <li className="is-active">
                <span className="md-file" aria-current="true">
                  <strong>{name.trim() || 'Untitled'}</strong>
                  <small>{copy.markdownWorkspace.notSavedYet}</small>
                </span>
              </li>
            )}
            {documents.map((item) => (
              <li key={item.id} className={item.id === activeId ? 'is-active' : ''}>
                {confirmingDelete === item.id ? (
                  <div
                    className="md-confirm"
                    role="group"
                    aria-label={formatContent(copy.markdownWorkspace.deleteValue, { value0: item.name })}
                  >
                    <span>
                      {copy.markdownWorkspace.delete}
                      {item.name}
                      {copy.markdownWorkspace.text}
                    </span>
                    <button type="button" onClick={() => void remove(item.id)}>
                      {copy.markdownWorkspace.delete2}
                    </button>
                    <button type="button" onClick={() => setConfirmingDelete(null)}>
                      {copy.markdownWorkspace.keep}
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      className="md-file"
                      type="button"
                      onClick={() => openDocument(item.id)}
                      aria-current={item.id === activeId ? 'true' : undefined}
                    >
                      <strong>{item.name}</strong>
                      <small>
                        {new Date(item.updatedAt).toLocaleDateString(copy.locale)}
                        {copy.markdownWorkspace.text2}
                        {formatSize(item.size)}
                      </small>
                    </button>
                    <button
                      className="md-file-delete"
                      type="button"
                      onClick={() => setConfirmingDelete(item.id)}
                      aria-label={formatContent(copy.markdownWorkspace.deleteValue2, { value0: item.name })}
                      title={copy.markdownWorkspace.deleteThisFile}
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {documents.length === 0 && (
            <p className="md-files-empty">{copy.markdownWorkspace.filesYouSaveShowUpHereEveryTimeYouSign}</p>
          )}
        </aside>
      )}
      <div className={`md-editor-area ${phase === 'opening' ? 'is-busy' : ''}`} aria-busy={phase === 'opening'}>
        <SplitEditor
          value={content}
          onChange={setContent}
          theme={theme}
          onToggleTheme={onToggleTheme}
          toolbarStart={toolbarStart}
          limit={limits?.maxContentLength}
        />
      </div>
    </div>
  )
}
