import type { JSONContent } from '@tiptap/core'
import { NoteFailure } from './types'

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const fields = (v: Record<string, unknown>, names: string[]) =>
  Object.keys(v).every(k => names.includes(k))

/** Persistence contract guard. Editor schema validation also runs before mounting. */
export function validateContent(value: unknown): asserts value is JSONContent {
  const bad = (limit = false): never => {
    throw new NoteFailure(limit ? 'CONTENT_LIMIT_EXCEEDED' : 'INVALID_CONTENT',
      limit ? '正文超过大小、文字或节点限制。' : '正文格式不正确，已停止操作以保护内容。')
  }
  if (new TextEncoder().encode(JSON.stringify(value)).length > 1_000_000) bad(true)
  let nodes = 0
  let characters = 0
  const walk = (v: unknown, parent: string, index: number): void => {
    if (++nodes > 20_000) bad(true)
    if (!object(v)) return bad()
    const type = v.type
    if (parent === '' && type !== 'doc') bad()
    if (parent === 'doc' && !(type === 'paragraph' || type === 'heading' || type === 'title' && index === 0)) bad()
    if (parent !== '' && parent !== 'doc' && type !== 'text') bad()
    if (type === 'text') {
      if (parent === '' || parent === 'doc' || !fields(v, ['type', 'text', 'marks'])) bad()
      if (typeof v.text !== 'string' || !v.text.length || v.text.includes('\0') || /[\uD800-\uDFFF]/u.test(v.text)) return bad()
      characters += [...v.text].length
      if (characters > 200_000) bad(true)
      if ('marks' in v) {
        if (!Array.isArray(v.marks)) return bad()
        if (parent !== 'paragraph' && v.marks.length) bad()
        let previous = -1
        for (const mark of v.marks) {
          if (!object(mark) || !fields(mark, ['type']) || typeof mark.type !== 'string') return bad()
          const rank = ['bold', 'italic', 'strike', 'code'].indexOf(mark.type)
          if (rank < 0 || rank <= previous || mark.type === 'code' && v.marks.length !== 1) bad()
          previous = rank
        }
      }
      return
    }
    if (!['doc', 'title', 'paragraph', 'heading'].includes(String(type))) bad()
    if (type === 'heading') {
      if (!fields(v, ['type', 'attrs', 'content']) || !object(v.attrs)) return bad()
      if (!fields(v.attrs, ['level']) || !Number.isInteger(v.attrs.level) || Number(v.attrs.level) < 1 || Number(v.attrs.level) > 6) bad()
    } else if (!fields(v, ['type', 'content'])) bad()
    if (!('content' in v) && type !== 'doc') return
    if (!Array.isArray(v.content)) return bad()
    if (type === 'doc' && !v.content.length) bad()
    v.content.forEach((child, i) => walk(child, String(type), i))
  }
  walk(value, '', 0)
}
