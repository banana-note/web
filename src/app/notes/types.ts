import type { JSONContent } from '@tiptap/core'

export interface NoteRecord {
  readonly id: string
  readonly schemaVersion: number
  readonly revision: number
  readonly content: JSONContent
  readonly createdAt: string
  readonly updatedAt: string
}

export interface SaveNote {
  readonly schemaVersion: number
  readonly expectedRevision: number
  readonly content: JSONContent
}

export interface NoteRepository {
  create(id: string, signal?: AbortSignal): Promise<NoteRecord>
  get(id: string, signal?: AbortSignal): Promise<NoteRecord>
  save(id: string, input: SaveNote, signal?: AbortSignal): Promise<NoteRecord>
}

export class NoteFailure extends Error {
  readonly code: string
  readonly uncertain: boolean
  constructor(code: string, message: string, uncertain = false) {
    super(message)
    this.name = 'NoteFailure'
    this.code = code
    this.uncertain = uncertain
  }
}

export const validNoteId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
