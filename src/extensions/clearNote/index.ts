import { Extension } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { AllSelection, Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'

const clearNoteKey = new PluginKey('clearNote')

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    clearNote: {
      clearNote: () => ReturnType
    }
  }
}

function isWholeNoteSelected({ doc, selection }: Pick<EditorState, 'doc' | 'selection'>): boolean {
  return selection instanceof AllSelection &&
    doc.firstChild?.type.name === 'title' && doc.childCount > 1
}

export const ClearNote = Extension.create({
  name: 'clearNote',

  addCommands() {
    return {
      clearNote: () => ({ editor, state, tr, dispatch }) => {
        const title = state.schema.nodes.title
        const paragraph = state.schema.nodes.paragraph
        if (
          !editor.isEditable || editor.view.composing || !isWholeNoteSelected(tr) || !title || !paragraph
        ) return false

        if (!dispatch) return true

        const emptyTitle = title.create()
        const emptyNote = state.schema.node('doc', null, [emptyTitle, paragraph.create()])
        if (!tr.doc.content.eq(emptyNote.content)) {
          tr.replaceWith(0, tr.doc.content.size, emptyNote.content)
          closeHistory(tr.setMeta(clearNoteKey, true))
        }
        tr.setSelection(TextSelection.near(tr.doc.resolve(1)))
        dispatch(tr.scrollIntoView())
        return true
      },
    }
  },

  addProseMirrorPlugins() {
    const { editor } = this
    return [
      new Plugin({
        key: clearNoteKey,
        props: {
          handleDOMEvents: {
            cut(view, event) {
              const clipboard = event.clipboardData
              if (!clipboard || !editor.can().clearNote() || !view.state.doc.textContent) return false

              const { dom, text } = view.serializeForClipboard(view.state.selection.content())
              clipboard.clearData()
              clipboard.setData('text/html', dom.innerHTML)
              clipboard.setData('text/plain', text)
              if (!editor.commands.clearNote()) return false
              event.preventDefault()
              return true
            },
          },
        },
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some(tr => tr.getMeta(clearNoteKey))) return null
          // Start a fresh undo group for anything typed after clearing.
          return closeHistory(newState.tr)
        },
      }),
    ]
  },

  addKeyboardShortcuts() {
    const clearIfWholeNoteSelected = () => {
      const { editor } = this
      if (!isWholeNoteSelected(editor.state)) return false
      return editor.commands.clearNote()
    }

    return {
      Backspace: clearIfWholeNoteSelected,
      'Mod-Backspace': clearIfWholeNoteSelected,
      'Shift-Backspace': clearIfWholeNoteSelected,
      Delete: clearIfWholeNoteSelected,
      'Mod-Delete': clearIfWholeNoteSelected,
    }
  },
})
