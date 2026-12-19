import { Mark } from '@tiptap/core'

import { toggleInlineMark } from '../../kernel'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    bold: {
      /** 切换逻辑选区的加粗；不主动改变焦点。 */
      toggleBold: () => ReturnType
    }
  }
}

export const Bold = Mark.create({
  name: 'bold',

  parseHTML: () => [
    {
      tag: 'strong, b',
      // Styles are processed before tag marks. A regular weight must also veto the tag.
      getAttrs: node => isBoldWeight(node.style.fontWeight) === false ? false : null,
    },
    {
      style: 'font-weight',
      getAttrs: weight => isBoldWeight(weight) === true ? null : false,
    },
    {
      style: 'font-weight',
      getAttrs: weight => isBoldWeight(weight) === false ? null : false,
      clearMark: mark => mark.type.name === 'bold',
    },
  ],
  renderHTML: ({ HTMLAttributes }) => ['strong', HTMLAttributes, 0],

  addCommands() {
    return { toggleBold: () => toggleInlineMark(this.type) }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-b': () => {
        if (this.editor.view.hasFocus() && this.editor.can().toggleBold()) this.editor.commands.toggleBold()
        return true
      },
    }
  },
})

function isBoldWeight(value: string): boolean | undefined {
  if (value === 'bold') return true
  if (value === 'normal') return false

  const weight = Number(value)
  return weight >= 1 && weight <= 1000 ? weight >= 700 : undefined
}
