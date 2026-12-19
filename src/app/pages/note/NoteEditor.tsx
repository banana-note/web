import { useEffect, useLayoutEffect, useRef } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import type { JSONContent } from '@tiptap/core'
import { buildEditorOptions } from '../../../kernel'
import { EDITOR_EXTENSIONS } from './editorExtensions'

interface Props {
  content: JSONContent
  generation: number
  locked: boolean
  onEditor: (editor: Editor | null) => void
  onChange: () => void
  onInvalid: () => void
}

/** Editor owns live content. Save acknowledgements never reapply content. */
export function NoteEditor({ content, generation, locked, onEditor, onChange, onInvalid }: Props) {
  const callbacks = useRef({ onEditor, onChange, onInvalid })
  useLayoutEffect(() => { callbacks.current = { onEditor, onChange, onInvalid } })
  const invalid = useRef(false)
  // Tiptap may report invalid initial content while constructing Editor in render.
  // Only latch a ref here; notifying React is deferred to a microtask/effect.
  const options = buildEditorOptions({
    extensions: EDITOR_EXTENSIONS, content,
    onContentError: () => {
      invalid.current = true
      queueMicrotask(() => callbacks.current.onInvalid())
    },
  })
  const editor = useEditor({
    // eslint-disable-next-line react/refs
    ...options,
    editorProps: {
      ...options.editorProps,
      attributes: {
        role: 'textbox',
        'aria-label': '笔记编辑区',
        'aria-multiline': 'true',
      },
    },
    onUpdate: () => callbacks.current.onChange(),
  }, [generation])

  useEffect(() => {
    callbacks.current.onEditor(editor)
    if (invalid.current) callbacks.current.onInvalid()
    return () => callbacks.current.onEditor(null)
  }, [editor])
  useEffect(() => {
    editor?.setEditable(!locked && !invalid.current)
  }, [editor, locked])
  return <EditorContent editor={editor} />
}
