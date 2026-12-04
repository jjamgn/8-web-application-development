import { createElement, type ReactNode } from 'react';
import type { Content } from './protocol';

// Server remains the security boundary. This renderer also avoids inserting raw HTML.
export function RichContent({ content }: { content: Content }) {
  if (content.format !== 'html' || content.version !== 1) return <p>Nội dung thuộc phiên bản chưa hỗ trợ.</p>;
  const doc = new DOMParser().parseFromString(content.body, 'text/html');
  function render(node: Node, key: number): ReactNode {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (!(node instanceof Element)) return null;
    const tag = node.tagName.toLowerCase();
    if (['script', 'style', 'iframe', 'object'].includes(tag)) return null;
    const children = [...node.childNodes].map(render);
    if (!['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a'].includes(tag)) return children;
    const props: Record<string, unknown> = { key };
    if (tag === 'a') {
      const href = node.getAttribute('href') || '';
      if (/^(https?:\/\/|mailto:)/i.test(href)) props.href = href;
    }
    return createElement(tag, props, ...(tag === 'br' ? [] : children));
  }
  return <div className="rich-content">{[...doc.body.childNodes].map(render)}</div>;
}
