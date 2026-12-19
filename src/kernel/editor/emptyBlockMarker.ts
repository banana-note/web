import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type Selection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/**
 * 给块打两个**纯事实**标记,不含任何策略——哪个块该显示什么由 `index.css` 决定:
 *
 * - `is-empty`:这个文本块是空的
 * - `has-caret`:编辑器有焦点,且光标正落在这个块里
 *
 * 类名与 `src/index.css` 的选择器**必须成对**,改一边就得改另一边。这是本文件唯一的对外契约。
 *
 * 焦点这一半必须读 selection:CSS 的 `:focus` 问不出"哪个块里有光标",因为 contenteditable
 * 的焦点永远落在编辑器根上。
 */
const emptyBlockMarkerKey = new PluginKey<DecorationSet>('emptyBlockMarker')

function emptyBlockDecorations(doc: Node): DecorationSet {
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    if (node.content.size === 0) {
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-empty' }))
    }
    return false
  })
  return DecorationSet.create(doc, decorations)
}

export const EmptyBlockMarker = Extension.create({
  name: 'emptyBlockMarker',

  addProseMirrorPlugins() {
    // 不用 `this.editor.isFocused`:那是 focusEvents 扩展维护的缓存字段,只在
    // `enableCoreExtensions` 打开时才存在,依赖它等于把正确性挂在"另一个扩展恰好注册了"上。
    let focused = false

    return [
      new Plugin<DecorationSet>({
        key: emptyBlockMarkerKey,

        state: {
          init: (_, { doc }) => emptyBlockDecorations(doc),
          apply: (tr, emptyBlocks) => tr.docChanged ? emptyBlockDecorations(tr.doc) : emptyBlocks,
        },

        props: {
          decorations(state) {
            const { doc, selection } = state
            const emptyBlocks = emptyBlockMarkerKey.getState(state) ?? DecorationSet.empty
            const caret = caretBlockPos(selection, focused)
            if (caret === -1) return emptyBlocks

            const { nodeSize } = selection.$from.parent
            return emptyBlocks.add(doc, [Decoration.node(caret, caret + nodeSize, { class: 'has-caret' })])
          },

          handleDOMEvents: {
            // 焦点变化不产生 transaction,装饰不会自己刷新,所以得自己派发一次。
            // 这个事务不带任何 step,唯一目的是让 state 变一变以触发重算。
            focus: (view) => {
              focused = true
              view.dispatch(view.state.tr.setMeta(emptyBlockMarkerKey, 'focus'))
              return false // 不拦截:tiptap 自己的 focusEvents 还要用这个事件
            },
            blur: (view) => {
              focused = false
              view.dispatch(view.state.tr.setMeta(emptyBlockMarkerKey, 'blur'))
              return false
            },
          },
        },
      }),
    ]
  },
})

/**
 * 光标所在**文本块**的起始位置;没有焦点、或光标不在文本块里时返回 `-1`。
 *
 * 返回值要和 `doc.descendants` 给的 `pos` 直接比较,所以是"块的起始位置"而不是光标的位置。
 */
function caretBlockPos(selection: Selection, focused: boolean): number {
  if (!focused || !(selection instanceof TextSelection)) return -1

  const { $cursor } = selection
  if (!$cursor?.parent.isTextblock) return -1

  return $cursor.before($cursor.depth)
}
