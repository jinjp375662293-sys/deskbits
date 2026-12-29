'use strict';
// Runs on a local file in fresh, offline Chrome contexts. No personal images.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const url = pathToFileURL(path.join(__dirname, 'index.html')).href;

async function verifyDownload(page) {
  const [file] = await Promise.all([
    page.waitForEvent('download',{timeout:15000}), page.click('#download')
  ]);
  assert.match(file.suggestedFilename(),/\.png$/i);
  const parts = [];
  for await (const chunk of await file.createReadStream()) parts.push(chunk);
  const bytes = Buffer.concat(parts);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16),1800);
  const height = bytes.readUInt32BE(20);
  assert.ok(height >= 240+1440, 'Export must include the last row');
  const report = await page.evaluate(async base64 => {
    const raw = Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([raw], {type:'image/png'}));
    const copy = document.createElement('canvas');
    copy.width = image.width;
    copy.height = image.height;
    const g = copy.getContext('2d',{willReadFrequently:true});
    g.drawImage(image,0,0);
    image.close();
    // Sample inside each square, away from central letters and grid lines.
    const read = (x,y)=>Array.from(g.getImageData(180+60*x+12,240+60*y+12,1,1).data);
    return {size:[copy.width,copy.height],empty:read(0,0),ear:read(3,0)};
  },bytes.toString('base64'));
  assert.deepEqual(report.size,[1800,height]);
  assert.ok(report.empty[3]===0 || report.empty.slice(0,3).every(n=>n>=220),
    'First cell should be blank after erasing: '+report.empty);
  assert.deepEqual(report.ear,[41,38,71,255], 'The fourth cell in row one should be A');
}

async function fixture(page,white) {
  const png = await page.evaluate(white=>{
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const g = c.getContext('2d');
    if (white) {
      g.fillStyle='#fff';
      g.fillRect(0,0,24,24);
    }
    g.fillStyle='#292647';
    g.fillRect(8,8,8,8);
    // Enclosed white must not disappear along with the outside background.
    g.fillStyle='#fff';
    g.fillRect(10,10,4,4);
    return c.toDataURL().split(',')[1];
  },white);
  return {name:white?'white.png':'transparent.png',mimeType:'image/png',
    buffer:Buffer.from(png,'base64')};
}

async function check(page,width) {
  const errors = [];
  page.on('request',r=>{ if (/^https?:/.test(r.url())) errors.push('Unexpected network request'); });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(6500);
  const input=page.locator('#file'), edge=page.locator('#edge'), board=page.locator('#board');
  const total=()=>page.locator('#total').innerText().then(Number);
  const waitTotal=n=>page.waitForFunction(n=>Number(document.querySelector('#total').textContent)===n,n);
  const error=()=>page.waitForFunction(()=>document.querySelector('#error').innerText.trim().length>0);
  const snapshot=()=>board.evaluate(c=>c.toDataURL());
  async function layout(stage) {
    const [used,space]=await page.evaluate(()=>[document.documentElement.scrollWidth,
      document.documentElement.clientWidth]);
    assert.ok(used<=space,width+'px overflow at '+stage+': '+used);
  }
  async function firstCell() {
    const box=await board.boundingBox();
    await board.click({position:{x:box.width/48,y:box.height/48}});
  }
  await page.goto(url + (width===390?'#sample':''));
  if(width!==390) {
    assert.ok(await page.isDisabled('#download'));
    await layout('empty');
    await page.click('#demo');
  }
  await waitTotal(442);
  assert.match(await page.innerText('#stats'),/134/);
  assert.match(await page.innerText('#meta'),/24\s*×\s*24/);
  await layout('sample');
  await page.click('#codes');
  assert.equal(await page.getAttribute('#codes','aria-pressed'),'true');
  await page.click('#palette button[data-color="2"]');
  await firstCell();
  await waitTotal(443);
  await page.click('#undo');
  await waitTotal(442);
  await page.click('#redo');
  await waitTotal(443);
  await page.click('#erase');
  await firstCell();
  await waitTotal(442);
  await verifyDownload(page);
  await layout('edited');
  await edge.fill('0');
  const before=await snapshot();
  await page.click('#apply');
  await error();
  assert.equal(await total(),442);
  assert.ok(await snapshot()===before,'Invalid grid size changed the preview');
  await layout('invalid input');
  await edge.fill('24');
  await page.click('#apply');
  await page.waitForFunction(()=>!document.querySelector('#error').innerText.trim());
  await waitTotal(442);

  const transparent=await fixture(page,false);
  const previous=await snapshot();
  await input.setInputFiles({...transparent,name:'broken.png',buffer:transparent.buffer.subarray(0,16)});
  await error();
  assert.equal(await total(),442);
  assert.ok(await snapshot()===previous,'A broken PNG replaced the prior image');
  await input.setInputFiles(transparent);
  await waitTotal(64);
  assert.match(await page.innerText('#meta'),/24\s*×\s*24/);
  await page.uncheck('#white');
  await input.setInputFiles(await fixture(page,true));
  await waitTotal(576);
  await page.check('#white');
  await page.click('#apply');
  await page.waitForFunction(()=>Number(document.querySelector('#total').textContent)<576);
  assert.equal(await total(),64,'White inside the dark frame must remain');
  await page.uncheck('#white');
  for (const type of ['image/jpeg','image/webp']) {
    const data=await page.evaluate(type=>{
      const c=document.createElement('canvas');
      c.width=160;c.height=80;
      const g=c.getContext('2d');
      g.fillStyle='#59CAAD';g.fillRect(0,0,160,80);
      return c.toDataURL(type).split(',')[1];
    },type);
    await input.setInputFiles({name:'sample.'+type.slice(6),mimeType:type,buffer:Buffer.from(data,'base64')});
    await waitTotal(288);
    await page.waitForFunction(()=>!document.querySelector('#file').disabled);
    assert.match(await page.innerText('#meta'),/24\s*×\s*12/);
    assert.match(await page.innerText('#legend'),/F/);
    assert.equal(await page.innerText('#error'),'');
  }
  await layout('PNG import');
  assert.deepEqual(errors,[]);
  console.log('Offline Chrome '+width+'px passed: sample, editing, PNG, recovery and edge clearing');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for (const width of [1280,390,320]) {
      const context=await browser.newContext({offline:true,serviceWorkers:'block',
        locale:'zh-CN',viewport:{width,height:940}});
      try { await check(await context.newPage(),width); }
      finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
