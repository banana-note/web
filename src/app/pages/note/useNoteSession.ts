import { useEffect, useReducer, useRef } from 'react'
import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { CODE_SCHEMA_VERSION } from '../../../kernel'
import { httpNoteRepository } from '../../notes/httpNoteRepository'
import { NoteFailure, validNoteId, type NoteRecord, type NoteRepository } from '../../notes/types'
import { parseDocument } from './editorExtensions'

const pendingKey = 'banana-note.pendingCreateId'
type Phase = 'home' | 'loading' | 'ready' | 'saving' | 'checking' | 'uncertain' | 'conflict' | 'creating' | 'reloading' | 'error'
type Snapshot = { doc: ProseMirrorNode; base: ProseMirrorNode; revision: number; createdAt: string }
type Session = {
  note: NoteRecord | null; generation: number; baseline: ProseMirrorNode | null
  phase: Phase; dirty: boolean; invalid: boolean; message: string
  pendingId: string | null; sent: Snapshot | null; retryAllowed: boolean
}
const describe = (e: unknown) => e instanceof Error ? e.message : '操作失败，请重试。'
const isBusy = (phase: Phase) => ['loading', 'saving', 'checking', 'creating', 'reloading'].includes(phase)

function initial(): Session {
  let pendingId = null
  if (!new URLSearchParams(location.search).has('noteId')) {
    try {
      const value = sessionStorage.getItem(pendingKey)
      if (value && validNoteId(value)) pendingId = value
    } catch { /* Creating reports unavailable storage before sending. */ }
  }
  return { note: null, generation: 0, baseline: null, phase: 'home', dirty: false, invalid: false, message: '',
    pendingId, sent: null, retryAllowed: false }
}

/** Refs hold immutable snapshots; React only renders metadata and status changes. */
export function useNoteSession(repository: NoteRepository = httpNoteRepository) {
  const [, render] = useReducer(n => n + 1, 0)
  const state = useRef<Session | null>(null)
  if (!state.current) state.current = initial()
  const s = state.current
  const editor = useRef<Editor | null>(null)
  const request = useRef({ token: 0, controller: new AbortController() })
  const alive = useRef(true)
  const reloadReturnPhase = useRef<Phase>('ready')
  const publish = () => { if (alive.current) render() }
  const begin = () => {
    request.current.controller.abort()
    const current = { token: request.current.token + 1, controller: new AbortController() }
    request.current = current
    const generation = s.generation
    const id = s.note?.id
    return { signal: current.controller.signal, valid: () => alive.current && request.current.token === current.token && s.generation === generation && s.note?.id === id }
  }
  const refreshDirty = () => {
    const next = !!(editor.current && s.baseline && !editor.current.state.doc.eq(s.baseline))
    if (next !== s.dirty) { s.dirty = next; publish() }
  }
  const install = (note: NoteRecord, updateURL = false) => {
    const doc = parseDocument(note.content)
    if (updateURL) {
      const url = new URL(location.href)
      url.searchParams.set('noteId', note.id)
      history.replaceState(null, '', url)
    }
    s.note = note
    s.baseline = doc
    s.generation++
    s.phase = 'ready'
    s.dirty = false
    s.invalid = false
    s.sent = null
    s.retryAllowed = false
    s.message = ''
    editor.current = null
    publish()
  }
  const opened = () => {
    try { sessionStorage.removeItem(pendingKey) } catch { /* URL already preserves the ID. */ }
    s.pendingId = null
  }
  const open = async (id: string, reload = false) => {
    const op = begin()
    if (reload) reloadReturnPhase.current = s.phase
    s.phase = reload ? 'reloading' : 'loading'
    s.message = ''
    publish()
    try {
      if (!validNoteId(id)) throw new NoteFailure('INVALID_REQUEST', '笔记地址无效。')
      const note = await repository.get(id, op.signal)
      if (op.valid()) install(note)
    } catch (e) {
      if (!op.valid()) return
      s.phase = reload ? reloadReturnPhase.current : 'error'
      s.message = describe(e)
      publish()
    }
  }
  useEffect(() => {
    alive.current = true
    const id = new URLSearchParams(location.search).get('noteId')
    if (id !== null) void open(id)
    return () => {
      alive.current = false
      request.current.token++
      request.current.controller.abort()
    }
    // A page navigation starts a session; saves never rerun initialization.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const needsLeaveWarning = s.dirty || s.phase === 'saving' || s.phase === 'uncertain' || !!s.pendingId
  useEffect(() => {
    if (!needsLeaveWarning) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [needsLeaveWarning])

  const busy = isBusy(s.phase)
  const canSave = s.phase === 'ready' && s.dirty && !s.invalid && !!s.note && !s.pendingId
  const acknowledge = (note: NoteRecord, sent: Snapshot) => {
    parseDocument(note.content)
    const returned = sent.doc.type.schema.nodeFromJSON(note.content)
    if (!returned.eq(sent.doc) || note.schemaVersion !== CODE_SCHEMA_VERSION || note.createdAt !== sent.createdAt || note.revision < sent.revision) {
      throw new NoteFailure('RESPONSE_MISMATCH', '保存响应与发送内容不一致，请检查保存结果。', true)
    }
    s.note = note
    s.baseline = sent.doc
    s.sent = null
    s.phase = 'ready'
    s.retryAllowed = false
    s.message = ''
    refreshDirty()
    publish()
  }
  const checkSave = async () => {
    if (s.phase !== 'uncertain' || !s.note || !s.sent) return
    const sent = s.sent
    const op = begin()
    s.phase = 'checking'
    s.retryAllowed = false
    publish()
    try {
      const note = await repository.get(s.note.id, op.signal)
      if (!op.valid()) return
      parseDocument(note.content)
      const doc = sent.doc.type.schema.nodeFromJSON(note.content)
      if (doc.eq(sent.doc)) {
        acknowledge(note, sent)
      } else if (note.revision === sent.revision && doc.eq(sent.base) && note.createdAt === sent.createdAt) {
        s.phase = 'uncertain'
        s.retryAllowed = true
        s.message = '服务器暂未显示这次修改。可以重试同一份保存快照，当前编辑仍保留。'
        publish()
      } else {
        s.phase = 'conflict'
        s.message = note.revision === sent.revision ? '服务器返回的内容与修订不一致，已停止保存。' : '这篇笔记已在其他窗口更新。你的修改仍在当前页面。'
        publish()
      }
    } catch (e) {
      if (!op.valid()) return
      s.phase = 'uncertain'
      s.message = describe(e)
      publish()
    }
  }
  const save = async (retry = false) => {
    if (!s.note || s.invalid || editor.current?.view.composing) return
    if (retry ? s.phase !== 'uncertain' || !s.retryAllowed || !s.sent : s.phase !== 'ready' || !s.dirty || !!s.pendingId) return
    const current = editor.current
    if (!current || !s.baseline) return
    const sent = retry ? s.sent! : { doc: current.state.doc, base: s.baseline, revision: s.note.revision, createdAt: s.note.createdAt }
    try { parseDocument(sent.doc.toJSON()) } catch (e) { s.message = describe(e); publish(); return }
    const op = begin()
    s.sent = sent
    s.phase = 'saving'
    s.retryAllowed = false
    s.message = ''
    publish()
    try {
      const note = await repository.save(s.note.id, { schemaVersion: CODE_SCHEMA_VERSION, expectedRevision: sent.revision, content: sent.doc.toJSON() }, op.signal)
      if (!op.valid()) return
      if (note.revision !== sent.revision + 1) throw new NoteFailure('RESPONSE_MISMATCH', '保存修订异常，请检查保存结果。', true)
      acknowledge(note, sent)
    } catch (e) {
      if (!op.valid()) return
      if (e instanceof NoteFailure && e.code === 'REVISION_CONFLICT') {
        s.phase = retry ? 'uncertain' : 'conflict'
        s.message = '这篇笔记已在其他窗口更新。你的修改仍在当前页面。'
        publish()
        if (retry) await checkSave()
      } else if (!(e instanceof NoteFailure) || e.uncertain) {
        s.phase = 'uncertain'
        s.message = '暂未确认是否保存成功。当前编辑仍保留。'
        publish()
      } else {
        s.phase = ['REVISION_LIMIT_REACHED', 'STORED_SCHEMA_UNSUPPORTED', 'NOTE_NOT_FOUND'].includes(e.code) ? 'conflict' : 'ready'
        s.message = describe(e)
        s.sent = null
        publish()
      }
    }
  }
  const create = async (resume = false) => {
    if (isBusy(s.phase) || s.phase === 'uncertain' || s.invalid || (!resume && s.pendingId)) return
    let id = s.pendingId
    try {
      if (!id) id = crypto.randomUUID()
      sessionStorage.setItem(pendingKey, id)
    } catch {
      s.message = '无法保存新建记录的恢复标记，请启用此页面的会话存储后重试。'
      publish()
      return
    }
    s.pendingId = id
    const op = begin()
    s.phase = 'creating'
    s.message = ''
    publish()
    try {
      const note = await repository.create(id, op.signal)
      if (!op.valid()) return
      install(note, true)
      opened()
      publish()
    } catch (e) {
      if (!op.valid()) return
      s.phase = s.note ? 'ready' : 'home'
      s.message = describe(e)
      publish()
    }
  }
  const checkCreate = async () => {
    if (!s.pendingId || isBusy(s.phase)) return
    const op = begin()
    s.phase = 'checking'
    publish()
    try {
      const note = await repository.get(s.pendingId, op.signal)
      if (!op.valid()) return
      install(note, true)
      opened()
      publish()
    } catch (e) {
      if (!op.valid()) return
      s.phase = s.note ? 'ready' : 'home'
      s.message = e instanceof NoteFailure && e.code === 'NOTE_NOT_FOUND' ? '这次新建尚未查到。可以使用相同 ID 继续创建。' : describe(e)
      publish()
    }
  }
  return {
    ...s, busy, canSave,
    canCreate: !busy && s.phase !== 'uncertain' && !s.pendingId && !s.invalid,
    locked: s.invalid || ['creating', 'reloading'].includes(s.phase) || s.phase === 'checking' && !!s.pendingId,
    setEditor: (value: Editor | null) => {
      editor.current = value
      if (value && s.note && !s.sent) {
        // Node.eq compares NodeType identity as well as content. Baselines must
        // use this Editor's schema, not the separate preflight schema instance.
        s.baseline = value.schema.nodeFromJSON(s.note.content)
        refreshDirty()
      }
    },
    changed: refreshDirty,
    invalidContent: () => { if (!s.invalid) { s.invalid = true; s.message = '正文无法安全解析，已禁止保存。'; publish() } },
    save: () => save(), retrySave: () => save(true), checkSave, create, checkCreate,
    retryOpen: () => open(new URLSearchParams(location.search).get('noteId') ?? ''),
    reload: () => s.note && open(s.note.id, true),
    cancelReload: () => {
      if (s.phase !== 'reloading') return
      request.current.token++
      request.current.controller.abort()
      s.phase = reloadReturnPhase.current
      publish()
    },
  }
}
