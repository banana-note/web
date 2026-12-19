import { useEffect, useRef, useState } from 'react'
import { NoteActions } from './NoteActions'
import { NoteEditor } from './NoteEditor'
import { useNoteSession } from './useNoteSession'

export function NotePage() {
  const session = useNoteSession()
  const [confirmation, setConfirmation] = useState<'create' | 'resume' | 'check-create' | 'reload' | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (confirmation) dialog.current?.showModal()
    else dialog.current?.close()
  }, [confirmation])
  const newNote = () => {
    if (session.dirty) setConfirmation('create')
    else void session.create()
  }
  return <main className="min-h-screen bg-bg" onKeyDownCapture={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      if (!event.nativeEvent.isComposing && !confirmation) void session.save()
    }
  }}>
    <div className="note-column">
      <NoteActions phase={session.phase} dirty={session.dirty} updatedAt={session.note?.updatedAt}
        canSave={session.canSave} canCreate={session.canCreate} onSave={() => void session.save()} onCreate={newNote} />
      {session.message && <div role="alert" className="note-notice">{session.message}</div>}
      {session.pendingId && <div className="note-notice">
        <p>有一篇新建笔记等待确认。可以先检查结果，或使用相同记录继续创建。</p>
        <div className="notice-actions">
          <button disabled={session.busy} onClick={() => session.dirty ? setConfirmation('check-create') : void session.checkCreate()}>检查新建结果</button>
          <button disabled={session.busy} onClick={() => session.dirty ? setConfirmation('resume') : void session.create(true)}>继续这次新建</button>
        </div>
      </div>}
      {session.phase === 'uncertain' && <div className="notice-actions">
        <button onClick={() => void session.checkSave()}>检查保存结果</button>
        {session.retryAllowed && <button onClick={() => void session.retrySave()}>重试本次保存</button>}
      </div>}
      {session.phase === 'conflict' && <div className="note-notice">
        <p>请先复制需要保留的文字，再决定是否加载服务器内容。</p>
        <button onClick={() => setConfirmation('reload')}>重新加载</button>
      </div>}
      {session.phase === 'reloading' && <div className="notice-actions">
        <span role="status">正在重新加载…</span><button onClick={session.cancelReload}>取消加载</button>
      </div>}
      {session.note ? <NoteEditor key={session.generation} content={session.note.content} generation={session.generation}
        locked={session.locked} onEditor={session.setEditor} onChange={session.changed} onInvalid={session.invalidContent} />
        : session.phase === 'loading' || session.phase === 'creating' || session.phase === 'checking'
          ? <div className="note-empty" role="status">{session.phase === 'creating' ? '正在新建笔记…' : '正在打开笔记…'}</div>
          : session.phase === 'error'
            ? <section className="note-empty"><h1>无法打开这篇笔记</h1><div className="notice-actions">
              <button onClick={() => void session.retryOpen()}>重试</button><a href="/">返回入口</a>
            </div></section>
            : !session.pendingId && <section className="note-empty"><h1>从一篇笔记开始</h1><p>新建笔记，写下想法，手动保存后可以再次打开。</p>
              <button className="primary" disabled={session.busy} onClick={newNote}>新建第一篇笔记</button>
            </section>}
    </div>
    <dialog ref={dialog} className="note-dialog" onCancel={() => setConfirmation(null)} onClose={() => setConfirmation(null)}>
      <h2>放弃当前未保存的修改？</h2>
      <p>{confirmation === 'reload' ? '加载服务器内容会替换当前编辑。请先复制需要保留的文字。' : '创建成功后将打开新的笔记，请先保存需要保留的修改。'}</p>
      <div className="notice-actions">
        <button autoFocus onClick={() => setConfirmation(null)}>继续编辑</button>
        <button className="primary" onClick={() => {
          const action = confirmation
          setConfirmation(null)
          if (action === 'reload') void session.reload()
          else if (action === 'check-create') void session.checkCreate()
          else if (action === 'resume') void session.create(true)
          else void session.create()
        }}>{confirmation === 'reload' ? '放弃修改并加载' : '放弃修改并新建'}</button>
      </div>
    </dialog>
  </main>
}
