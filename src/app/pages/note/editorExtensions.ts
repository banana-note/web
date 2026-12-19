import { getSchema, type JSONContent } from '@tiptap/core'
import { Bold } from '../../../extensions/bold'
import { ClearInlineFormatting } from '../../../extensions/clearInlineFormatting'
import { ClearNote } from '../../../extensions/clearNote'
import { Code } from '../../../extensions/code'
import { EditHistory } from '../../../extensions/editHistory'
import { Heading } from '../../../extensions/heading'
import { Italic } from '../../../extensions/italic'
import { PasteParagraphBreaks } from '../../../extensions/pasteParagraphBreaks'
import { Strike } from '../../../extensions/strike'
import { titleExtensions } from '../../../extensions/title'
import { composeExtensions, EmptyBlockMarker, KERNEL_BUILTIN_EXTENSIONS } from '../../../kernel'
import { validateContent } from '../../notes/validateContent'

export const EDITOR_EXTENSIONS = composeExtensions(KERNEL_BUILTIN_EXTENSIONS, [
  ...titleExtensions, Bold, Italic, Strike, Code, Heading,
  EditHistory, ClearInlineFormatting, ClearNote, PasteParagraphBreaks, EmptyBlockMarker,
])
const schema = getSchema([...EDITOR_EXTENSIONS])

export function parseDocument(content: JSONContent) {
  validateContent(content)
  const doc = schema.nodeFromJSON(content)
  doc.check()
  return doc
}
