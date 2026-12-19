import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const fixtures = JSON.parse(await readFile(new URL('../testdata/document-v2.json', import.meta.url), 'utf8'))
const vite = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, watch: null, ws: false },
})

try {
  const { parseDocument } = await vite.ssrLoadModule('/src/app/pages/note/editorExtensions.ts')
  let failed = 0
  for (const fixture of fixtures.cases) {
    let actual = 'accepted'
    try {
      parseDocument(fixture.content)
    } catch (cause) {
      actual = cause?.code ?? String(cause)
    }

    const expected = fixture.valid ? 'accepted' : 'INVALID_CONTENT'
    if (actual !== expected) {
      failed++
      console.error(`[${fixture.name}] expected ${expected}, got ${actual}`)
    }
  }

  console.log(`Document contract ${fixtures.contractVersion}: ${fixtures.cases.length - failed}/${fixtures.cases.length} cases passed`)
  if (failed) process.exitCode = 1
} finally {
  await vite.close()
}
