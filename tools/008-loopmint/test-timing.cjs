'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const js = path.join(__dirname, 'timing.js');
const source = fs.existsSync(js)
  ? fs.readFileSync(js, 'utf8')
  : fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
      .match(/<script id="time-code">([\s\S]*?)<\/script>/)?.[1];
assert.ok(source, '缺少时间规划模块');
const box = {};
vm.runInNewContext(source, box, {filename: 'timing.js'});
const {plan} = box.LoopTime;
const standard = {start: 0, end: 4, fps: 12, speed: 1, mode: 'forward'};
const calc = overrides => plan({...standard, ...overrides});

// 4 秒视频在 12 fps 下是 48 帧。每帧都取 8 个百分之一秒会丢掉 160 毫秒。
const clip = calc();
assert.equal(clip.times.length, 48);
assert.equal(clip.times[0], 0);
assert.equal(clip.times.at(-1), 47 / 12);
assert.equal(clip.duration, 4);
assert.deepEqual([...clip.delays.slice(0, 6)], [8, 9, 8, 8, 9, 8]);
assert.deepEqual([...calc({mode: 'reverse'}).order], [...clip.order].reverse());
const back = calc({start: 2, end: 2.5, fps: 8, mode: 'bounce'});
assert.deepEqual([...back.times], [2, 2.125, 2.25, 2.375]);
assert.deepEqual([...back.order], [0, 1, 2, 3, 2, 1]);
assert.equal(back.duration, 0.75);
const tiny = calc({end: 0.001, mode: 'bounce'});
assert.deepEqual([...tiny.order], [0, 1]);
assert.deepEqual([...tiny.delays], [2, 2]);
assert.equal(tiny.duration, 0.04);
assert.equal(calc({end: 400, fps: 5}).times.length, 2000);
assert.equal(calc({end: 400, fps: 5, mode: 'bounce'}).order.length, 3998);
assert.equal(calc({end: 0.25, fps: 10}).times.length, 3);

let cases = 0;
for (const start of [0, 0.125, 8765.4321])
for (const length of [0.01, 0.45, 1.01, 4, 8.71])
for (const fps of [5, 10, 12, 15, 23.976, 24])
for (const speed of [0.125, 0.5, 1, 1.5, 2, 8])
for (const mode of ['forward', 'reverse', 'bounce']) {
  const end = start + length;
  const {times, order, delays, duration} = plan({start, end, fps, speed, mode});
  const n = Math.max(2, Math.round((end - start) * fps / speed));
  assert.equal(times.length, n);
  assert.equal(times[0], start);
  assert.ok(times.every((t, i) => t < end && (!i || t > times[i-1])));
  assert.equal(order.length, mode === 'bounce' ? 2 * n - 2 : n);
  assert.equal(delays.length, order.length);
  const ideal = Math.max(2, (end - start) / speed / n * 100);
  let total = 0;
  for (let i = 0; i < order.length; i++) {
    assert.equal(order[i], mode === 'reverse' ? n - 1 - i : i < n ? i : 2*n - 2 - i);
    assert.ok(Number.isInteger(delays[i]) && delays[i] >= 2);
    total += delays[i];
    assert.ok(Math.abs(total - (i+1) * ideal) <= 0.5000001);
  }
  assert.equal(duration, total / 100);
  cases++;
}

assert.throws(() => plan(null), /参数/);
for (const bad of [{start: -1}, {start: 4}, {start: 6}, {start: NaN}, {end: '4'},
  {end: Infinity}, {end: 1e18}, {start: 1, end: 1 + Number.EPSILON},
  {fps: 4}, {fps: 25}, {fps: NaN}, {speed: 0}, {speed: -1}, {speed: 9},
  {speed: Infinity}, {speed: '1'}, {mode: 'loop'}, {mode: null}, {end: 400.2, fps: 5}])
  assert.throws(() => calc(bad), /请/);
console.log('时间规划通过。' + cases + ' 组参数，另含典型片段、帧数上限和非法输入检查。');
