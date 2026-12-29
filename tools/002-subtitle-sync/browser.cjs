'use strict';
// Run with Node.js, playwright-core and a local installation of Google Chrome.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

const url = pathToFileURL(path.join(__dirname, 'index.html')).href;
const original = [[10000,12000], [60000,62000], [110000,112000]];
const aligned = [[11200,13240], [62200,64240], [113200,115240]];
const stamp = /^(\d\d):(\d\d):(\d\d),(\d{3})$/;

// Read the bytes actually exported. Avoid using the application's parser as the oracle.
function ms(s) {
  const m = stamp.exec(s);
  assert.ok(m, 'Invalid SRT timestamp ' + s);
  const [,h,min,sec,milli] = m.map(Number);
  assert.ok(min < 60 && sec < 60);
  return ((h * 60 + min) * 60 + sec) * 1000 + milli;
}
function readCues(text) {
  return text.replace(/\r\n?/g, '\n').trim().split(/\n\n+/).map((block, i) => {
    const [id, time, ...lines] = block.split('\n');
    assert.equal(id, String(i + 1));
    assert.ok(lines.length && lines.join('').trim());
    return { range: time.split(' --> ').map(ms), lines };
  });
}

async function check(page, width) {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => {
    if (/^https?:/i.test(req.url())) errors.push('External request attempted');
  });
  page.setDefaultTimeout(5000);
  const source = page.locator('#source');
  const save = page.locator('#download');
  async function layout(state) {
    const [used, available] = await page.evaluate(() =>
      [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert.ok(used <= available, width + 'px overflow at ' + state + ': ' + used);
  }
  async function blocked(label) {
    await page.waitForFunction(() => document.querySelector('#download').disabled);
    assert.ok((await page.locator('#status').innerText()).trim(), label);
    await layout(label);
  }
  async function exported(expected, reference) {
    const [file] = await Promise.all([page.waitForEvent('download'), save.click()]);
    assert.match(file.suggestedFilename(), /\.srt$/i);
    const stream = await file.createReadStream();
    const pieces = [];
    for await (const part of stream) pieces.push(part);
    const cues = readCues(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(pieces)));
    assert.deepEqual(cues.map(c => c.range), expected);
    assert.deepEqual(cues.map(c => c.lines), reference.map(c => c.lines));
  }

  await page.goto(url);
  await layout('start');
  await page.click('#demo');
  const demo = readCues(await source.inputValue());
  assert.deepEqual(demo.map(c => c.range), original);
  for (const [id, value] of Object.entries({a:10000,b:110000,x:11200,y:113200})) {
    const input = page.locator('#' + id);
    assert.ok(await input.isVisible());
    assert.equal(ms(await input.inputValue()), value);
  }
  assert.ok((await page.locator('#rows').innerText()).trim());
  await layout('two points');
  await exported(aligned, demo);
  await page.fill('#y', '00:00:11,200');
  await blocked('coincident targets');
  await page.click('#fixed');
  const shift = page.locator('#shift');
  await shift.fill((await shift.getAttribute('type')) === 'number' ? '1.2' : '+1.2');
  await layout('fixed');
  await exported(original.map(r => r.map(v => v + 1200)), demo);
  await shift.fill('-0.5');
  await exported(original.map(r => r.map(v => v - 500)), demo);
  await shift.fill('-10.001');
  await blocked('negative start');
  await shift.fill('0');
  await source.fill('1\n00:00:20,000 --> 00:00:10,000\n时间颠倒');
  await blocked('reversed cue');
  await source.fill('');
  await blocked('empty input');

  const example = '1\r\n00:00:03,250 --> 00:00:04,750\r\n车站 · café\r\n<img src=x>\r\n';
  await shift.fill('1');
  await page.locator('#file').setInputFiles({
    name: 'station.srt', mimeType: 'application/x-subrip', buffer: Buffer.from('\uFEFF' + example)
  });
  await page.waitForFunction(() => document.querySelector('#source').value.includes('车站'));
  assert.equal(Number(await shift.inputValue()), 0);
  assert.equal(await page.locator('#rows img').count(), 0);
  await layout('file import');
  await exported([[3250,4750]], readCues(example));

  await page.goto('about:blank');
  await page.goto(url + '#sample');
  assert.deepEqual(readCues(await source.inputValue()), demo);
  await exported(aligned, demo);
  await source.fill(example);
  assert.equal(await page.locator('#fixed').getAttribute('aria-pressed'), 'true');
  assert.equal(await shift.inputValue(),'0');
  await exported([[3250,4750]], readCues(example));
  await page.click('#demo');
  await page.click('#undo');
  await exported([[3250,4750]],readCues(example));
  assert.deepEqual(errors, []);
  console.log('Offline Chrome checks passed at ' + width + 'px');
}

(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    for (const width of [1280,390,320]) {
      const context = await browser.newContext({
        viewport:{width,height:900}, offline:true, serviceWorkers:'block', locale:'zh-CN'
      });
      try { await check(await context.newPage(), width); }
      finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
