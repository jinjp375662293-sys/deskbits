'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Exercise the actual standalone file shipped to users.
const html = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const script = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
assert.ok(script, '缺少拼接到页面的计算逻辑');
const {sample,solve,proposals,shareText} = Function(script[1] +
  '\nreturn {sample,solve,proposals,shareText}')();

test('共同空档与能约满的时段分开计算，等长也可用', () => {
  const half = solve(sample,30);
  assert.deepEqual(half.common, [[600,630],[900,960]]);
  assert.deepEqual(half.slots, [
    {a:600,b:630,start:600,latest:600},
    {a:900,b:960,start:900,latest:930}
  ]);
  const longer = solve(sample,45);
  assert.deepEqual(longer.common, half.common);
  assert.deepEqual(longer.slots, [{a:900,b:960,start:900,latest:915}]);
  assert.equal(solve(sample,60).slots.length,1);
  assert.deepEqual(solve(sample,61).slots,[]);
});

test('试排到最晚一分钟，结束时刻恰好抵达空档终点', () => {
  const data = solve(sample,45);
  const slot = data.slots[0];
  assert.equal(proposals(data)[0].proposal,'15:00–15:45');
  slot.start = slot.latest;
  assert.deepEqual(proposals(data), [
    {window:'15:00–16:00', proposal:'15:15–16:00', latest:'15:15'}
  ]);
  assert.match(shareText(data),/15:15–16:00/);
  assert.equal(solve(sample,45).slots[0].start,900);
});

test('两种分享内容都不含个人称呼、单人空档及不够长的时段', () => {
  const data = solve(sample,45);
  const minimal = {minutes:45,slots:data.slots};
  for (const output of [proposals,shareText]) {
    assert.deepEqual(output(data), output(minimal));
    assert.doesNotMatch(JSON.stringify(output(data)),
      /小林|阿禾|小夏|09:00|09:30|10:00|10:30|11:00|11:30|14:00|14:30|16:30|17:00/);
  }
  assert.match(shareText(data),/15:00–16:00/);
  assert.match(shareText(data),/15:00–15:45/);
});

test('合并同一个人乱序、重复、嵌套和首尾相接的时段', () => {
  const text = '甲：１０：００ ～ １１：００，9:00至10:00；9:00-9:30 09:05–09:25、10:00—11:00\r\n' +
               '\r\n乙,9:30－10:30\t10:30-11:30';
  const data = solve(text,90);
  assert.deepEqual(data.people, [
    {name:'甲',ranges:[[540,660]]}, {name:'乙',ranges:[[570,690]]}
  ]);
  assert.deepEqual(data.common,[[570,660]]);
  assert.equal(data.slots[0].latest,570);
});

test('空输入、单人、不同人仅端点相接以及中断一分钟', () => {
  for (const text of [' \n\t', '甲 00:00-24:00', '甲 09:00-10:00\n乙 10:00-11:00']) {
    assert.deepEqual(solve(text,1).common,[]);
    assert.deepEqual(solve(text,1).slots,[]);
  }
  const data = solve('甲 10:00-10:30 10:31-11:00\n乙 10:00-11:00',31);
  assert.deepEqual(data.common,[[600,630],[631,660]]);
  assert.deepEqual(data.slots,[]);
});

test('零点、全天、末一分钟和时长边界', () => {
  const whole = '甲 0:00-24:00\n乙 00:00-24:00';
  assert.deepEqual(proposals(solve(whole,1440)), [
    {window:'00:00–24:00',proposal:'00:00–24:00',latest:'00:00'}
  ]);
  assert.equal(proposals(solve(whole+'\n丙 23:59-24:00',1))[0].proposal,'23:59–24:00');
  for (const n of [0,-1,1.5,1441,Infinity,NaN,'45',null]) {
    assert.throws(()=>solve(whole,n),/时长/);
  }
});

test('错误精确到原始行，改掉出错的分钟后可正常计算', () => {
  const invalid = '甲 09:00-11:00\r\n\r\n乙 09:70-10:30\r\n丙 09:45-11:00';
  assert.throws(()=>solve(invalid,45),/第 3 行.*分钟/);
  const fixed = invalid.replace('09:70','09:10');
  const data = solve(fixed,45);
  assert.deepEqual(data.common,[[585,630]]);
  assert.deepEqual(data.people.map(p=>p.name),['甲','乙','丙']);
  for (const bad of ['24:00-24:00','23:00-24:01','12:00-12:00','23:00-1:00',
                     '12:30-12:60','12:30-13:5','午后','09:00-10:00 abc']) {
    assert.throws(()=>solve('甲 8:00-9:00\n乙 '+bad,1),/第 2 行/);
  }
  assert.throws(()=>solve('09:00-10:00',1),/称呼/);
  assert.throws(()=>solve('甲 08:00-09:00\n甲 10:00-11:00',1),/称呼重复/);
  assert.deepEqual(solve(fixed,45),data);
});

test('人数、每人时段数、称呼和文本长度上限', () => {
  const names = Array.from({length:25},(_,i)=>'成员'+i+' 8:00-9:00');
  assert.equal(solve(names.slice(0,24).join('\n'),60).slots.length,1);
  assert.throws(()=>solve(names.join('\n'),60),/最多.*24/);
  const periods = '甲'+' 8:00-9:00'.repeat(12);
  assert.equal(solve(periods,1).people.length,1);
  assert.throws(()=>solve(periods+' 9:00-10:00',1),/最多.*12/);
  assert.equal(solve('名'.repeat(24)+' 8:00-9:00',1).people.length,1);
  assert.throws(()=>solve('名'.repeat(25)+' 8:00-9:00',1),/称呼/);
  assert.throws(()=>solve(' '.repeat(20001),1),/太长/);
});

test('固定种子生成 240 组日程，逐分钟独立核对交集与全部可选开始时间', () => {
  let state = 0x41d3b17;
  function rand(n) {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return Math.floor((state/4294967296)*n);
  }
  const stamp = m => Math.floor(m/60)+':'+String(m%60).padStart(2,'0');
  for (let k=0; k<240; k++) {
    const length = 1+rand(120);
    const anchor = rand(1441-length);
    const rows = Array.from({length:2+rand(6)},()=>{
      const ranges = Array.from({length:1+rand(10)},()=>{
        const a = rand(1440);
        return [a,Math.min(1440,a+1+rand(360))];
      });
      // Half the schedules have a guaranteed common interval.
      if (k%2===0) ranges.push([anchor,anchor+length]);
      return ranges;
    });
    const input = rows.map((ranges,i)=>'成员'+i+' '+
      ranges.map(([a,b])=>stamp(a)+'-'+stamp(b)).join(' ')).join('\n');
    const data = solve(input,length);
    // No interval arithmetic: check each minute against the unsorted inputs.
    const mask = Array.from({length:1440},(_,m)=>
      rows.every(ranges=>ranges.some(([a,b])=>a<=m && m<b)));
    const common = [], starts = [];
    let run = 0;
    for (let m=0; m<=1440; m++) {
      if (mask[m]) {
        run++;
        if (run>=length) starts.push(m+1-length);
      } else if (run) {
        common.push([m-run,m]);
        run=0;
      }
    }
    const actual = data.slots.flatMap(s=>
      Array.from({length:s.latest-s.start+1},(_,i)=>s.start+i));
    const context = 'case '+k+', '+length+' min\n'+input;
    assert.deepEqual(data.common,common,context);
    assert.deepEqual(actual,starts,context);
  }
});
