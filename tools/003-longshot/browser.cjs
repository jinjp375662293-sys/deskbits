'use strict';
// Run with Node.js, playwright-core and a local installation of Chrome.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const url = pathToFileURL(path.join(__dirname, 'index.html')).href;

// Decode the actual downloaded PNG, then compare every pixel with the expected
// strips from the original untrimmed preview. All coordinates are source pixels.
async function checkPNG(page, original, strips, width=720) {
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.click('#download')
  ]);
  assert.match(download.suggestedFilename(), /\.png$/i);
  const parts = [];
  for await (const part of await download.createReadStream()) parts.push(part);
  const bytes = Buffer.concat(parts);
  const height = strips.reduce((sum, [,h]) => sum+h, 0);
  assert.equal(bytes.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16), width);
  assert.equal(bytes.readUInt32BE(20), height);
  const mismatch = await page.evaluate(async ({before, after, strips, width}) => {
    async function pixels(base64) {
      const data = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([data], {type:'image/png'}));
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      image.close();
      return new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
    }
    const source = await pixels(before);
    const result = await pixels(after);
    let dst = 0;
    for (const [y, count] of strips) {
      for (let i = y*width; i < (y+count)*width; i++, dst++) {
        if (source[i] !== result[dst]) return [dst%width, Math.floor(dst/width)];
      }
    }
    return null;
  }, {before:original, after:bytes.toString('base64'), strips, width});
  assert.equal(mismatch, null, 'First unexpected PNG pixel at ' + mismatch);
}

async function check(page, width) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('External request'); });
  page.on('dialog', d => d.accept());
  page.setDefaultTimeout(5000);
  const tiles = page.locator('#list .tile');
  const download = page.locator('#download');
  async function layout(stage) {
    const [used, available] = await page.evaluate(() =>
      [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(used <= available, width + 'px overflow at ' + stage + ': ' + used);
  }
  async function ready(w, h) {
    try {
      await page.waitForFunction(([w,h]) => {
        const c = document.querySelector('#out');
        return c.width === w && c.height === h && !document.querySelector('#download').disabled;
      }, [w,h]);
    } catch (err) {
      const actual = await page.locator('#out').evaluate(c=>[c.width,c.height]);
      throw new Error('Expected '+w+'x'+h+' ready, got '+actual.join('x')+
        ' (disabled='+await download.isDisabled()+', errors='+errors.join(', ')+')', {cause:err});
    }
  }
  async function blocked() {
    await page.waitForFunction(() => document.querySelector('#download').disabled);
  }
  async function set(selector, value) {
    const el = page.locator(selector);
    await el.fill(String(value));
    await el.blur();
  }
  const cuts = () => tiles.locator('input.crop').evaluateAll(els=>els.map(e=>Number(e.value)));
  await page.goto(url+(width===390?'#sample':''));
  if (width!==390) {
    await blocked();
    await layout('empty');
    await page.click('#demo');
  }
  await ready(720,1380);
  assert.equal(await tiles.count(), 3);
  await layout('sample');
  const original = await page.locator('#out').evaluate(c=>c.toDataURL().split(',')[1]);
  await set('#trim', 80);
  await ready(720,1220);
  assert.deepEqual(await cuts(), [0,80,80]);
  await checkPNG(page, original, [[0,460],[540,380],[1000,380]]);
  await set('#width', 360);
  await ready(360,610);
  await set('#width', 0);
  await blocked();
  await set('#width', 720);
  await ready(720,1220);
  await set('#trim', 460);
  await blocked();
  await set('#trim', 80);
  await ready(720,1220);
  await tiles.first().locator('button.down').click();
  assert.deepEqual(await cuts(), [80,0,80]);
  await checkPNG(page, original, [[540,380],[0,460],[1000,380]]);
  await tiles.nth(1).locator('button.up').click();
  assert.deepEqual(await cuts(), [0,80,80]);
  const firstCrop = tiles.first().locator('input.crop');
  await firstCrop.fill('10');
  await firstCrop.blur();
  await ready(720,1210);
  await tiles.last().locator('.remove').click();
  await ready(720,830);
  await checkPNG(page, original, [[10,450],[540,380]]);
  await layout('edited');
  await page.click('#clear');
  await blocked();
  assert.equal(await tiles.count(), 0);

  // Generate synthetic images in memory. No personal images or network needed.
  const files = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    return ['png','jpeg','webp'].map((ext,index)=>{
      c.width = [640,320,960][index];
      c.height = [120,60,180][index];
      ctx.fillStyle = ['#ff9a45','#2255aa','#44cc99'][index];
      ctx.fillRect(0,0,c.width,c.height);
      if (ext==='png') {
        ctx.clearRect(0,0,120,120);
        ctx.fillStyle='rgba(255,0,0,0.5)';
        ctx.fillRect(60,0,60,120);
      }
      return c.toDataURL('image/'+ext).split(',')[1];
    });
  });
  const fixture = (ext,i)=>({
    name:'<b>示例.'+ext, mimeType:'image/'+ext, buffer:Buffer.from(files[i],'base64')
  });
  const png=fixture('png',0);
  await page.locator('#file').setInputFiles([png, png, fixture('jpeg',1), fixture('webp',2)]);
  await ready(640,480);
  assert.equal(await tiles.count(), 4);
  assert.ok(await tiles.first().evaluate(el=>el.textContent.includes('<b>示例') ||
    [...el.querySelectorAll('[title]')].some(n=>n.title.includes('<b>示例'))));
  await layout('uploads');
  await page.click('#clear');
  await blocked();
  // Preserve transparent, translucent and opaque pixels in both exported copies.
  await page.locator('#file').setInputFiles([png,png]);
  await ready(640,240);
  await checkPNG(page,files[0],[[0,120],[0,120]],640);
  // A truncated PNG has the correct signature and MIME type but cannot decode.
  const status = await page.locator('#status').textContent();
  await page.locator('#file').setInputFiles({
    name:'broken.png', mimeType:'image/png', buffer:png.buffer.subarray(0,16)
  });
  await page.waitForFunction(previous=>{
    const message = document.querySelector('#status').textContent;
    return message.trim() && message!==previous && !document.querySelector('#file').disabled;
  },status);
  assert.equal(await tiles.count(),2);
  await ready(640,240);
  assert.deepEqual(errors, []);
  console.log('Offline Chrome, PNG pixel comparison and file imports passed at '+width+'px');
}

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    for (const width of [1280,390,320]) {
      const context = await browser.newContext({
        offline:true, serviceWorkers:'block', locale:'zh-CN', viewport:{width,height:940}
      });
      try { await check(await context.newPage(), width); }
      finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
