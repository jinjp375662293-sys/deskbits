'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const source = html.split('/* BEGIN page */')[1].split('/* END page */')[0];
const segments = new Intl.Segmenter('zh', {granularity: 'grapheme'});
const units = s => Array.from(segments.segment(s), row => row.segment);
function load(fallback = false) {
  const StarArt = {draw(c, scene) { c.operations.push(['art', scene]); }};
  return vm.runInNewContext(source + '\nFoldPage', {window: {StarArt}, Intl: fallback ? {} : Intl});
}
const api = load();
const art = {title: '星星邮局', body: '一封寄给明天的信', style: 'art', scene: 1,
  bg: '#193355', ink: '#fff1d2', size: 100, align: 'center', x: .5, y: .5, zoom: 1};

// A deterministic type ruler instead of assuming a particular installed font.
// This checks the layout and draw calls, independent of font installation.
function render(diff = {}, n = 2, image = null, width = 594, tool = api) {
  const canvas = {width, height: Math.round(840 * width / 594), getContext: () => c};
  const lines = [], operations = [];
  let depth = 0;
  const c = {
    operations, letterSpacing: '0px',
    save() { depth++; }, restore() { depth--; },
    setTransform(...args) { operations.push(['matrix', ...args]); },
    fillRect(...args) { operations.push(['fill', this.fillStyle, ...args]); },
    beginPath() {}, rect(...args) { operations.push(['rect', ...args]); }, clip() {},
    translate(...args) { operations.push(['move', ...args]); },
    rotate(...args) { operations.push(['rotate', ...args]); },
    drawImage(...args) { operations.push(['img', ...args]); },
    measureText(str) {
      const em = Number(this.font.match(/(\d+)px/)[1]), track = parseFloat(this.letterSpacing);
      const w = units(str).reduce((sum, glyph) => sum + track + (/^[a-z0-9 ]$/i.test(glyph) ? .52 : 1) * em, 0);
      return {width: w, actualBoundingBoxAscent: .85 * em, actualBoundingBoxDescent: .1 * em};
    },
    fillText(text, x, y, max) {
      assert.ok(this.measureText(text).width <= max + .001, 'line exceeds printable width');
      assert.ok(y > 45 && y < 795, 'baseline outside safe area');
      lines.push({text, x, y, align: this.textAlign, font: this.font, ink: this.fillStyle});
    }
  };
  const result = tool.draw(canvas, {...art, ...diff}, n, image);
  assert.equal(depth, 0);
  return {result: {...result}, lines, operations, words: lines.map(l => l.text)};
}

test('art uses a shared logical layout at thumbnail and print resolutions', () => {
  for (const n of [1, 3, 8]) {
    const expected = render({scene: n}, n);
    assert.equal(expected.result.overflow, false);
    assert.deepEqual(expected.words, [art.title, art.body]);
    assert.ok(expected.lines.every(a => a.ink === art.ink));
    assert.equal(expected.lines[0].y < 200, n === 1);
    assert.deepEqual(expected.operations.find(a => a[0] === 'art'), ['art', n]);
    for (const w of [54, 297, 877, 1188]) assert.deepEqual(render({scene: n}, n, null, w).lines, expected.lines);
  }
});
test('CRLF, explicit blank line, emoji and accents survive line breaks', () => {
  const prefix = '明日来信';
  const suffix = '午安！';
  const {lines} = render({style: 'text', title: '', body: prefix + '\r\n\r\n' + suffix + '\n再见'});
  assert.deepEqual(lines.map(x => x.text), [prefix, suffix, '再见']);
  assert.ok(Math.abs(lines[1].y - lines[0].y - 2 * (lines[2].y - lines[1].y)) < .01);
  for (const tool of [api, load(true)]) {
    const body = '🌟👩🏻‍🎨🇨🇳e\u0301👨‍👩‍👦'.repeat(9);
    const {words, result} = render({style: 'text', title: '', body}, 1, null, 594, tool);
    assert.equal(result.overflow, false);
    assert.deepEqual(words.flatMap(units), units(body));
  }
});
test('末尾空行不引起字号缩小或溢出，正文内部空行仍占一行', () => {
  const expected = render({body:'一\n二\n三'},1);
  assert.equal(expected.result.overflow,false);
  for (const tail of ['\n','\r\n',' \t \r\n\n\u3000']) {
    const actual = render({body:'一\n二\n三'+tail},1);
    assert.equal(actual.result.overflow,false);
    assert.deepEqual(actual.lines,expected.lines);
  }
  assert.equal(render({body:'一\n二\n\n三'},1).result.overflow,true);
});
test('punctuation and English word boundaries are respected', () => {
  for (const body of ['一二三四五六七八九十甲乙丙，丁。', '一二三四五六七八九十甲乙（夜空）', '送给「明天的自己」！小兔也想问问：收到了吗？', '一二三四五六七八九十甲乙丙 ，还好。']) {
    const {words} = render({body, title: ''});
    assert.ok(words.length > 1);
    assert.equal(words.join(''), body);
    for (const row of words) assert.doesNotMatch(row, /^[，。！？）」：]|[「（]$/u);
  }
  const words = render({style: 'text', title: '', body: 'Amber stars above the garden in the night sky'}).words;
  assert.equal(words.join(' '), 'Amber stars above the garden in the night sky');
  assert.ok(words.length > 1);
});
test('alignment and requested size change independently', () => {
  for (const [align, x] of [['left', 54], ['center', 297], ['right', 540]]) {
    const a = render({align, size: 80}), b = render({align, size: 130});
    assert.ok(a.lines.concat(b.lines).every(line => line.align === align && line.x === x));
    assert.ok(a.result.titleSize < b.result.titleSize && a.result.bodySize < b.result.bodySize);
  }
});
test('shrinks to fit, then flags overflow without losing the other field', () => {
  const long = render({body: '六月的邮筒'.repeat(12)});
  assert.equal(long.result.overflow, false);
  assert.ok(long.result.bodySize < 36);
  assert.equal(long.words.slice(1).join(''), '六月的邮筒'.repeat(12));
  for (const n of [1, 2]) {
    const tooLong = render({title: '星'.repeat(42), body: '兔'.repeat(420)}, n);
    assert.equal(tooLong.result.overflow, true);
    assert.ok(tooLong.words.some(s => s.startsWith('星')));
    assert.ok(tooLong.words.some(s => s.startsWith('兔')));
    assert.ok(tooLong.words.at(-1).endsWith('…'));
  }
  assert.equal(render({body: '月'.repeat(30000)}).result.overflow, true);
  assert.equal(render({style: 'text', title: '', body: ''}).lines.length, 0);
});
test('photo inset, zoom and pan select exactly the requested source crop', () => {
  const image = {naturalWidth: 996, naturalHeight: 844, width: 50, height: 10};
  const box = {...api.box('photo')};
  assert.deepEqual(box, {x: 48, y: 48, w: 498, h: 422});
  for (const pos of [0, .5, 1]) {
    const {operations, words} = render({style: 'photo', zoom: 2, x: pos, y: 1 - pos}, 3, image);
    assert.deepEqual(operations.find(a => a[0] === 'img'),
      ['img', image, 498 * pos, 422 * (1 - pos), 498, 422, 48, 48, 498, 422]);
    assert.deepEqual(words, [art.title, art.body]);
  }
});
test('bleed fills all four edges without title, art or body', () => {
  const image = {width: 1000, height: 840};
  const {result, words, operations} = render({style: 'bleed'}, 1, image);
  assert.deepEqual({...api.box('bleed')}, {x: 0, y: 0, w: 594, h: 840});
  assert.deepEqual(result, {overflow: false, titleSize: 0, bodySize: 0});
  assert.deepEqual(words, []);
  assert.deepEqual(operations.find(a => a[0] === 'img'), ['img', image, 203, 0, 594, 840, 0, 0, 594, 840]);
  const empty = render({style: 'bleed'});
  assert.ok(empty.operations.some(a => a[0] === 'fill' && a[1] === art.bg));
  assert.ok(empty.operations.every(a => a[0] !== 'img' && a[0] !== 'art'));
});

test('旋转后铺满仍对准显示方向，保留全图不会裁去任何边缘',()=>{
  const photo = {width: 1000,height: 500};
  for(let turn=0;turn<4;turn++){
    for(const style of ['photo','bleed']){
      const {x,y,w,h}=api.box(style);
      const q={style,turn,zoom:2.5,x:1,y:0};
      const a=render({...q,fit:'contain'},1,photo);
      const [,image,sx,sy,sw,sh,dx,dy,dw,dh]=a.operations.find(row=>row[0]==='img');
      assert.equal(image,photo);
      assert.deepEqual([sx,sy,sw,sh],[0,0,1000,500]);
      assert(Math.abs(dw/dh-2)<1e-7);
      const rw=turn%2?dh:dw,rh=turn%2?dw:dh;
      assert(rw<=w+1e-6&&rh<=h+1e-6);
      assert(Math.abs(rw-w)<1e-6||Math.abs(rh-h)<1e-6);
      const center=turn?[0,0]:[x+w/2,y+h/2];
      assert.deepEqual([dx+dw/2,dy+dh/2],center);
      const b=render({...q,fit:'cover'},1,photo);
      const [,,left,top,width,height]=b.operations.find(row=>row[0]==='img');
      if(turn===0||turn===3)assert(Math.abs(left+width-1000)<1e-6);
      else assert(Math.abs(left)<1e-6);
      if(turn<2)assert(Math.abs(top)<1e-6);
      else assert(Math.abs(top+height-500)<1e-6);
      if(turn)assert.equal(b.operations.find(row=>row[0]==='rotate')[1],turn*Math.PI/2);
    }
  }
});
