import { useEffect, useRef } from 'react';
import Quill from 'quill';
import 'quill/dist/quill.snow.css';

export function Editor({ value, disabled, onChange, onSend }: {
  value: string; disabled: boolean; onChange: (html: string) => void; onSend: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const quill = useRef<Quill | null>(null);
  const callbacks = useRef({ onChange, onSend }); callbacks.current = { onChange, onSend };
  useEffect(() => {
    const container = document.createElement('div'); host.current!.append(container);
    const q = new Quill(container, { theme: 'snow', placeholder: 'Viết điều bạn muốn chia sẻ…',
      formats: ['bold', 'italic', 'list', 'link'],
      modules: { toolbar: [['bold', 'italic'], [{ list: 'ordered' }, { list: 'bullet' }], ['link']] } });
    quill.current = q;
    q.root.setAttribute('role', 'textbox'); q.root.setAttribute('aria-label', 'Nội dung tin nhắn'); q.root.setAttribute('aria-multiline', 'true');
    const labels: Record<string, string> = { bold: 'In đậm', italic: 'In nghiêng', link: 'Liên kết' };
    host.current!.querySelectorAll<HTMLButtonElement>('.ql-toolbar button').forEach(button => {
      const kind = [...button.classList].find(c => c.startsWith('ql-'))?.slice(3) || '';
      button.type = 'button'; button.setAttribute('aria-label', kind === 'list' ? (button.value === 'ordered' ? 'Danh sách có thứ tự' : 'Danh sách không thứ tự') : labels[kind] || kind);
    });
    const changed = () => callbacks.current.onChange(q.getSemanticHTML());
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) { event.preventDefault(); callbacks.current.onSend(); }
    };
    q.on('text-change', changed); q.root.addEventListener('keydown', keydown);
    return () => { q.off('text-change', changed); q.root.removeEventListener('keydown', keydown); host.current?.replaceChildren(); quill.current = null; };
  }, []);
  useEffect(() => {
    const q = quill.current; if (!q) return;
    if (q.getSemanticHTML() !== value) q.setContents(q.clipboard.convert({ html: value }), 'silent');
  }, [value]);
  useEffect(() => {
    quill.current?.enable(!disabled);
    host.current?.querySelectorAll<HTMLButtonElement>('.ql-toolbar button').forEach(b => { b.disabled = disabled; });
  }, [disabled]);
  return <div className="editor" ref={host} />;
}
