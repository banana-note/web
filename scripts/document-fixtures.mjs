import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const target = new URL('../testdata/document-v2.json', import.meta.url)
const manifest = new URL('../testdata/document-v2.source.json', import.meta.url)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
if (process.argv.includes('--sync')) {
  const source = new URL('../../api/testdata/document-v2.json', import.meta.url)
  const data = readFileSync(source)
  mkdirSync(new URL('../testdata/', import.meta.url), { recursive: true })
  writeFileSync(target, data)
  writeFileSync(manifest, JSON.stringify({ source: 'banana-note/api:testdata/document-v2.json', sha256: hash(data) }, null, 2) + '\n')
} else {
  const expected = JSON.parse(readFileSync(manifest, 'utf8'))
  if (hash(readFileSync(target)) !== expected.sha256) throw new Error('Derived fixture changed; synchronize from api')
}
console.log('Document fixture digest verified')
