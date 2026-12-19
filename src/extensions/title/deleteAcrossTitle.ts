import { TextSelection, type Command } from '@tiptap/pm/state'

export const deleteAcrossTitle: Command = (state, dispatch, view) => {
  const { selection } = state
  if (!view?.editable || view.composing || !(selection instanceof TextSelection) || selection.empty) {
    return false
  }

  const { $from, $to } = selection
  if (
    $from.depth !== 1 || $to.depth !== 1 || $from.parent.type !== state.schema.nodes.title ||
    $from.sameParent($to) || !$to.parent.isTextblock
  ) return false

  if (dispatch) {
    // 从右往左分开删除，保留两端文本块的类型和未选中的内容。
    const tr = state.tr
      .delete($to.start(), $to.pos)
      .delete($from.after(), $to.before())
      .delete($from.pos, $from.end())
    tr.setSelection(TextSelection.create(tr.doc, $from.pos))
    // 全文文本选区也保留两个边界块，跳过 core 的空文档转换。
    dispatch(tr.setMeta('preventClearDocument', true).scrollIntoView())
  }
  return true
}
