import { test, expect } from '@playwright/test';
test('LIVE: two browser tabs same room receive the real committed message', async ({ browser }) => {
  test.skip(process.env.BLOCK12_LIVE !== '1', 'Set BLOCK12_LIVE=1 only with backend A/B + isolated live DB/storage running.');
  const context = await browser.newContext({ baseURL: process.env.LIVE_BASE_URL || 'http://localhost:5174' });
  const a = await context.newPage(); const b = await context.newPage();
  for (const [page, name] of [[a, 'Live C A'], [b, 'Live C B']] as const) { await page.goto('/rooms/chung'); await page.getByLabel('Tên hiển thị', { exact: true }).fill(name); await page.getByRole('button', { name: 'Vào phòng chat' }).click(); await expect(page.getByRole('button', { name: 'Gửi tin', exact: true })).toBeEnabled(); }
  const text = `Block12 live ${Date.now()}`; await a.getByRole('textbox', { name: 'Nội dung tin nhắn' }).fill(text); await a.getByRole('button', { name: 'Gửi tin', exact: true }).click();
  await expect(b.locator('.rich-content').filter({ hasText: text })).toHaveCount(1); await expect(a.getByText('Đã gửi', { exact: true })).toBeVisible(); await context.close();
});
