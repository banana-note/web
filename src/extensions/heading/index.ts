import { InputRule, Node, type Command } from '@tiptap/core'
import type { NodeType } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'

const LEVELS = [1, 2, 3, 4, 5, 6] as const
export type HeadingLevel = (typeof LEVELS)[number]

function isHeadingLevel(value: unknown): value is HeadingLevel {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6
}

function validateLevel(value: unknown): void {
  if (!isHeadingLevel(value)) throw new RangeError('Heading level must be an integer from 1 to 6')
}

function changeHeading(heading: NodeType, level: HeadingLevel, toggle: boolean): Command {
  return ({ editor, tr, dispatch }) => {
    const { selection, doc } = tr
    if (
      !isHeadingLevel(level) || !editor.isEditable || editor.view.composing ||
      !(selection instanceof TextSelection)
    ) return false

    const paragraph = doc.type.schema.nodes.paragraph
    const isBodyBlock = (type: NodeType) => type === paragraph || type === heading
    const { $from, $to } = selection
    if (!isBodyBlock($from.parent.type) || !isBodyBlock($to.parent.type)) return false

    let { from, to } = selection
    if (!$from.sameParent($to)) {
      // 端点停在相邻块的文本边缘时，仅选到了分隔边界。
      if (from === $from.end()) from = $from.after()
      if (to === $to.start()) to = $to.before()
      if (from >= to) return false
    }

    const attributes = { level }
    let allowed = true
    let blocks = 0
    let matching = 0
    doc.nodesBetween(from, to, (node) => {
      if (!node.isTextblock) return true
      if (!isBodyBlock(node.type)) allowed = false
      blocks++
      if (node.hasMarkup(heading, attributes)) matching++
      return false
    })
    if (!allowed || !blocks) return false

    const allMatching = matching === blocks
    if (!toggle && allMatching) return false
    if (dispatch) {
      const toParagraph = toggle && allMatching
      tr.setBlockType(from, to, toParagraph ? paragraph : heading, toParagraph ? null : attributes).scrollIntoView()
    }
    return true
  }
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    heading: {
      setHeading: (attributes: { level: HeadingLevel }) => ReturnType
      toggleHeading: (attributes: { level: HeadingLevel }) => ReturnType
    }
  }
}

export const Heading = Node.create({
  name: 'heading',
  group: 'block',
  content: 'inline*',
  marks: '',
  defining: true,

  addAttributes: () => ({
    level: {
      default: 1,
      rendered: false,
      validate: validateLevel,
      // HTML 级别只来自标签，不接受外部 level 属性覆盖它。
      parseHTML: () => null,
    },
  }),

  parseHTML: () => LEVELS.map((level) => ({
    tag: `h${level}:not([data-note-title])`,
    attrs: { level },
  })),

  renderHTML({ node, HTMLAttributes }) {
    validateLevel(node.attrs.level)
    return [`h${node.attrs.level}`, HTMLAttributes, 0]
  },

  addCommands() {
    return {
      setHeading: ({ level }) => changeHeading(this.type, level, false),
      toggleHeading: ({ level }) => changeHeading(this.type, level, true),
    }
  },

  addKeyboardShortcuts() {
    return {
      ...Object.fromEntries(LEVELS.map((level) => [
        `Ctrl-${level}`,
        () => {
          if (this.editor.view.hasFocus()) this.editor.commands.toggleHeading({ level })
          // 只处理宿主实际送达编辑器的按键；无法覆盖浏览器保留的标签页快捷键。
          return true
        },
      ])),
      Enter: () => {
        const { editor } = this
        const { selection } = editor.state
        if (
          !(selection instanceof TextSelection) || !selection.empty ||
          selection.$from.parent.type.name !== this.name || selection.$from.parent.content.size > 0
        ) return false

        if (!editor.isEditable || !editor.view.hasFocus() || editor.view.composing) return true
        // core 在空 Heading 中会再插入段落；这里按约定将原块直接恢复为段落。
        return editor.commands.setParagraph()
      },
    }
  },

  addInputRules() {
    return [new InputRule({
      find: /^(#{1,6}) $/,
      handler: ({ state, range, match }) => {
        const { editor } = this
        const { selection } = state
        const $start = state.doc.resolve(range.from)
        const level = match[1].length
        // Read pending marks before Tiptap's provisional text insertion clears them.
        const typingCode = editor.view.state.storedMarks?.some(mark => mark.type.spec.code)

        if (
          !editor.isEditable || !editor.view.hasFocus() || editor.view.composing ||
          typingCode || !selection.empty || $start.parent.type.name !== 'paragraph' ||
          $start.parentOffset !== 0 || !isHeadingLevel(level) ||
          !$start.node(-1).canReplaceWith($start.index(-1), $start.indexAfter(-1), this.type)
        ) return null

        state.tr.delete(range.from, range.to).setBlockType(range.from, range.from, this.type, { level })
      },
    })]
  },
})
