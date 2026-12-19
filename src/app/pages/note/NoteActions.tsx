interface Props {
  phase: string
  dirty: boolean
  updatedAt?: string
  canSave: boolean
  canCreate: boolean
  onSave: () => void
  onCreate: () => void
}

export function NoteActions({ phase, dirty, updatedAt, canSave, canCreate, onSave, onCreate }: Props) {
  const status = phase === 'saving' ? '保存中…'
    : phase === 'uncertain' || phase === 'checking' ? '保存结果待确认'
      : phase === 'conflict' ? '需要处理冲突'
        : dirty ? '未保存'
          : updatedAt ? `已保存 · ${new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''
  return <div className="note-actions">
    <button type="button" onClick={onCreate} disabled={!canCreate}>新建笔记</button>
    <div className="note-save-actions">
      <span role="status" aria-live="polite">{status}</span>
      <button type="button" className="primary" onClick={onSave} disabled={!canSave}>保存</button>
      <span className="shortcut-hint">Ctrl+S / Cmd+S</span>
    </div>
  </div>
}
