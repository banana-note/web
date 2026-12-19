import { CODE_SCHEMA_VERSION } from '../../kernel'
import { NoteFailure, validNoteId, type NoteRecord, type NoteRepository } from './types'
import { validateContent } from './validateContent'

function parseRecord(v: unknown, id: string): NoteRecord {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('invalid response')
  const n = v as Record<string, unknown>
  if (Object.keys(n).length !== 6 || n.id !== id || !validNoteId(id)
    || !Number.isInteger(n.revision) || Number(n.revision) < 1 || Number(n.revision) > 2147483647
    || typeof n.createdAt !== 'string' || typeof n.updatedAt !== 'string'
    || ![n.createdAt, n.updatedAt].every(t => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(t) && Number.isFinite(Date.parse(t)))) {
    throw new Error('invalid response')
  }
  if (n.schemaVersion !== CODE_SCHEMA_VERSION) {
    throw new NoteFailure('STORED_SCHEMA_UNSUPPORTED', '当前版本无法打开这篇笔记。')
  }
  validateContent(n.content)
  return n as unknown as NoteRecord
}

async function request(id: string, method: string, body?: unknown, signal?: AbortSignal): Promise<NoteRecord> {
  const abort = new AbortController()
  const cancel = () => abort.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) cancel()
  const timeout = setTimeout(cancel, 15_000)
  const writing = method !== 'GET'
  try {
    const response = await fetch(method === 'POST' ? '/api/notes' : `/api/notes/${encodeURIComponent(id)}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      cache: 'no-store', signal: abort.signal,
    })
    const value = await response.json()
    if (!response.ok) {
      const e = value?.error
      if (!e || typeof e.code !== 'string' || typeof e.message !== 'string' || !e.details || typeof e.details !== 'object' || Array.isArray(e.details)) throw new Error('invalid error')
      throw new NoteFailure(e.code, e.message, writing && response.status >= 500)
    }
    if (response.status !== 200 && !(method === 'POST' && response.status === 201)) throw new Error('invalid status')
    try { return parseRecord(value, id) } catch (e) {
      if (!writing && e instanceof NoteFailure) throw e
      throw new Error('invalid note response')
    }
  } catch (e) {
    if (e instanceof NoteFailure) throw e
    throw new NoteFailure('REQUEST_FAILED', writing ? '暂未确认写入结果，当前编辑仍保留。' : '暂时无法打开笔记，请重试。', writing)
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', cancel)
  }
}

export const httpNoteRepository: NoteRepository = {
  create: (id, signal) => request(id, 'POST', { id }, signal),
  get: (id, signal) => request(id, 'GET', undefined, signal),
  save: (id, input, signal) => request(id, 'PUT', input, signal),
}
