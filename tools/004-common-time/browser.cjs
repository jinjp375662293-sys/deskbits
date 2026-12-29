'use strict';
// Node.js + playwright-core + Chrome. Tests use only a local file and fictitious data.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const url = pathToFileURL(path.join(__dirname, 'index.html')).href;

async function checkPNG(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download',{timeout:15000}), page.click('#download')
  ]);
  assert.match(download.suggestedFilename(), /\.png$/i);
  assert.doesNotMatch(download.suggestedFilename(), /小林|阿禾|小夏/);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  assert.equal(bytes.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16), 1200);
  // Decode the actual download in Chrome, including its alpha channel.
  const report = await page.locator('#card').evaluate(async (card, base64) => {
    const data = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
    const image = await createImageBitmap(new Blob([data], {type:'image/png'}));
    const copy = document.createElement('canvas');
    copy.width = image.width;
    copy.height = image.height;
    copy.getContext('2d').drawImage(image, 0, 0);
    image.close();
    if (copy.width !== card.width || copy.height !== card.height) return 'Size mismatch';
    const pixels = c => new Uint32Array(c.getContext('2d')
      .getImageData(0, 0, c.width, c.height).data.buffer);
    const expected = pixels(card), actual = pixels(copy);
    let blank = true;
    for (let i=0; i<actual.length; i++) {
      if (expected[i] !== actual[i]) return 'Pixel mismatch at '+i%card.width+','+Math.floor(i/card.width);
      if (actual[i] !== actual[0]) blank = false;
    }
    return blank ? 'Blank PNG' : null;
  }, bytes.toString('base64'));
  assert.equal(report, null);
  const words = await page.evaluate(() => window.testCardText.join(' '));
  assert.doesNotMatch(words, /小林|阿禾|小夏/);
}

async function check(page, width) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('External request'); });
  page.on('dialog', d => d.accept());
  page.setDefaultTimeout(5000);
  // Intercept clipboard writes inside this temporary context. No system clipboard access.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value:{
      writeText: async value => { window.testCopy = value; }
    }});
    window.testCardText = [];
    window.testDrawnText = [];
    for (const method of ['fillText','strokeText']) {
      const proto = CanvasRenderingContext2D.prototype;
      const original = proto[method];
      proto[method] = function (text, ...args) {
        window.testDrawnText.push(String(text));
        if (this.canvas.id === 'card') window.testCardText.push(String(text));
        return original.call(this, text, ...args);
      };
    }
  });
  const people = page.locator('#people');
  const duration = page.locator('#duration');
  const slots = page.locator('#results .slot');
  const error = page.locator('#error');
  async function layout(stage) {
    const [used, available] = await page.evaluate(() =>
      [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(used <= available, width+'px overflow at '+stage+': '+used);
  }
  async function ready(n, terms) {
    await page.waitForFunction(({n,terms}) => {
      const results = document.querySelector('#results');
      return !document.querySelector('#download').disabled &&
        results.querySelectorAll('.slot').length === n &&
        terms.every(t => results.innerText.includes(t));
    }, {n,terms});
  }
  async function blocked() {
    await page.waitForFunction(() => document.querySelector('#download').disabled);
  }
  await page.goto(url + (width === 390 ? '#sample' : ''));
  if (width !== 390) {
    await blocked();
    assert.equal(await people.inputValue(), '');
    await layout('empty');
    await page.click('#demo');
  }
  await ready(2, ['10:00','10:30','15:00','16:00']);
  assert.equal(await duration.inputValue(), '30');
  const sample = await people.inputValue();
  for (const name of ['小林','阿禾','小夏']) assert.ok(sample.includes(name));
  await layout('sample');
  await page.click('button[data-min="45"]');
  await ready(1, ['15:00','15:15']);
  assert.equal(await duration.inputValue(), '45');
  assert.match(await slots.first().innerText(), /15:00/);
  const slider = page.locator('#results input[type="range"]');
  await slider.press('End');
  assert.match(await slots.first().innerText(), /15:15–16:00/);
  await page.click('#copy');
  await page.waitForFunction(() => !!window.testCopy);
  const copied = await page.evaluate(() => window.testCopy);
  assert.match(copied, /15:00/);
  assert.match(copied, /15:15–16:00/);
  assert.doesNotMatch(copied, /小林|阿禾|小夏|10:00/);
  await checkPNG(page);
  const cardText = await page.evaluate(() => window.testCardText.join(' '));
  assert.match(cardText, /15:15–16:00/);
  assert.doesNotMatch(cardText, /09:00|10:00|10:30|14:00|17:00/);
  await page.click('#clear');
  await blocked();
  await page.click('#restore');
  assert.equal(await people.inputValue(), sample);
  await ready(1, ['15:00','15:15']);
  await layout('filtered');

  const invalid = '小林 09:00-11:00\n阿禾 09:70-10:30\n小夏 09:45-11:00';
  await people.fill(invalid);
  await blocked();
  await error.waitFor({state:'visible'});
  assert.match(await error.innerText(), /2/);
  assert.equal(await people.inputValue(), invalid);
  await layout('error');
  // Correct just the invalid field and make sure the other two rows survive.
  await people.evaluate(el => {
    const pos = el.value.indexOf('70');
    el.setSelectionRange(pos, pos+1);
  });
  await people.press('1');
  await ready(1, ['09:45','10:30']);
  assert.equal(await people.inputValue(), invalid.replace('09:70','09:10'));
  assert.ok(!await error.isVisible() || !(await error.innerText()).trim());

  await duration.fill('0');
  await blocked();
  await duration.fill('45');
  await ready(1, ['09:45','10:30']);
  await people.fill('小林 09:00-10:00\n小夏 10:00-11:00');
  await blocked();

  const literal = '<b>甲</b>';
  await people.fill(literal+' 09：00-10：30，09：00-10：30\n乙 09:15-10:00');
  await ready(1, ['09:15','10:00']);
  assert.ok(await page.evaluate(name => document.body.textContent.includes(name) ||
    window.testDrawnText.some(text => text.includes(name)) ||
    [...document.querySelectorAll('[title]')].some(el => el.title.includes(name)), literal));
  assert.equal(await page.locator('b').filter({hasText:/^甲$/}).count(), 0);
  await layout('literal name');
  await page.click('#clear');
  await blocked();
  assert.equal(await people.inputValue(), '');
  assert.deepEqual(errors, []);
  console.log('Offline Chrome '+width+'px passed: slots, sharing, PNG, validation and recovery');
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
