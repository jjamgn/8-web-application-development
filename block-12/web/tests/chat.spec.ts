import { test, expect, type Page } from '@playwright/test';
import { MockChat } from './mock';
import { mkdir } from 'node:fs/promises';
async function enter(page: Page, mock: MockChat) { await mock.install(page); await page.goto('/'); await page.getByLabel('Tên hiển thị', { exact: true }).fill('An'); await page.getByRole('button', { name: 'Vào phòng chat' }).click(); await expect(page.getByRole('status', { name: '' }).filter({ hasText: 'Đã kết nối' })).toBeVisible(); }
test('name validation, deep link and responsive layout', async ({ page }) => {
  const mock = new MockChat(); await mock.install(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/rooms/web');
  await page.getByRole('button', { name: 'Vào phòng chat' }).click(); await expect(page.getByRole('alert')).toContainText('1–50');
  await page.getByLabel('Tên hiển thị', { exact: true }).fill('An'); await page.getByRole('button', { name: 'Vào phòng chat' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('# Web'); await expect(page.getByRole('button', { name: 'Gửi tin', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('send ack/event deduplicate, rich editor and keyboard shortcut', async ({ page }) => {
  const mock = new MockChat(); await enter(page, mock);
  const editor = page.getByRole('textbox', { name: 'Nội dung tin nhắn' }); await editor.fill('Xin chào'); await editor.press('Control+Enter');
  await expect(page.locator('article.message')).toHaveCount(1); await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();
  await expect(editor).toBeEmpty(); expect(mock.frames.filter(f => f.type === 'message:send')).toHaveLength(1);
});
test('room-specific drafts survive switching; no duplicated listener', async ({ page }) => {
  const mock = new MockChat(); await enter(page, mock);
  await page.getByRole('textbox', { name: 'Nội dung tin nhắn' }).fill('Draft Chung');
  for (let i=0;i<3;i++) { await page.getByRole('button', { name: '# Web' }).click(); await expect(page.getByRole('button', { name: 'Gửi tin', exact: true })).toBeEnabled(); await page.getByRole('button', { name: '# Chung' }).click(); await expect(page.getByRole('button', { name: 'Gửi tin', exact: true })).toBeEnabled(); }
  await expect(page.getByRole('textbox', { name: 'Nội dung tin nhắn' })).toContainText('Draft Chung'); mock.add('chung', 'Một lần'); await expect(page.locator('article.message')).toHaveCount(1);
});
test('upload failure preserves draft and failed send can be edited', async ({ page }) => {
  const mock = new MockChat(); mock.failUpload = true; await enter(page, mock);
  const editor = page.getByRole('textbox', { name: 'Nội dung tin nhắn' }); await editor.fill('Giữ lại nội dung');
  await page.getByLabel('Đính kèm ảnh', { exact: true }).setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: Buffer.from('fixture') });
  await expect(page.getByRole('alert')).toContainText('Kho ảnh'); await expect(editor).toContainText('Giữ lại nội dung');
  mock.failSend = true; await page.getByRole('button', { name: 'Gửi tin', exact: true }).click(); await page.getByRole('button', { name: 'Sửa nội dung' }).click(); await expect(editor).toBeEditable(); await expect(editor).toContainText('Giữ lại nội dung');
});
test('lost ack retry freezes payload and UUID, one canonical row', async ({ page }) => {
  const mock = new MockChat(); mock.dropAck = true; await enter(page, mock);
  await page.getByRole('textbox', { name: 'Nội dung tin nhắn' }).fill('Chưa xác nhận'); await page.getByRole('button', { name: 'Gửi tin', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Thử gửi lại' })).toBeVisible({ timeout: 12_000 }); mock.dropAck = false;
  await page.getByRole('button', { name: 'Thử gửi lại' }).click(); await expect(page.getByText('Đã gửi', { exact: true })).toBeVisible();
  const sends = mock.frames.filter(f => f.type === 'message:send'); expect(sends[0].payload).toEqual(sends[1].payload); expect(sends[0].requestId).not.toEqual(sends[1].requestId); await expect(page.locator('article.message')).toHaveCount(1);
});
test('reconnect catches up 120 missed messages across fixed-watermark pages', async ({ page }) => {
  const mock = new MockChat(); mock.add('chung', 'Trước ngắt', false); await enter(page, mock); mock.disconnect();
  for(let i=0;i<120;i++) mock.add('chung', `Tin bỏ lỡ ${i}`, false);
  await expect(page.locator('article.message')).toHaveCount(121, { timeout: 15_000 });
  expect(mock.queries).toContain('?afterSeq=1'); expect(mock.queries).toContain('?afterSeq=51&throughSeq=121'); expect(mock.queries).toContain('?afterSeq=101&throughSeq=121');
});
test('older pagination keeps scroll and rendering drops executable markup', async ({ page }) => {
  const mock = new MockChat(); for(let i=0;i<70;i++) mock.add('chung', `Lịch sử ${i}`, false);
  mock.data.chung[69].content.body = '<p><strong>An toàn</strong><img src=x onerror="window.__xss=1"><a href="javascript:alert(1)">link</a></p><script>window.__xss=1</script>';
  await enter(page, mock); await expect(page.locator('article.message')).toHaveCount(50); await page.getByRole('button', { name: 'Tải tin cũ' }).click(); await expect(page.locator('article.message')).toHaveCount(70);
  await expect(page.locator('.rich-content script,.rich-content img,.rich-content a[href^="javascript:"]')).toHaveCount(0); expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});
test('Back does not create another history entry', async ({ page }) => {
  const mock = new MockChat(); await enter(page, mock);
  await page.getByRole('button', { name: '# Web' }).click(); await expect(page.getByRole('button', { name: 'Gửi tin', exact: true })).toBeEnabled();
  await page.goBack(); await expect(page.getByRole('heading', { level: 1 })).toHaveText('# Chung');
  const length = await page.evaluate(() => history.length);
  await page.getByRole('button', { name: '# Web' }).click();
  expect(await page.evaluate(() => history.length)).toBe(length);
});
test('Quill exports bold, italic, both list types and link as semantic HTML', async ({ page }) => {
  const mock = new MockChat(); await enter(page, mock);
  const editor = page.getByRole('textbox', { name: 'Nội dung tin nhắn' });
  await editor.fill('Đậm'); await editor.press('Control+a'); await page.getByRole('button', { name: 'In đậm', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi tin', exact: true }).click(); await expect(page.locator('.rich-content strong')).toHaveText('Đậm');
  await editor.fill('Nghiêng'); await editor.press('Control+a'); await page.getByRole('button', { name: 'In nghiêng', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi tin', exact: true }).click(); await expect(page.locator('.rich-content em')).toHaveText('Nghiêng');
  for (const label of ['Danh sách có thứ tự','Danh sách không thứ tự']) {
    await editor.fill(label); await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('button', { name: 'Gửi tin', exact: true }).click();
  }
  await expect(page.locator('.rich-content ol li')).toHaveText('Danh sách có thứ tự'); await expect(page.locator('.rich-content ul li')).toHaveText('Danh sách không thứ tự');
  await editor.fill('Tài liệu'); await editor.press('Control+a'); await page.getByRole('button', { name: 'Liên kết', exact: true }).click();
  await page.locator('.ql-tooltip input').fill('https://quilljs.com'); await page.locator('.ql-tooltip input').press('Enter');
  await page.getByRole('button', { name: 'Gửi tin', exact: true }).click(); await expect(page.locator('.rich-content a')).toHaveAttribute('href','https://quilljs.com');
});
test('snapshot desktop and mobile with canonical fixture messages', async ({ page }) => {
  const mock = new MockChat(); mock.add('chung','Chào cả nhóm! Chúng ta cùng chốt ý tưởng cho buổi thảo luận nhé.',false);
  mock.add('chung','Mình đã đọc tài liệu, phần WebSocket rất thú vị.',false); await enter(page,mock);
  await page.getByRole('textbox', { name: 'Nội dung tin nhắn' }).fill('Mình có một ý tưởng muốn chia sẻ…');
  await mkdir('../docs/evidence/role-c', { recursive:true });
  await page.screenshot({ path:'../docs/evidence/role-c/desktop.png',fullPage:true });
  await page.setViewportSize({width:390,height:844}); await page.screenshot({path:'../docs/evidence/role-c/mobile.png',fullPage:true});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('three tabs route incoming events by joined room', async ({ context }) => {
  const mock = new MockChat(); const a = await context.newPage(); const b = await context.newPage(); const c = await context.newPage();
  await enter(a,mock); await enter(b,mock); await enter(c,mock);
  await c.getByRole('button', {name:'# Web'}).click(); await expect(c.getByRole('button',{name:'Gửi tin',exact:true})).toBeEnabled();
  await a.getByRole('textbox',{name:'Nội dung tin nhắn'}).fill('Chỉ phòng Chung'); await a.getByRole('button',{name:'Gửi tin',exact:true}).click();
  await expect(b.locator('article.message')).toHaveCount(1); await expect(c.locator('article.message')).toHaveCount(0);
  // Mock routing, not proof of room isolation in B's real server.
});
test('gap repair fetches missing messages rather than advancing to max event', async ({ page }) => {
  const mock = new MockChat(); await enter(page,mock);
  for(let i=0;i<3;i++) mock.add('chung',`Gap ${i}`,false);
  mock.broadcast(mock.data.chung[2]); await expect(page.locator('article.message')).toHaveCount(3);
  expect(mock.queries).toContain('?afterSeq=0');
  expect(await page.locator('article.message').evaluateAll(nodes => nodes.map(n=>n.getAttribute('data-seq')))).toEqual(['1','2','3']);
});
test('reconciliation recovers final committed message without a WS event', async ({ page }) => {
  const mock = new MockChat(); await page.clock.install(); await enter(page,mock); mock.add('chung','Không có broadcast',false);
  await page.clock.runFor(15_100); await expect(page.locator('article.message')).toHaveCount(1);
});
