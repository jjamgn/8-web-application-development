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

test('HTML limits count UTF-8 before and after sanitizing', () => {
  const body = 'ế'.repeat(Math.floor(LIMITS.contentBytes / 3)) + 'x';
  assert.equal(Buffer.byteLength(body), LIMITS.contentBytes);
  assert.equal(prepare(body).content.body, body);
  assert.throws(() => prepare(body + 'x'), { code: 'CONTENT_TOO_LARGE' });
  assert.throws(() => prepare('&'.repeat(LIMITS.contentBytes)), { code: 'CONTENT_TOO_LARGE' });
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
