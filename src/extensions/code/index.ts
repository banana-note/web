import { Mark } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'

import { toggleInlineMark } from '../../kernel'

function preserveInlineCodeWhitespace(html: string): string {
  if (!/<code[\s>]/i.test(html)) return html

  const template = document.createElement('template')
  template.innerHTML = html
  let changed = false

  for (const code of template.content.querySelectorAll('code')) {
    const text = code.textContent ?? ''
    if (
      code.style.whiteSpace || code.closest('pre') || code.querySelector('br') ||
      /[\r\n]/.test(text) || !/ {2}|\t/.test(text.trim())
    ) continue

    // ProseMirror preserves whitespace locally when parsing a pre-wrapped element.
    code.style.whiteSpace = 'pre-wrap'
    changed = true
  }

  return changed ? template.innerHTML : html
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    code: {
      /** 切换逻辑选区的行内代码；遵守格式互斥，不主动改变焦点。 */
      toggleCode: () => ReturnType
    }
  }
}

export const Code = Mark.create({
  name: 'code',
  excludes: '_',
  code: true,
  keepOnSplit: false,

  parseHTML: () => [{ tag: 'code' }],
  renderHTML: ({ HTMLAttributes }) => ['code', HTMLAttributes, 0],

  addProseMirrorPlugins: () => [
    new Plugin({ props: { transformPastedHTML: preserveInlineCodeWhitespace } }),
  ],

  addCommands() {
    return { toggleCode: () => toggleInlineMark(this.type) }
  },

  addKeyboardShortcuts() {
    return {
      'Mod-e': () => {
        if (this.editor.view.hasFocus() && this.editor.can().toggleCode()) this.editor.commands.toggleCode()
        return true
      },
    }
  },
})
