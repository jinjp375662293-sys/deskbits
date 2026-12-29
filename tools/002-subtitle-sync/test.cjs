'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const assert = require('node:assert/strict');

// 直接验证工具中实际运行的引擎，避免维护第二份实现。
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const match = /<script id="engine">([\s\S]*?)<\/script>/.exec(html);
assert.ok(match, '找不到内嵌字幕引擎');
const SRT = Function(match[1] + '\nreturn SRT;')();
const source = '\uFEFF8\r\n00:00:10,000 --> 00:00:12,000\r\n第一行\r\n 第二行  \r\n\r\n' +
  '9\n00:01:00.000-->00:01:01.500\n字幕 <b>原样</b> → 画面\n\n' +
  '00:01:50,000 --> 00:01:52,000\n末尾';
const cues = SRT.parse(source);

test('时间格式、毫秒、进位和上限', () => {
  for (const n of [0,1,999,1000,59999,60000,3600000,359999999])
    assert.equal(SRT.time(SRT.fmt(n)), n);
  assert.equal(SRT.fmt(SRT.time(' 01:02:03.004 ')), '01:02:03,004');
  for (const t of ['00:60:00,000','00:00:60,000','00:00:00.1','100:00:00,000',null])
    assert.throws(() => SRT.time(t), /格式/);
  for (const v of [-1, 0.1, Infinity, NaN, 360000000]) assert.throws(() => SRT.fmt(v));
});

test('兼容 BOM、混合换行、无编号块及多行原文', () => {
  assert.equal(cues.length, 3);
  assert.equal(cues[0].text, '第一行\n 第二行  ');
  assert.equal(cues[1].text, '字幕 <b>原样</b> → 画面');
  const written = SRT.write(cues);
  assert.ok(written.startsWith('1\r\n00:00:10,000 --> 00:00:12,000\r\n'));
  assert.equal(written.replaceAll('\r\n','').includes('\n'), false);
  assert.deepEqual(SRT.parse(written), cues);
  assert.deepEqual(SRT.parse(written.replaceAll('\r\n','\r')), cues);
  assert.deepEqual(SRT.parse(written.replaceAll('\r\n\r\n','\r\n \t\r\n')), cues);
});

test('平移原轴，允许刚好从零开始，保持原文与原数据', () => {
  const early = SRT.adjust(cues, {shift:-10000});
  assert.deepEqual(early[0], {start:0, end:2000, text:cues[0].text});
  assert.deepEqual(SRT.adjust(early, {shift:10000}), cues);
  assert.deepEqual(cues, SRT.parse(source));
  assert.notEqual(SRT.adjust(cues,{shift:0})[0], cues[0]);
});

test('双点修正同时处理开始和结束，导出后重新载入', () => {
  const result = SRT.adjust(cues,{a:10000,b:110000,x:11200,y:113200});
  assert.deepEqual(result.map(c => c.start), [11200,62200,113200]);
  assert.deepEqual(result.map(c => c.end), [13240,63730,115240]);
  assert.deepEqual(SRT.parse(SRT.write(result)), result);
  assert.deepEqual(result.map(c=>c.text), cues.map(c=>c.text));
});

test('锚点外线性延伸、半毫秒进位、超长片段精度', () => {
  const tiny = [{start:1,end:11,text:'样例'}];
  assert.deepEqual(SRT.adjust(tiny,{a:2,b:8,x:1,y:4}), [{start:1,end:6,text:'样例'}]);
  const long = [{start:359999998,end:359999999,text:'终点'}];
  assert.deepEqual(SRT.adjust(long,{a:0,b:359999999,x:0,y:359999999}), long);
});

test('零时长、负时间、超出上限、非整数或非递增锚点均阻止导出', () => {
  for (const params of [
    {shift:-10001},{shift:359999999},{shift:1.2},{shift:'10'},{shift:NaN},
    {a:1,b:1,x:2,y:3},{a:0,b:1,x:2,y:1},{a:1,b:5,x:2,y:2},
    {a:1,b:2,x:0},{a:0,b:1,x:0,y:1,shift:0},null
  ]) assert.throws(() => SRT.adjust(cues,params));
  const tiny = [{start:1,end:2,text:'字幕'}];
  assert.throws(() => SRT.adjust(tiny,{a:0,b:10,x:0,y:1}), /结束/);
  assert.throws(() => SRT.adjust(tiny,{a:2,b:12,x:0,y:1}), /早于/);
  assert.throws(() => SRT.write([{start:1,end:1,text:'字幕'}]), /结束/);
  assert.throws(() => SRT.write([]));
});

test('损坏的字幕块和带额外定位属性的时间行不可静默导出', () => {
  const line = '00:00:00,000 --> 00:00:02,000';
  for (const s of [
    '', '  ', '1', 'WEBVTT\n\n'+source, '1\n'+line, line+'\n \n',
    line+'\n内容\n2\n'+line+'\n未分段', line+' X1:002\n位置',
    line+'\n乱码\u0000', source+'\n\n损坏尾部',
    '00:00:10,000 --> 00:00:05,000\n逆序'
  ]) assert.throws(() => SRT.parse(s), /[\u4e00-\u9fff]/);
});
