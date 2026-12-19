import { Extension } from '@tiptap/core'

function splitParagraphAtBreaks(paragraph: HTMLParagraphElement): boolean {
  const doc = paragraph.ownerDocument
  const walker = doc.createTreeWalker(paragraph, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
  const breaks: Node[] = []
  let sawText = false
  let internalBreakCount = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeName === 'BR' && sawText) {
      breaks.push(node)
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      sawText = true
      internalBreakCount = breaks.length
    }
  }
  if (!internalBreakCount) return false

  const range = doc.createRange()
  const parts = doc.createDocumentFragment()
  const appendPart = () => {
    let content: Node = range.cloneContents()
    // Range 不会复制同时包含两个端点的标签，补回共享的行内外层。
    for (let ancestor: Node | null = range.commonAncestorContainer; ancestor && ancestor !== paragraph; ancestor = ancestor.parentNode) {
      const wrapper = ancestor.cloneNode(false)
      wrapper.appendChild(content)
      content = wrapper
    }
    const part = doc.createElement('p')
    part.append(content)
    parts.append(part)
  }

  range.selectNodeContents(paragraph)
  for (const br of breaks.slice(0, internalBreakCount)) {
    range.setEndBefore(br)
    appendPart()
    range.setStartAfter(br)
  }
  range.setEnd(paragraph, paragraph.childNodes.length)
  appendPart()
  paragraph.replaceWith(parts)
  return true
}

export const PasteParagraphBreaks = Extension.create({
  name: 'pasteParagraphBreaks',

  transformPastedHTML(html) {
    const { $from, $to } = this.editor.state.selection
    if ($from.parent.type.name !== 'paragraph' || $to.parent.type.name !== 'paragraph' || !/<br[\s/>]/i.test(html)) {
      return html
    }

    const template = document.createElement('template')
    template.innerHTML = html
    if (template.content.querySelector('[data-pm-slice]')) return html

    let changed = false
    for (const paragraph of template.content.querySelectorAll('p')) {
      if (splitParagraphAtBreaks(paragraph)) changed = true
    }
    return changed ? template.innerHTML : html
  },
})
