import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { MockChat } from './mock';

const sizes = [
  { width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 },
  { width: 667, height: 375 }, { width: 844, height: 390 },
  { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1440, height: 900 },
];
for (const size of sizes) test(`responsive ${size.width}x${size.height}: welcome, chat, long content and composer`, async ({ page }) => {
  await page.setViewportSize(size);
  const mock = new MockChat();
  const message = mock.add('chung', 'Nội dung rất dài: ' + 'https://example.com/'.repeat(25), false);
  message.displayName = 'Tên'.repeat(16);
  message.image = { id:'11111111-1111-4111-8111-111111111111', url:'/media/images/11111111-1111-4111-8111-111111111111.webp', mimeType:'image/webp', width:1200,height:1800,bytes:40 };
  await mock.install(page);
  await page.route('**/media/images/*', route => route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800"><rect width="1200" height="1800" fill="#cab4f3"/></svg>'}));
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  if (size.width === 320) {
    await mkdir('../docs/evidence/responsive',{recursive:true});
    await page.screenshot({path:'../docs/evidence/responsive/welcome-320.png',fullPage:true});
  }
  await page.getByLabel('Tên hiển thị',{exact:true}).fill('Bạn kiểm tra');
  await page.getByRole('button',{name:'Vào phòng chat'}).click();
  const send = page.getByRole('button',{name:'Gửi tin',exact:true}); await expect(send).toBeEnabled();
  await expect(page.locator('.attachment')).toBeVisible();
  const metrics = await page.evaluate(() => {
    const rect = (s:string) => { const r=document.querySelector(s)!.getBoundingClientRect(); return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height}; };
    return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,
      send:rect('.send'),nav:rect('.sidebar nav'),timeline:rect('.timeline'),composer:rect('.composer')};
  });
  await mkdir('../docs/evidence/responsive',{recursive:true});
  await page.screenshot({path:`../docs/evidence/responsive/chat-${size.width}x${size.height}.png`});
  expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(size.width+1);
  expect(metrics.scrollHeight, JSON.stringify(metrics)).toBeLessThanOrEqual(size.height+1);
  expect(metrics.send.bottom, JSON.stringify(metrics)).toBeLessThanOrEqual(size.height);
  expect(metrics.send.right).toBeLessThanOrEqual(size.width);
  expect(metrics.timeline.height, JSON.stringify(metrics)).toBeGreaterThan(60);
  await page.getByRole('button',{name:'# Web'}).click(); await expect(send).toBeEnabled();
  await page.getByRole('textbox',{name:'Nội dung tin nhắn'}).fill('Gửi được trên màn hình nhỏ'); await send.click();
  await expect(page.getByText('Đã gửi',{exact:true})).toBeVisible();
});
test('responsive: short viewport, image preview, send error and rotation preserve draft', async ({ page }) => {
  await page.setViewportSize({width:360,height:480}); const mock=new MockChat(); await mock.install(page); await page.goto('/');
  await page.getByLabel('Tên hiển thị',{exact:true}).fill('An'); await page.getByRole('button',{name:'Vào phòng chat'}).click();
  const send=page.getByRole('button',{name:'Gửi tin',exact:true}); await expect(send).toBeEnabled();
  const editor=page.getByRole('textbox',{name:'Nội dung tin nhắn'}); await editor.fill('Draft còn khi xoay màn hình');
  await page.getByLabel('Đính kèm ảnh',{exact:true}).setInputFiles({name:'tiny.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64')});
  await expect(page.getByAltText('Ảnh đang soạn')).toBeVisible(); mock.failSend=true; await send.click();
  await page.getByRole('button',{name:'Sửa nội dung'}).click(); await expect(editor).toContainText('Draft còn khi xoay màn hình');
  await page.setViewportSize({width:844,height:390}); await expect(editor).toContainText('Draft còn khi xoay màn hình');
  await page.setViewportSize({width:360,height:480});
  const metrics=await page.evaluate(()=>({height:innerHeight,scroll:document.documentElement.scrollHeight,timeline:document.querySelector('.timeline')!.getBoundingClientRect().height}));
  expect(metrics.scroll).toBeLessThanOrEqual(metrics.height+1); expect(metrics.timeline).toBeGreaterThanOrEqual(64);
  await page.getByRole('button',{name:'Gỡ ảnh'}).click(); await expect(send).toBeEnabled();
});
