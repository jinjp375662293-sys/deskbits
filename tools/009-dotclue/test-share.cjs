'use strict';
// node --test test-share.cjs，仅读取本地文件，无第三方依赖。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = path.join(__dirname, 'index.html');
const source = fs.existsSync(html)
  ? fs.readFileSync(html, 'utf8').match(/<script id="share">([\s\S]*?)<\/script>/)?.[1]
  : fs.readFileSync(path.join(__dirname, '..', 'share.js'), 'utf8');
assert.ok(source, '缺少挑战码脚本');
const page = {TextEncoder, TextDecoder, atob, btoa};
vm.runInNewContext(source, page);
const {pack, unpack} = page.DotShare;
const rejects = fn => assert.throws(fn, /[\u4e00-\u9fff]/);
const empty = n => ({
  n, rows:Array.from({length:n}, () => []), cols:Array.from({length:n}, () => []),
  givens:Array(n*n).fill(0), title:'', color:'#Aa7733'
});
function roundTrip(data) {
  const before = structuredClone(data);
  const code = pack(data);
  assert.match(code, /^[A-Za-z0-9_-]{22,259}$/);
  assert.deepEqual(structuredClone(unpack(code)), before);
  assert.equal(pack(unpack(code)), code);
  assert.deepEqual(data, before);
  return code;
}

test('版本兼容、标题与色值原样保留，忽略答案与额外字段', () => {
  const data = empty(5);
  assert.equal(roundTrip(data), 'FQBBYTc3MzMAAAAAAAD65A');
  data.title = '  题名 🦊 # ? <&> 👩‍🔧  ';
  const code = roundTrip(data);
  assert.equal(pack({...data, answer:[1,2], secret:'无关字段'}), code);
  const copy = unpack(code);
  copy.rows[0].push(1);
  copy.givens.fill(1);
  assert.equal(copy.rows[1].length, 0);
  assert.deepEqual(structuredClone(unpack(code)), data);
  const full = empty(15);
  full.givens.fill(-1);
  full.title = '🦊'.repeat(24);
  assert.equal(roundTrip(full).length, 259);
});

const runs = line => (line.join('').match(/1+/g) || []).map(r => r.length);
function puzzle(grid) {
  const out = empty(grid.length);
  out.rows = grid.map(runs);
  out.cols = grid.map((_, i) => runs(grid.map(row => row[i])));
  return out;
}
test('枚举 5 至 15 格的所有二进制行，逐组往返全部合法行提示', () => {
  for (let n = 5; n <= 15; n++) {
    const distinct = new Map();
    for (let mask = 0; mask < 2 ** n; mask++) {
      const row = Array.from({length:n}, (_,i) => mask >> i & 1);
      distinct.set(runs(row).join(','), row);
    }
    if (n === 15) assert.equal(distinct.size, 1597);
    const rows = [...distinct.values()];
    for (let i = 0; i < rows.length; i += n) {
      const grid = rows.slice(i,i+n);
      while (grid.length < n) grid.push(rows[0]);
      roundTrip(puzzle(grid));
    }
  }
});

test('所有尺寸、所有预设数量，含位置与符号超出单字节的情况', () => {
  for (let n = 5; n <= 15; n++) {
    const grid = Array.from({length:n}, (_,i) => Array.from({length:n}, (_,j) => (i+j)%2));
    const data = puzzle(grid);
    data.title = '第 ' + n + ' 题';
    roundTrip(data);
    for (let p = n*n - 1; p >= 0; p--) {
      data.givens[p] = grid[Math.floor(p/n)][p%n] ? 1 : -1;
      roundTrip(data);
    }
  }
});

test('拒绝非法边长、段长、提示总数、预设、标题和颜色', () => {
  const data = empty(5);
  rejects(() => pack(null));
  for (const n of [4,16,5.5,'5',null]) rejects(() => pack({...data,n}));
  for (const rows of [null, [], new Array(5), [[0],[],[],[],[]], [[1.1],[],[],[],[]],
    [['1'],[],[],[],[]], [[1,1,1,1],[],[],[],[]], [[3,2],[],[],[],[]], [[1],[],[],[],[]]]) {
    rejects(() => pack({...data,rows}));
    rejects(() => pack({...data,cols:rows}));
  }
  for (const givens of [new Int8Array(25), null, [], new Array(25), Array(26).fill(0),
    Array(25).fill(2), Array(25).fill(false), Array(25).fill('-1')]) rejects(() => pack({...data,givens}));
  for (const title of [null,12,'x\n','x\t','\0','\u0085','\u202e','\ud800','\udfff','🦊'.repeat(25)])
    rejects(() => pack({...data,title}));
  for (const color of [null, 123,'abcDEF','#123','#ff0011aa','#zzabcd','#123456\n'])
    rejects(() => pack({...data,color}));
});

test('拒绝残缺、错误字母表、填充符以及单字符抄错，包含 Base64 尾部未使用位', () => {
  const code = pack(empty(5));
  for (const text of [null, 12, {}, '', 'A'.repeat(260), code + '=', code + '#', code + '\n',
    '#' + code, code.slice(0,-1), ' '+code, code + code]) rejects(() => unpack(text));
  for (let i = 0; i < code.length; i++) {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_') {
      if (ch !== code[i]) rejects(() => unpack(code.slice(0,i) + ch + code.slice(i+1)));
    }
  }
});

// 独立构造校验正确但格式错误的数据，确认解析器还会检查各字段。
const lookup = Array.from({length:256}, (_,i) => {
  let v = i << 8;
  for (let b = 0; b < 8; b++) v = (v << 1) ^ ((v & 32768) ? 0x1021 : 0);
  return v & 65535;
});
function revise(data, mutate) {
  const body = [...Buffer.from(pack(data), 'base64url')].slice(0,-2);
  mutate(body);
  let s = 65535;
  for (const b of body) s = ((s << 8) & 65535) ^ lookup[(s >> 8) ^ b];
  return Buffer.from([...body, s >> 8, s & 255]).toString('base64url');
}
test('即使校验和通过，也拒绝无效版本、标题、色值、提示编号和附加字节', () => {
  const data = empty(5);
  assert.equal(revise(data, () => {}), pack(data));
  for (const mutate of [
    b => b[0] = 0x25, b => b[0] = 0x14, b => b[1] = 97, b => b[2] = 71,
    b => b[8] = 26, b => b[9] = 15, b => b[9] = 1, b => b.push(0), b => b.pop()
  ]) rejects(() => unpack(revise(data,mutate)));
  data.title = 'x';
  for (const c of [0,10,0xff]) rejects(() => unpack(revise(data,b => b[2]=c)));
  rejects(() => unpack(revise(empty(7),b => b[b.length-1] |= 128)));
});

test('稀疏格位置不能越界、重复或乱序，密集格与计数、补位必须一致', () => {
  const data = empty(5);
  data.givens[3] = data.givens[5] = -1;
  for (const mutate of [
    b => b[15] = 25, b => b[15] = 3, b => b[15] = 1, b => b[16] |= 128
  ]) rejects(() => unpack(revise(data,mutate)));
  data.givens.fill(-1);
  rejects(() => unpack(revise(data,b => b[8]--)));
  rejects(() => unpack(revise(data,b => b[14]=255)));
  const uneven = empty(6);
  uneven.givens.fill(-1);
  rejects(() => unpack(revise(uneven,b => b[b.length-1]+=3)));
});
