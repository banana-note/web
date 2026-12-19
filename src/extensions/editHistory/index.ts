import { Extension, type Command as TiptapCommand } from '@tiptap/core'
import { history, redo as redoHistory, undo as undoHistory } from '@tiptap/pm/history'
import { keydownHandler } from '@tiptap/pm/keymap'
import { Plugin, type Command } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    editHistory: {
      undo: () => ReturnType
      redo: () => ReturnType
    }
  }
}

type HistoryAction = 'undo' | 'redo'

const historyCommand = (command: Command): TiptapCommand => ({ editor, state, tr, dispatch }) => {
  // The history stack only describes changes in dispatched transactions.
  if (!editor.isEditable || editor.view.composing || tr.docChanged) return false
  return command(state, dispatch)
}

export const EditHistory = Extension.create({
  name: 'editHistory',

  addCommands() {
    return {
      undo: () => historyCommand(undoHistory),
      redo: () => historyCommand(redoHistory),
    }
  },

  addProseMirrorPlugins() {
    const { editor } = this
    const runHistory = (view: EditorView, action: HistoryAction): boolean => {
      if (!view.editable || !view.hasFocus() || view.composing) return false
      if (editor.can()[action]()) editor.commands[action]()
      // Once the editor owns the shortcut, prevent native DOM history.
      return true
    }
    const shortcut = (action: HistoryAction): Command =>
      (_state, _dispatch, view) => !!view && runHistory(view, action)
    const handleHistoryKey = keydownHandler({
      'Mod-z': shortcut('undo'),
      'Mod-Shift-z': shortcut('redo'),
      'Mod-y': shortcut('redo'),
    })

    return [
      new Plugin({
        props: {
          handleKeyDown: (view, event) => !event.isComposing && handleHistoryKey(view, event),
          handleDOMEvents: {
            beforeinput(view, event) {
              const { inputType, isComposing } = event as InputEvent
              const action = inputType === 'historyUndo' ? 'undo' : inputType === 'historyRedo' ? 'redo' : null
              if (!action) return false

              // Intercept before history()'s built-in handler, which only checks editability.
              if (event.cancelable) {
                event.preventDefault()
                if (!isComposing) runHistory(view, action)
              }
              return true
            },
          },
        },
      }),
      history(),
    ]
  },
})
