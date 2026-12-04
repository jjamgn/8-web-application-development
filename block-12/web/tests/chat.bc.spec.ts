import { test, expect, type Page } from '@playwright/test';

async function enter(page: Page, name: string, url = '/rooms/chung') {
  await page.goto(url); await page.getByLabel('Tên hiển thị', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Vào phòng chat' }).click();
  await expect(page.getByRole('button', { name: 'Gửi tin', exact: true })).toBeEnabled();
}
test('B–C: real Vite proxy HTTP/WS, three tabs and history after reload', async ({ context }) => {
  const a = await context.newPage(); const b = await context.newPage(); const c = await context.newPage();
  await enter(a,'BC An'); await enter(b,'BC Bình'); await enter(c,'BC Chi','/rooms/web');
  const foreign: string[] = []; c.on('websocket', ws => ws.on('framereceived', event => foreign.push(String(event.payload))));
  // Capture the already-open connection too by reconnecting the page before assertions.
  await c.reload(); await c.getByLabel('Tên hiển thị', { exact: true }).fill('BC Chi'); await c.getByRole('button', {name:'Vào phòng chat'}).click();
  await expect(c.getByRole('button',{name:'Gửi tin',exact:true})).toBeEnabled();
  const text = `B–C wire ${Date.now()}`;
  await a.getByRole('textbox',{name:'Nội dung tin nhắn'}).fill(text); await a.getByRole('button',{name:'Gửi tin',exact:true}).click();
  await expect(a.getByText('Đã gửi',{exact:true})).toBeVisible(); await expect(b.locator('.rich-content').filter({hasText:text})).toHaveCount(1);
  await expect(c.locator('.rich-content').filter({hasText:text})).toHaveCount(0);
  await b.reload(); await enter(b,'BC Bình'); await expect(b.locator('.rich-content').filter({hasText:text})).toHaveCount(1);
  expect(foreign.some(payload => payload.includes(text))).toBe(false);
});
test('B–C: raw WS is sanitized by real B before reaching C', async ({ page }) => {
  await enter(page,'BC reader');
  const text = `Sanitized ${Date.now()}`;
  await page.evaluate(async text => {
    await new Promise<void>((resolve,reject) => {
      const ws = new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/ws`);
      const join = crypto.randomUUID(); const send = crypto.randomUUID(); const timer = setTimeout(()=>{ws.close();reject(new Error('Raw WS timeout'));},5000);
      ws.onmessage = event => {
        const f=JSON.parse(event.data);
        if(f.type==='connection:ready') ws.send(JSON.stringify({v:1,type:'room:join',requestId:join,payload:{roomId:'chung',displayName:'BC raw'}}));
        if(f.type==='ack'&&f.requestId===join) ws.send(JSON.stringify({v:1,type:'message:send',requestId:send,payload:{roomId:'chung',displayName:'BC raw',clientMessageId:crypto.randomUUID(),imageId:null,content:{format:'html',version:1,body:`<p><strong>${text}</strong><a href="javascript:alert(1)">unsafe</a><img src=x onerror="window.__xss=1"></p><script>window.__xss=1</script>`}}}));
        if(f.type==='ack'&&f.requestId===send){clearTimeout(timer);ws.close();resolve();}
        if(f.type==='error'){clearTimeout(timer);ws.close();reject(new Error(f.error.message));}
      };
    });
  },text);
  const rendered=page.locator('.rich-content').filter({hasText:text}); await expect(rendered.locator('strong')).toHaveText(text);
  const response=await page.request.get('/api/rooms/chung/messages'); const json=await response.json();
  const body=json.data.items.find((m:any)=>m.content.body.includes(text)).content.body;
  expect(body).not.toMatch(/script|onerror|javascript:|<img/); expect(await page.evaluate(()=>(window as any).__xss)).toBeUndefined();
});
test('B–C: upload multipart, image-only send and media through real B routes', async ({ page }) => {
  await enter(page,'BC ảnh');
  const upload=page.waitForResponse(r=>r.url().endsWith('/api/images')&&r.request().method()==='POST');
  await page.getByLabel('Đính kèm ảnh',{exact:true}).setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=','base64')});
  const response=await upload; expect(response.status()).toBe(201); const {data}=await response.json();
  expect((await page.request.get(data.image.url)).status()).toBe(404);
  await expect(page.getByAltText('Ảnh đang soạn')).toBeVisible(); await page.getByRole('button',{name:'Gửi tin',exact:true}).click();
  await expect(page.getByText('Đã gửi',{exact:true})).toBeVisible();
  const image=page.locator(`.attachment[src="${data.image.url}"]`); await expect(image).toBeVisible();
  expect(await image.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBe(2);
  expect((await page.request.get(data.image.url)).headers()['content-type']).toContain('image/webp');
});
test('B–C: Express serves production build/deep link and preserves API 404',async({page})=>{
  await enter(page,'BC production','http://127.0.0.1:13003/rooms/web');
  await page.getByRole('textbox',{name:'Nội dung tin nhắn'}).fill('Production bundle qua Express'); await page.getByRole('button',{name:'Gửi tin',exact:true}).click();
  await expect(page.getByText('Đã gửi',{exact:true})).toBeVisible();
  const response=await page.request.get('http://127.0.0.1:13003/api/missing'); expect(response.status()).toBe(404); expect(response.headers()['content-type']).toContain('application/json');
});
test('connection colors persist across sends/history; consecutive messages group; different same-name connections do not', async ({ context }) => {
  const a=await context.newPage(); const b=await context.newPage();
  await enter(a,'Cùng tên'); await enter(b,'Cùng tên');
  const prefix=`Color ${Date.now()}`;
  for(const label of ['one','two']) {
    await a.getByRole('textbox',{name:'Nội dung tin nhắn'}).fill(`${prefix} ${label}`);
    await a.getByRole('button',{name:'Gửi tin',exact:true}).click();
    await expect(a.getByRole('textbox',{name:'Nội dung tin nhắn'})).toBeEmpty();
  }
  const one=b.locator('article.message').filter({hasText:`${prefix} one`});
  const two=b.locator('article.message').filter({hasText:`${prefix} two`});
  await expect(two).toHaveClass(/grouped/);
  const id=await one.getAttribute('data-connection-id'); expect(id).toBeTruthy();
  expect(await two.getAttribute('data-connection-id')).toBe(id);
  const color=await one.locator('.avatar').evaluate(n=>getComputedStyle(n).backgroundColor);
  expect(await two.locator('.avatar').evaluate(n=>getComputedStyle(n).backgroundColor)).toBe(color);
  await expect(two.locator('.message-meta strong')).toHaveCount(0);
  await b.getByRole('textbox',{name:'Nội dung tin nhắn'}).fill(`${prefix} other`);
  await b.getByRole('button',{name:'Gửi tin',exact:true}).click();
  const other=b.locator('article.message').filter({hasText:`${prefix} other`});
  await expect(other).not.toHaveClass(/grouped/); expect(await other.getAttribute('data-connection-id')).not.toBe(id);
  await b.screenshot({ path: './test-results/bc/connection-colors.png', fullPage: true });
  await b.reload(); await enter(b,'Cùng tên');
  expect(await b.locator('article.message').filter({hasText:`${prefix} one`}).getAttribute('data-connection-id')).toBe(id);
  await expect(b.locator('.composer-hint')).toHaveCount(0);
  expect(await b.getByRole('button',{name:'Gửi tin',exact:true}).evaluate(n=>getComputedStyle(n,'::after').content)).toMatch(/^(none|normal|"")$/);
});
