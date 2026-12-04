import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, hasGap, makeRoom, merge, ordered } from '../src/state';
import { bytes, normalizeName, type MessageDto } from '../src/protocol';
import { senderStyle, continuesGroup } from '../src/presentation';
function m(seq: string): MessageDto { return { id: `m-${seq}`, clientMessageId: `c-${seq}`, roomId: 'chung', seq, displayName: 'An', content: { format: 'html', version: 1, body: '<p>Hi</p>' }, image: null, createdAt: '2026-12-04T00:00:00.000Z' }; }
test('out-of-order delivery cannot advance across a gap; deduplicates ack and event', () => {
  const r = makeRoom(); r.initialized = true; r.cursor = 104n;
  merge(r, [m('109'), m('110')], 'chung'); advance(r); assert.equal(r.cursor, 104n); assert.equal(hasGap(r), true);
  merge(r, ['105','106','107','108'].map(m), 'chung'); advance(r); assert.equal(r.cursor, 110n);
  merge(r, [m('109')], 'chung'); assert.equal(r.messages.size, 6); assert.equal(hasGap(r), false);
});
test('BigInt ordering does not lose precision above MAX_SAFE_INTEGER', () => {
  const r = makeRoom(); merge(r, [m('9007199254740993'), m('9007199254740992')], 'chung');
  assert.deepEqual(ordered(r).map(m => m.seq), ['9007199254740992','9007199254740993']);
});
test('old history never promotes cursor and uninitialized live event is buffered', () => {
  const r = makeRoom(); merge(r, [m('101')], 'chung'); advance(r); assert.equal(r.cursor, 0n);
  r.initialized = true; r.cursor = 100n; advance(r); merge(r, [m('20')], 'chung'); advance(r); assert.equal(r.cursor, 101n);
});
test('rejects cross-room data, conflicting canonical records and duplicate sequence', () => {
  const r = makeRoom(); merge(r, [m('1')], 'chung');
  assert.throws(() => merge(r, [{ ...m('2'), roomId: 'web' }], 'chung'));
  assert.throws(() => merge(r, [{ ...m('1'), displayName: 'Changed' }], 'chung'));
  assert.throws(() => merge(r, [{ ...m('1'), id: 'other' }], 'chung'));
});
test('name NFC/codepoint validation and UTF-8 bytes', () => {
  assert.equal(normalizeName(' An '), 'An'); assert.throws(() => normalizeName('\u200b'));
  assert.throws(() => normalizeName('a'.repeat(51))); assert.throws(() => normalizeName('An\u0000'));
  assert.equal(bytes('ệ'), 3); assert.equal(bytes('a'.repeat(10240)), 10240);
});
test('connection palette and grouping are stable, unknown authors never group', () => {
  assert.deepEqual(senderStyle('same-connection'), senderStyle('same-connection'));
  const first = { ...m('1'), connectionId: 'same-connection' };
  const next = { ...m('2'), connectionId: 'same-connection' };
  assert.equal(continuesGroup(first,next), true);
  assert.equal(continuesGroup(first,{...next,connectionId:'another'}), false);
  assert.equal(continuesGroup(m('1'),m('2')), false);
  assert.equal(continuesGroup(first,{...next,createdAt:'2026-12-04T00:06:00.000Z'}),false);
  assert.equal(continuesGroup(first,next,next.clientMessageId),false);
});
test('history missing transient connection metadata keeps known color without canonical conflict', () => {
  const r=makeRoom(); merge(r,[{...m('1'),connectionId:'connection'}],'chung');
  merge(r,[m('1')],'chung'); assert.equal(r.messages.get('m-1')?.connectionId,'connection');
  assert.throws(()=>merge(r,[{...m('1'),connectionId:'different'}],'chung'));
});
