import { isiOS, isMacOS, Node, type KeyboardShortcutCommand } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { AllSelection, Plugin, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

import { Doc, Paragraph } from '../../kernel'
import { deleteAcrossTitle } from './deleteAcrossTitle'
import { enterFromTitle } from './enterFromTitle'

const protectTitleFromBackspace: KeyboardShortcutCommand = ({ editor }) => {
  const { doc, selection } = editor.state
  if (!editor.isEditable || editor.view.composing || !(selection instanceof TextSelection) || !selection.empty) {
    return false
  }

  const { $head } = selection
  const title = doc.firstChild
  if ($head.depth !== 1 || $head.index(0) !== 1 || title?.type.name !== 'title' ||
    $head.parentOffset !== 0 || !$head.parent.isTextblock) {
    return false
  }

  // A nonempty body can select the whole Title. An empty body can move the caret into it.
  if ($head.parent.content.size > 0) return true

  // Let the default keymap undo a just-applied Heading input rule before handling the boundary.
  return title.content.size > 0 && !editor.can().undoInputRule()
}

const deleteSelectionAcrossTitle: KeyboardShortcutCommand = ({ editor }) => {
  const { view } = editor
  return deleteAcrossTitle(view.state, view.dispatch, view)
}

const handleBackspace: KeyboardShortcutCommand = context =>
  deleteSelectionAcrossTitle(context) || protectTitleFromBackspace(context)

const handleDelete: KeyboardShortcutCommand = context => {
  const { view } = context.editor
  const { selection, schema } = view.state
  if (!view.editable || view.composing || !(selection instanceof TextSelection)) return false

  const block = selection.$cursor?.parent
  // The default forward delete removes an empty block before trying to join.
  if (block && block.type === schema.nodes.title && block.content.size === 0) return true
  return deleteSelectionAcrossTitle(context)
}

function replaceWholeNoteWithTitle(view: EditorView, text: string): boolean {
  const { state } = view
  const { doc, selection, schema } = state
  const { title, paragraph } = schema.nodes

  if (
    !view.editable || view.composing || !text || /[\r\n]/.test(text) ||
    !(selection instanceof AllSelection) || !title || !paragraph ||
    doc.firstChild?.type !== title || doc.childCount < 2
  ) return false

  const transaction = state.tr.replaceWith(0, doc.content.size, [
    title.create(null, schema.text(text)),
    paragraph.create(),
  ])
  transaction.setSelection(TextSelection.create(transaction.doc, 1 + text.length))
  view.dispatch(closeHistory(transaction.scrollIntoView()))
  return true
}

/**
 * 笔记标题。**全篇至多一个**,这一点与正文里可以有无数个的 `Heading` 是两个概念
 * (中文都能叫"标题",所以代码名必须分开,见 docs/glossary.md)。
 */
const Title = Node.create({
  name: 'title',
  content: 'inline*',
  marks: '',

  // 刻意**不声明 `group`**:一旦进了 `block` 组,`doc` 的 `block+` 就会无条件收下它,
  // 「至多一个、必须在最前」会无声蒸发。约束靠下面 `DocWithTitle` 的 content 表达式表达。
  //
  // `isolating` 挡的是"正文被吞进标题"(joinBackward 会把段落并进标题且不报错)。
  // 代价是内核那三条 Enter 命令全部拒绝 isolating 节点,所以下面把 Enter 接回来。
  isolating: true,

  // `data-note-title` 用来和将来 `Heading` 扩展产出的 `h1` 区分开——光凭标签名分辨不了。
  // `mb-6` 是标题与正文的间距(Figma `space/24`,映射规则 `space/N` ↔ 类名 `N/4`)。
  parseHTML: () => [{ tag: 'h1[data-note-title]' }],
  renderHTML: () => ['h1', { 'data-note-title': '', class: 'text-title font-bold text-ink mb-6' }, 0],

  addProseMirrorPlugins() {
    const { type } = this
    return [new Plugin({
      props: {
        transformPastedText(text, _plain, view) {
          const { $from, $to } = view.state.selection
          if ($from.parent.type !== type || !$from.sameParent($to) || $to.parentOffset === $to.parent.content.size) {
            return text
          }
          return text.replace(/\r\n?|\n/g, ' ')
        },
        handlePaste(view, event, slice) {
          const { state } = view
          const { selection } = state
          if (!view.editable || view.composing || !slice.size) return false

          if (selection instanceof AllSelection) {
            if (state.doc.firstChild?.type !== type) return false
            const transaction = state.tr.replaceSelection(slice)
            if (transaction.doc.firstChild?.type === type) return false

            transaction.insert(0, type.create())
            view.dispatch(closeHistory(transaction.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste')))
            return true
          }

          const { $from, $to } = selection
          if (
            !(selection instanceof TextSelection) || selection.empty ||
            $from.depth !== 1 || $to.depth !== 1 || $from.parent.type !== type ||
            $from.parent === $to.parent || !$to.parent.isTextblock
          ) return false

          const clipboard = event.clipboardData
          const plain = clipboard?.getData('text/plain')
          if (!plain || /[\r\n\u2028\u2029]/.test(plain) || clipboard?.types.includes('text/html')) return false

          const text = slice.content.firstChild?.textContent
          if (!text || slice.content.childCount !== 1) return false

          // Apply changes right to left so the original block boundaries stay valid.
          const transaction = state.tr
            .delete($to.start(), $to.pos)
            .delete($from.after(), $to.before())
            .insertText(text, $from.pos, $from.end())
          transaction.setSelection(TextSelection.create(transaction.doc, $from.pos + text.length))
          view.dispatch(closeHistory(transaction.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste')))
          return true
        },
        handleTextInput(view, from, to, text) {
          if (from !== 0 || to !== view.state.doc.content.size) return false
          return replaceWholeNoteWithTitle(view, text)
        },
        handleDOMEvents: {
          beforeinput(view, event) {
            if (event.inputType !== 'insertText' || event.isComposing || !event.cancelable || !event.data) {
              return false
            }
            if (!replaceWholeNoteWithTitle(view, event.data)) return false
            event.preventDefault()
            return true
          },
        },
      },
    })]
  },

  addKeyboardShortcuts: () => ({
    Enter: ({ editor }) => enterFromTitle(editor.state, (tr) => editor.view.dispatch(tr)),
    Backspace: handleBackspace,
    'Mod-Backspace': handleBackspace,
    'Shift-Backspace': handleBackspace,
    Delete: handleDelete,
    'Mod-Delete': handleDelete,
    ...((isMacOS() || isiOS()) ? {
      'Alt-Backspace': protectTitleFromBackspace,
      'Ctrl-h': protectTitleFromBackspace,
    } : {}),
  }),

})

/**
 * 覆盖内核的 `doc`,把 content 从 `block+` 收紧成 `(title block*) | block+`:
 * 要么以 title 开头,要么一个 title 都没有——空标题是合法的,所以 `|` 那一半不能少。
 */
const DocWithTitle = Doc.extend({ content: '(title block*) | block+' })

const ParagraphWithTitle = Paragraph.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      setParagraph: () => ({ tr, commands }) => {
        const title = tr.doc.firstChild
        if (title?.type.name === Title.name && tr.selection.from < title.nodeSize) return false
        return commands.setNode(this.name)
      },
    }
  },
})

/**
 * 标题、引用它的文档 schema 和保护它的段落命令一起注册。
 */
export const titleExtensions = [Title, DocWithTitle, ParagraphWithTitle]
