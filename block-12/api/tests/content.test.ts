import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { isSeq, LIMITS, normalizeDisplayName, readHistoryQuery } from '../../contracts/index.js';
import { prepareMessage } from '../src/content/prepare-message.js';
import { messagePayload } from './fixture.js';

const membership = { roomId: 'chung', displayName: 'An' };
const prepare = (body: string, imageId: string | null = null) => prepareMessage(messagePayload({
  imageId, content: { format: 'html', version: 1, body },
}), membership);

test('rich HTML is canonical and the fingerprint uses the original body', () => {
  const original = ' <p class="draft"><b>Đậm</b> <i>Nghiêng</i><br /></p><ol><li>1</li></ol><ul><li>2</li></ul><p><a href="https://example.test/path" target="_blank" rel="test">Web</a></p>';
  const prepared = prepare(original);
  assert.deepEqual(prepared.content, {
    format: 'html', version: 1,
    body: ' <p><strong>Đậm</strong> <em>Nghiêng</em><br /></p><ol><li>1</li></ol><ul><li>2</li></ul><p><a href="https://example.test/path">Web</a></p>',
  });
  assert.equal(prepared.requestHash, createHash('sha256').update(JSON.stringify(['chung', 'An', 'html', 1, original, null])).digest('hex'));
  assert.notEqual(prepare('<p>Hi</p>').requestHash, prepare('<p class="removed">Hi</p>').requestHash);
});

test('sanitizer removes disallowed elements, attributes and URL schemes', () => {
  const body = '<script type="text/plain">removed</script><style>.removed{color:red}</style><iframe>removed</iframe>'
    + '<h1 id="title" style="color:red">Giữ chữ</h1><img alt="removed">'
    + '<a href="/relative">relative</a><a href="//example.test">protocol-relative</a>'
    + '<a href="data:text/plain,inert">data</a><a href="javascript:">scheme</a>'
    + '<a href="mailto:demo@example.test" onclick="">mail</a>';
  assert.equal(prepare(body).content.body,
    'Giữ chữ<a>relative</a><a>protocol-relative</a><a>data</a><a>scheme</a><a href="mailto:demo@example.test">mail</a>');
});

test('text or image is required after decoding entities and removing invisible characters', () => {
  const invisible = '<p>&nbsp;&#x200b;&#xfeff;　<br /></p>';
  for (const body of ['', ' \n ', invisible, '<script type="text/plain">omitted</script>']) {
    assert.throws(() => prepare(body), { code: 'EMPTY_MESSAGE' });
  }
  assert.equal(prepare(invisible, '12345678-1234-4123-8123-123456789abc').content.body, '');
  assert.equal(prepare('<p>&amp;</p>').content.body, '<p>&amp;</p>');
});

test('XSS payloads cannot preserve executable tags, event handlers or obfuscated script URLs', () => {
  const cases = [
    ['script', '<script>globalThis.__xss=1</script>', ''],
    ['image event', '<img src=x onerror="globalThis.__xss=1">', ''],
    ['SVG event', '<svg onload="globalThis.__xss=1"><script>globalThis.__xss=1</script></svg>', ''],
    ['iframe srcdoc', '<iframe srcdoc="<script>globalThis.__xss=1</script>"></iframe>', ''],
    ['HTML event', '<p onclick="globalThis.__xss=1" style="background:url(javascript:alert(1))">text</p>', '<p>text</p>'],
    ['mixed-case scheme', '<a href="JaVaScRiPt:alert(1)">link</a>', '<a>link</a>'],
    ['entity scheme', '<a href="java&#x73;cript:alert(1)">link</a>', '<a>link</a>'],
    ['control character scheme', '<a href="java&#x09;script:alert(1)">link</a>', '<a>link</a>'],
    ['data HTML', '<a href="data:text/html,<script>alert(1)</script>">link</a>', '<a>link</a>'],
    ['form action', '<form><button formaction="javascript:alert(1)">text</button></form>', 'text'],
  ];
  for (const [label, payload, expected] of cases) {
    assert.equal(prepare('<p>Safe</p>' + payload).content.body, '<p>Safe</p>' + expected, label);
  }
  assert.throws(() => prepare('<script>globalThis.__xss=1</script>'), { code: 'EMPTY_MESSAGE' });
});

test('HTML limits count UTF-8 before and after sanitizing', () => {
  const body = 'ế'.repeat(Math.floor(LIMITS.contentBytes / 3)) + 'x';
  assert.equal(Buffer.byteLength(body), LIMITS.contentBytes);
  assert.equal(prepare(body).content.body, body);
  assert.throws(() => prepare(body + 'x'), { code: 'CONTENT_TOO_LARGE' });
  assert.throws(() => prepare('&'.repeat(LIMITS.contentBytes)), { code: 'CONTENT_TOO_LARGE' });
});

test('moderation blocks profanity, threats and common obfuscations after HTML decoding', () => {
  for (const body of [
    'ĐỊT MẸ', 'dit me', 'd.i.t m.e', 'd i t m e', 'đ\u200bịt mẹ', 'địt mẹ',
    '<strong>địt</strong> mẹ', 'đ&#7883;t m&#7865;', 'v.c.l', 'f.u.c.k', 'fucking',
    'tao sẽ giết mày', 'TAO SE GIET MAY', 'g.i.ế.t m.à.y', 'đâm chết', 'I WILL KILL YOU',
    'd1t m3', '<p>địt</p><p>mẹ</p>',
    'con mèo này đã giết hết mấy con cá', 'giết', 'GIẾT', 'giet', 'g.i.ế.t',
    'g i e t', 'gi\u200bết', 'giết process bị treo', '<p>gi<strong>ế</strong>t</p>',
    'máu', 'MÁU', 'mau', 'm.á.u', 'm a u', 'm\u200báu', 'máu',
    '<p>m<strong>á</strong>u</p>', 'hiến máu',
  ]) {
    assert.throws(() => prepare(body), { code: 'CONTENT_BLOCKED' }, body);
    // An attachment must not bypass text moderation.
    assert.throws(() => prepare(body, '12345678-1234-4123-8123-123456789abc'), { code: 'CONTENT_BLOCKED' }, body);
  }
});

test('moderation keeps ordinary language, technical discussion and safe rich content', () => {
  for (const body of [
    'Chào cả nhóm!', 'Du lịch cùng mẹ, ăn bưởi ở vườn lớn.', 'du lich, cac ban oi',
    'Phòng chống bạo lực học đường', 'Dừng process bị treo bằng Task Manager', 'gietabc abcgiết',
    'className document function callback', 'Scunthorpe', 'hello world',
    '<p><strong>Ý tưởng hay</strong> <a href="https://example.test/fuck">tài liệu</a></p>',
  ]) assert.equal(prepare(body).content.body, body);
});

test('BUG-002: canonical HTML removes NUL while the fingerprint retains the original input', () => {
  const original = '<p>A\0B</p>';
  const prepared = prepare(original);
  assert.equal(prepared.content.body, '<p>AB</p>');
  assert.equal(prepared.requestHash, createHash('sha256').update(JSON.stringify(['chung', 'An', 'html', 1, original, null])).digest('hex'));
  assert.throws(() => prepare('<p>\ud800</p>'), { code: 'INVALID_REQUEST' });
});

test('shared schemas normalize NFC names and compare the full PostgreSQL cursor range', () => {
  assert.equal(normalizeDisplayName('  Nguyễn  '), 'Nguyễn');
  assert.equal([...normalizeDisplayName('🙂'.repeat(50))].length, 50);
  for (const invalid of ['🙂'.repeat(51), '\u200b \u00a0', ' A\n', '\u0000A']) {
    assert.throws(() => normalizeDisplayName(invalid), { code: 'INVALID_REQUEST' });
  }
  for (const invalid of ['', '01', '+1', '-1', '1\n', '9223372036854775808', ['1', '2']]) assert.equal(isSeq(invalid), false);
  assert.equal(isSeq('0'), true);
  assert.equal(isSeq('9223372036854775807'), true);
  assert.deepEqual(readHistoryQuery({ afterSeq: '9007199254740992', throughSeq: '9007199254740993' }),
    { mode: 'after', afterSeq: '9007199254740992', throughSeq: '9007199254740993' });
  assert.throws(() => readHistoryQuery({ afterSeq: '9007199254740993', throughSeq: '9007199254740992' }), { code: 'INVALID_CURSOR' });
});
