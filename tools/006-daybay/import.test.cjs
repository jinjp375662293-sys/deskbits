'use strict';
// node --test import.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync, existsSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');
const entry = join(__dirname, 'index.html');
const code = existsSync(entry)
  ? readFileSync(entry, 'utf8').match(/<script\b[^>]*\bid=["']source["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]
  : readFileSync(join(__dirname, '..', 'import.js'), 'utf8');
assert.ok(code, '缺少图片预检模块');
const {inspect} = runInNewContext(code + '\nSource');

// Four generated 4 x 3 single-color images. Mutations below test headers only.
const base64 = s => Buffer.from(s, 'base64');
const jpg = base64('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAADAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABQb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCIAoAT/9k=');
const png = base64('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAAVSURBVAiZY/QomfufAQkwMaABDAEAcVECXob34XUAAAAASUVORK5CYII=');
const lossy = base64('UklGRjYAAABXRUJQVlA4ICoAAACwAQCdASoEAAMAAUAmJZgCdLoABGaAAP7rjl/uDM+rscP+41tz9YgAAAA=');
const lossless = base64('UklGRh4AAABXRUJQVlA4TBEAAAAvA4AAAAdQuiK1s/+BiOh/AAA=');
const check = (bytes, type = '') => inspect(new Blob([bytes], {type}));
function pngSize(w, h) {
  const b = Buffer.from(png);
  b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b;
}
function extended(image, flags = 0, extra = Buffer.alloc(0)) {
  const b = Buffer.concat([image.subarray(0, 12), Buffer.from('VP8X'),
    Buffer.from([10,0,0,0, flags,0,0,0, 3,0,0, 2,0,0]), extra, image.subarray(12)]);
  b.writeUInt32LE(b.length - 8, 4);
  return b;
}
test('按实际格式识别 JPEG、PNG、WebP，忽略 MIME 和扩展名', async () => {
  for (const [bytes, type] of [[jpg,'image/jpeg'],[png,'image/png'],[lossy,'image/webp'],
    [lossless,'image/webp'],[extended(lossy),'image/webp'],[extended(lossless),'image/webp']]) {
    const input = new File([bytes], 'test.bin', {type:'text/plain'});
    assert.deepEqual({...await inspect(input)}, {width:4,height:3,type});
  }
  await assert.rejects(check('这是文本而非图片', 'image/png'), /无法识别/);
  await assert.rejects(check('GIF89a012345', 'image/jpeg'), /静态图/);
});
test('原始尺寸保留，渐进式帧和长 APP 段可定位', async () => {
  const frame = Buffer.from(jpg);
  const at = frame.indexOf(Buffer.from([255,192]));
  frame[at+1] = 194;
  frame.writeUInt16BE(413, at+5); frame.writeUInt16BE(235, at+7);
  const bytes = Buffer.concat([frame.subarray(0,2), Buffer.from([255,225,255,255]),
    Buffer.alloc(65533), frame.subarray(2)]);
  const real = new Blob([bytes]);
  let fetched = 0;
  const input = {size:real.size, slice(start,end) {
    const part = real.slice(start,end);
    fetched += part.size;
    return part;
  }};
  assert.deepEqual({...await inspect(input)}, {width:235,height:413,type:'image/jpeg'});
  assert.ok(fetched < 10000);
});
test('像素与长边的上限和越界', async () => {
  await check(pngSize(8000,4000)); await check(pngSize(1,16384));
  await assert.rejects(check(pngSize(4001,8000)), /3200/);
  await assert.rejects(check(pngSize(16385,1)), /16384/);
  await assert.rejects(check(pngSize(1,0)), /损坏/);
  const huge = extended(lossless);
  huge[24] = 0; huge[25] = 64;
  await assert.rejects(check(huge), /16384/);
});
test('空文件、读取失败和 40 MiB 边界', async () => {
  await assert.rejects(inspect(new Blob()), /为空/);
  await assert.rejects(inspect(null), /为空/);
  const limit = 40 * 1024 * 1024;
  let reads = 0;
  const unreadable = {size:limit+1, slice(){ reads++; throw Error(); }};
  await assert.rejects(inspect(unreadable), /40 MiB/); assert.equal(reads,0);
  unreadable.size = limit;
  await assert.rejects(inspect(unreadable), /重新选择/); assert.equal(reads,1);
});
test('识别 WebP 与 PNG 的动画标志及分块', async () => {
  await assert.rejects(check(extended(lossy,2)), /动图/);
  for (const name of ['ANIM','ANMF']) {
    const chunk = Buffer.concat([Buffer.from(name), Buffer.alloc(4)]);
    await assert.rejects(check(extended(lossless,0,chunk)), /动图/);
  }
  for (const name of ['acTL','fcTL','fdAT']) {
    const chunk = Buffer.concat([Buffer.alloc(4),Buffer.from(name),Buffer.alloc(4)]);
    await assert.rejects(check(Buffer.concat([png.subarray(0,33),chunk,png.subarray(33)])), /动图/);
  }
});
test('拒绝截断、错误尺寸、保留位和损坏的块长度', async () => {
  for (const data of [jpg,png,lossless,lossy]) {
    for (const n of [4,12,23,data.length-1]) {
      await assert.rejects(check(data.subarray(0,n)), /损坏|结束标记/);
    }
  }
  const badPng = Buffer.from(png); badPng.writeUInt32BE(0xffffffff,33);
  const badJpg = Buffer.from(jpg); badJpg.writeUInt16BE(1,4);
  const badLossy = Buffer.from(lossy); badLossy[23] = 0;
  const badLossless = Buffer.from(lossless); badLossless[24] |= 0x80;
  const mismatch = extended(lossy); mismatch[24] = 5;
  for (const bad of [badPng,badJpg,badLossy,badLossless,mismatch,extended(lossless,1)]) {
    await assert.rejects(check(bad), /损坏/);
  }
});
