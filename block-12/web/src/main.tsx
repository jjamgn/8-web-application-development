import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChatClient } from './chat';
import { bytes, isRoom, normalizeName, BODY_LIMIT, type RoomId } from './protocol';
import { ordered } from './state';
import { senderStyle, continuesGroup } from './presentation';
import { Editor } from './Editor';
import { RichContent } from './RichContent';
import './styles.css';

const roomPath = (): RoomId => { const id = location.pathname.split('/')[2] || ''; return isRoom(id) ? id : 'chung'; };
const labels = { connecting: 'Đang kết nối', joining: 'Đang vào phòng', syncing: 'Đang đồng bộ', connected: 'Đã kết nối', offline: 'Mất kết nối', error: 'Cần thử lại' };
function App() {
  const [name, setName] = useState(''); const [error, setError] = useState('');
  const [client, setClient] = useState<ChatClient | null>(null);
  if (!client) return <main className="welcome">
    <div className="welcome-story"><span className="eyebrow">PHÒNG CHUNG · GOOD VIBES ONLY</span><div className="story-sticker" aria-hidden="true">say heyyy! ✦</div><h1>Chuyện nhỏ.<br />Niềm vui <em>to.</em></h1><p>Một góc nhỏ cho hội bạn. Thả một lời chào, khoe một tấm ảnh, kể nhau nghe chuyện hôm nay.</p><div className="story-tags"><span>✳ Tám chuyện</span><span>♡ Chia sẻ</span><span>↗ Kết nối</span></div><div className="welcome-mark" aria-hidden="true">☺</div><span className="story-footnote">Cứ là bạn thôi. Câu chuyện còn lại để chúng mình.</span></div>
    <form className="welcome-form" onSubmit={event => { event.preventDefault(); try { const normalized = normalizeName(name); const chat = new ChatClient(normalized, roomPath()); history.replaceState(null, '', `/rooms/${chat.roomId}`); setClient(chat); } catch (e) { setError((e as Error).message); } }}>
      <span className="brand"><span className="brand-icon" aria-hidden="true">✳</span> phòng chung<span>®</span></span><span className="form-badge">HỘI MÌNH Ở ĐÂY NÈ</span><h2>Bạn tên gì thế?</h2><p>Đặt một cái tên xinh, rồi vào tám thôi.</p>
      <label htmlFor="display-name">Tên hiển thị</label><input id="display-name" autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} aria-describedby="name-error" autoFocus />
      <p id="name-error" role="alert">{error}</p><button className="primary" type="submit">Vào phòng chat</button>
    </form>
  </main>;
  return <Chat client={client} onExit={() => { client.stop(); setClient(null); history.pushState(null, '', '/'); }} />;
}
function Chat({ client, onExit }: { client: ChatClient; onExit: () => void }) {
  const [, refresh] = useReducer(n => n + 1, 0);
  const viewport = useRef<HTMLDivElement>(null); const atBottom = useRef(true); const prepend = useRef<{ height: number; top: number } | null>(null);
  const [unread, setUnread] = useState(false); const previousCount = useRef(0); const lastRoom = useRef(client.roomId);
  useEffect(() => { const unsubscribe = client.subscribe(refresh); client.start(); const pop = () => client.selectRoom(roomPath(), false); window.addEventListener('popstate', pop); return () => { unsubscribe(); client.stop(); window.removeEventListener('popstate', pop); }; }, [client]);
  const roomId = client.roomId; const room = client.rooms[roomId]; const messages = ordered(room);
  const canonicalAttempt = messages.some(m => m.clientMessageId === room.attempt?.payload.clientMessageId);
  useLayoutEffect(() => {
    const element = viewport.current; if (!element) return;
    if (lastRoom.current !== roomId) { atBottom.current = true; setUnread(false); lastRoom.current = roomId; }
    if (prepend.current && !room.loadingOlder) { element.scrollTop = prepend.current.top + element.scrollHeight - prepend.current.height; prepend.current = null; }
    else if (atBottom.current) element.scrollTop = element.scrollHeight;
    else if (messages.length > previousCount.current && !room.loadingOlder && !prepend.current) setUnread(true);
    previousCount.current = messages.length;
  }, [messages.length, roomId, room.loadingOlder, room.attempt?.status]);
  const bottom = () => { const element = viewport.current; if (element) element.scrollTop = element.scrollHeight; atBottom.current = true; setUnread(false); };
  const blocked = !!room.attempt;
  const pendingStatus = room.attempt?.status === 'sending' ? 'Đang gửi' : room.attempt?.status === 'uncertain' ? 'Chưa xác nhận' : 'Lỗi';
  return <div className="workspace">
    <aside className="sidebar"><a className="brand" href="/" onClick={e => { e.preventDefault(); onExit(); }}><span className="brand-icon" aria-hidden="true">✳</span> phòng chung<span>®</span></a><p className="eyebrow">GÓC TÁM CHUYỆN</p>
      <nav aria-label="Phòng chat">{(['chung', 'web'] as const).map(id => <button key={id} aria-current={roomId === id ? 'page' : undefined} onClick={() => client.selectRoom(id)}><span className="hash">#</span><span>{client.roomList.find(r => r.id === id)?.name || (id === 'chung' ? 'Chung' : 'Web')}</span>{id === roomId && <span className="room-mark" aria-hidden="true" />}</button>)}</nav>
      <div className="sidebar-note"><span className="note-star" aria-hidden="true">✦</span><strong>Ít ngại ngùng,<br />nhiều chuyện vui.</strong><p>Hai phòng công khai.<br />Cứ thoải mái là chính mình.</p><span className="note-smile" aria-hidden="true">☺</span></div>
      <div className="identity" style={senderStyle(client.connectionId)}><div className="avatar">{[...client.name][0].toUpperCase()}</div><div><strong>{client.name}</strong><span>Tên hiển thị tự chọn</span></div><button aria-label="Rời ứng dụng" onClick={onExit}>Thoát</button></div>
    </aside>
    <main className="chat-panel"><header className="chat-header"><div className="room-heading"><span className="room-icon" aria-hidden="true">{roomId === 'chung' ? '☺' : '⌘'}</span><div><span className="eyebrow">{roomId === 'chung' ? 'CHUYỆN GÌ CŨNG KỂ' : 'CÙNG NHAU BUILD ĐIỀU HAY'}</span><h1><span>#</span> {roomId === 'chung' ? 'Chung' : 'Web'}</h1></div></div><span className={`connection ${client.phase}`} role="status">{labels[client.phase]}</span></header>
      {client.error && <div className="banner" role="alert">{client.error} <button onClick={() => void client.join()}>Thử kết nối và đồng bộ lại</button></div>}
      <div className="timeline" ref={viewport} onScroll={() => { const v = viewport.current!; atBottom.current = v.scrollHeight - v.scrollTop - v.clientHeight < 80; if (atBottom.current) setUnread(false); }} aria-label="Lịch sử tin nhắn" tabIndex={0}>
        {room.older && <button className="load-older" disabled={room.loadingOlder} onClick={() => { const v = viewport.current!; prepend.current = { height: v.scrollHeight, top: v.scrollTop }; void client.loadOlder(); }}>{room.loadingOlder ? 'Đang tải…' : 'Tải tin cũ'}</button>}
        {!room.initialized ? <p className="empty" role="status">Đang tải cuộc trò chuyện…</p> : !messages.length && !room.attempt ? <div className="empty"><span className="empty-hash">#</span><h2>Câu chuyện bắt đầu từ bạn</h2><p>Gửi lời chào đầu tiên trong phòng {roomId === 'chung' ? 'Chung' : 'Web'}.</p></div> : null}
        {messages.map((m, index) => { const grouped = continuesGroup(messages[index - 1], m, room.attempt?.payload.clientMessageId); return <article className={`message${grouped ? ' grouped' : ''}`} style={senderStyle(m.connectionId)} key={m.id} data-seq={m.seq} data-message-id={m.id} data-connection-id={m.connectionId} aria-label={`Tin nhắn của ${m.displayName}`}>
          <div className="avatar" aria-hidden={grouped}>{grouped ? null : [...m.displayName][0]?.toUpperCase() || '?'}</div><div className="message-main"><div className="message-meta">{!grouped && <strong>{m.displayName}</strong>}<time dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time></div>
          <RichContent content={m.content} />{m.image && /^\/media\/images\/[\w-]+\.webp$/.test(m.image.url) && <img className="attachment" src={m.image.url} width={m.image.width} height={m.image.height} alt={`Ảnh đính kèm tin nhắn của ${m.displayName}`} onLoad={() => { if (atBottom.current) bottom(); }} />}
          {room.attempt?.payload.clientMessageId === m.clientMessageId ? <small className="delivery">{pendingStatus}</small> : room.acknowledged.has(m.clientMessageId) ? <small className="delivery">Đã gửi</small> : null}</div></article>; })}
        {room.attempt && !canonicalAttempt && <article className="message pending" style={senderStyle(room.attempt.connectionId)}><div className="avatar">{[...client.name][0]}</div><div><strong>{client.name}</strong><p className="pending-text">{room.attempt.text || 'Ảnh đính kèm'}</p><small className="delivery">{pendingStatus}</small></div></article>}
      </div>
      {unread && <button className="new-messages" onClick={bottom}>Có tin mới · Về cuối cuộc trò chuyện</button>}
      <section className="composer" aria-label="Soạn tin nhắn">
        {room.attempt && <div className="attempt" role="status"><strong>{pendingStatus}</strong> {room.attempt.error}
          {room.attempt.status === 'uncertain' && <><button disabled={client.phase !== 'connected'} onClick={() => void client.send(roomId, true)}>Thử gửi lại</button><button onClick={() => { if (confirm('Tin có thể đã được lưu. Bỏ theo dõi lần gửi này? Gửi lại như tin mới có thể tạo bản trùng.')) client.discard(roomId); }}>Bỏ theo dõi</button></>}
          {room.attempt.status === 'error' && <button onClick={() => client.editFailed(roomId)}>Sửa nội dung</button>}</div>}
        {room.uploadError && <p className="error" role="alert">{room.uploadError}</p>}
        {room.image && <div className="image-preview"><img src={room.image.preview} alt="Ảnh đang soạn" /><span>1 ảnh đính kèm</span><button disabled={blocked || room.uploading} onClick={() => client.removeImage(roomId)}>Gỡ ảnh</button></div>}
        <Editor key={roomId} value={room.draft} disabled={blocked} onChange={html => client.setDraft(roomId, html)} onSend={() => { bottom(); void client.send(roomId); }} />
        <div className="composer-footer"><label className={`file-button ${blocked || room.uploading ? 'disabled' : ''}`}>＋ <span>{room.uploading ? 'Đang tải ảnh…' : 'Đính kèm ảnh'}</span><input type="file" accept="image/jpeg,image/png" aria-label="Đính kèm ảnh" disabled={blocked || room.uploading} onChange={e => { const file = e.target.files?.[0]; if (file) void client.upload(roomId, file); e.target.value = ''; }} /></label><span className="byte-count">{bytes(room.draft).toLocaleString('vi-VN')} / {BODY_LIMIT.toLocaleString('vi-VN')} bytes</span><button className="primary send" aria-label="Gửi tin" disabled={client.phase !== 'connected' || blocked || room.uploading} onClick={() => { bottom(); void client.send(roomId); }}>Gửi tin</button></div>
      </section>
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
