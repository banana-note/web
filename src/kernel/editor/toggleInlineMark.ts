import type { Command } from '@tiptap/core'
import type { Mark, MarkType } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'

/** 共同的格式命令保护；使用调用方的 state/commands，保留 chain 与 can 的语义。 */
export const toggleInlineMark = (markType: MarkType): Command => ({ editor, view, state, commands }) => {
  const { selection, doc } = state

  if (!editor.isEditable || view.composing) return false
  if (!(selection instanceof TextSelection)) return false

  // 与原生 Mark.addToSet 一致：新 mark 排斥旧 mark 时可替换；反向排斥才阻止添加。
  const blocksMark = (marks: readonly Mark[]) => marks.some((mark) => (
    mark.type.excludes(markType) && !markType.excludes(mark.type)
  ))

  if (selection.empty) {
    const { $from } = selection
    if (!$from.parent.type.allowsMarkType(markType) || blocksMark(state.storedMarks ?? $from.marks())) {
      return false
    }
    return commands.toggleMark(markType)
  }

  const { from, to } = selection
  let allowed = true
  let hasInlineContent = false
  doc.nodesBetween(from, to, (node, pos) => {
    if (!allowed) return false
    if (node.isTextblock) {
      // 端点可以停在相邻块的文字边界，选区并未进入该块内容。
      const selectsBlockContent = from < pos + node.nodeSize - 1 && to > pos + 1
      if (selectsBlockContent && !node.type.allowsMarkType(markType)) allowed = false
    }
    if (node.isInline) {
      hasInlineContent = true
      if (blocksMark(node.marks)) allowed = false
    }
    return allowed && !node.isInline
  })
  return allowed && hasInlineContent && commands.toggleMark(markType)
}
