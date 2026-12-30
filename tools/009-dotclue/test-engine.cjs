'use strict';
// node --test test-engine.cjs。只用 Node 内置模块，直接测试 HTML 中实际交付的代码。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = path.join(__dirname, 'index.html');
const source = fs.existsSync(html)
  ? fs.readFileSync(html, 'utf8').match(/<script id="engine">([\s\S]*?)<\/script>/)?.[1]
  : fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
assert.ok(source, '找不到内嵌的数织逻辑');
const scope = {};
vm.runInNewContext(source, scope);
const {clues, solve, complete, hint} = scope.DotLogic;
const blank = n => Array(n * n).fill(0);
const same = (a, b) => assert.deepEqual(structuredClone(a), structuredClone(b));
const paint = (...rows) => [...rows.join('')].map(Number);
const mark = grid => grid.map(v => v || -1);

// 独立参照实现。直接读每条线上连续的 1，并将整盘可能的图案按提示分组。
const lengths = line => (line.join('').match(/1+/g) || []).map(v => v.length);
function reference(grid, n) {
  const rows = [], cols = [];
  for (let i = 0; i < n; i++) {
    rows.push(lengths(grid.slice(i * n, i * n + n)));
    cols.push(lengths(grid.filter((_, k) => k % n === i)));
  }
  return {n, rows, cols};
}
function allGroups(n) {
  const groups = new Map();
  for (let bits = 0; bits < 2 ** (n * n); bits++) {
    const grid = blank(n).map((_, k) => bits >> k & 1);
    const puzzle = reference(grid, n);
    same(clues(grid, n), puzzle);
    assert.ok(complete(puzzle, grid));
    assert.ok(complete(puzzle, mark(grid)));
    const key = JSON.stringify(puzzle);
    if (!groups.has(key)) groups.set(key, {puzzle, grids:[]});
    groups.get(key).grids.push(grid);
  }
  return groups.values();
}

test('穷举 1×1 到 4×4 全部 66,066 种图案，前三种尺寸另核对每种单格给定', () => {
  for (let n = 1; n <= 4; n++) {
    for (const {puzzle, grids} of allGroups(n)) {
      function check(marks, expected) {
        const {status, solutions, logical, forced} = solve(puzzle, marks);
        const count = Math.min(expected.length, 2);
        assert.equal(status, ['none', 'unique', 'multiple'][count]);
        assert.equal(solutions.length, count);
        assert.equal(new Set(solutions.map(g => g.join(''))).size, count);
        for (const a of solutions) assert.ok(expected.some(b => a.join('') === b.join('')));
        if (!expected.length) return;
        assert.equal(forced.length, n * n);
        assert.equal(logical, !forced.includes(0));
        for (const [i, v] of forced.entries()) {
          if (marks[i]) assert.equal(v, marks[i]);
          if (v) assert.ok(expected.every(g => (g[i] || -1) === v));
        }
      }
      check(blank(n), grids);
      if (n === 4) continue;
      for (let i = 0; i < n * n; i++) {
        for (const v of [-1, 1]) {
          const given = blank(n);
          given[i] = v;
          check(given, grids.filter(g => (g[i] || -1) === v));
        }
      }
    }
  }
});

test('两个对角图案共享同一组提示。锁定一格即可区分，反向给定同样生效', () => {
  const a = paint('00000','01000','00100','00000','00000');
  const b = paint('00000','00100','01000','00000','00000');
  const p = clues(a, 5);
  same(p, clues(b, 5));
  const first = solve(p);
  assert.equal(first.status, 'multiple');
  assert.equal(first.logical, false);
  assert.ok(complete(p, a) && complete(p, b));
  assert.equal(hint(p, first.forced), null);
  for (const grid of [a, b]) {
    const given = blank(5);
    given[6] = grid[6] || -1;
    Object.freeze(given);
    const result = solve(p, given);
    assert.equal(result.status, 'unique');
    assert.equal(result.logical, true);
    same(result.solutions, [grid]);
    same(result.forced, mark(grid));
    assert.ok(!complete(p, given));
  }
});

test('节点耗尽时若只发现一个答案，不得误判为唯一解', () => {
  const p = clues([1,0,0,1], 2);
  for (const maxNodes of [0, 1, 2]) {
    const r = solve(p, blank(2), {maxNodes});
    assert.equal(r.nodes, maxNodes);
    assert.equal(r.status, 'limit');
    assert.equal(r.logical, false);
    assert.equal(r.solutions.length, maxNodes === 2 ? 1 : 0);
  }
  assert.equal(solve(p, undefined, {maxNodes:3}).status, 'multiple');
  assert.equal(solve(clues(blank(5), 5), undefined, {maxNodes:1}).status, 'unique');
});

test('唯一解不等于行列交替消元可解。需要试分支时不泄露猜测', () => {
  const answer = paint('10010','01100','00000','00000','00000');
  const p = clues(answer, 5);
  const r = solve(p);
  assert.equal(r.status, 'unique');
  assert.equal(r.logical, false);
  same(r.solutions, [answer]);
  same(r.forced, blank(5).map((_, i) => i < 10 && i % 5 !== 4 ? 0 : -1));
  assert.equal(hint(p, r.forced), null);
  assert.equal(solve(p, undefined, {maxNodes:1}).status, 'limit');
});

// 独立地列出当前行（列）每一种排法，确保提示不用查看答案也能推出。
function verifyTip(p, marks, tip) {
  const {n} = p;
  const {index, value, axis, line, reason} = tip;
  assert.ok(axis === 'row' || axis === 'col');
  assert.ok(value === 1 || value === -1);
  assert.equal(marks[index], 0);
  assert.ok(reason.includes(String(line + 1)));
  const row = axis === 'row';
  const indices = Array.from({length:n}, (_, i) => row ? line * n + i : i * n + line);
  const target = indices.indexOf(index);
  assert.ok(target >= 0);
  const wanted = (row ? p.rows : p.cols)[line].join(',');
  const masks = [];
  for (let bits = 0; bits < (1 << n); bits++) {
    const cells = indices.map((_, i) => bits >> i & 1);
    if (lengths(cells).join(',') !== wanted) continue;
    if (indices.some((k, i) => marks[k] && marks[k] !== (cells[i] || -1))) continue;
    masks.push(bits);
    assert.equal(cells[target] || -1, value);
  }
  assert.ok(masks.length);
  same(tip.patterns.slice().sort((a,b) => a - b), masks);
}

test('一步提示只来自指定行或列。逐次应用可到达行列消元的固定点', () => {
  const boards = [
    paint('00100','01110','11111','01110','00100'),
    paint('10101','00000','00100','00000','11011'),
    paint('00000','01111','00110','00001','10010'),
    paint('10010','01100','00000','00000','00000'),
    paint('00100','10100','10100','00001','01010')
  ];
  const seen = new Set();
  for (const board of boards) {
    const p = clues(board, 5), marks = blank(5);
    for (let k = 0; k < 25; k++) {
      const step = hint(p, Object.freeze(marks.slice()));
      if (!step) break;
      verifyTip(p, marks, step);
      seen.add(step.axis);
      seen.add(step.value);
      marks[step.index] = step.value;
    }
    same(marks, solve(p).forced);
    assert.equal(hint(p, marks), null);
  }
  for (const v of ['row', 'col', 1, -1]) assert.ok(seen.has(v));
});

test('冲突、放不下的段和互相矛盾的提示都判无解', () => {
  const empty = clues(blank(5), 5);
  const marks = blank(5);
  marks[7] = 1;
  assert.equal(solve(empty, marks).status, 'none');
  assert.equal(hint(empty, marks), null);
  assert.ok(!complete(empty, marks));
  assert.ok(complete(empty, blank(5)));
  for (const line of [[3, 3], [5], [6], [Number.MAX_SAFE_INTEGER]]) {
    const p = clues(blank(5), 5);
    p.rows[1] = line;
    assert.equal(solve(p).status, 'none');
    assert.equal(hint(p), null);
  }
  // 行列各有六格，单看每条线都能放下。凑在一起却没有解。
  const impossible = {n:4, rows:[[2],[2],[1],[1]], cols:[[2],[1],[1],[2]]};
  assert.equal(solve(impossible, undefined, {maxNodes:1}).status, 'limit');
  assert.equal(solve(impossible).status, 'none');
});

test('15×15 边界、长段、八个单格段与空行', () => {
  const n = 15;
  for (const answer of [blank(n), blank(n).fill(1), blank(n).map((_, i) => i % 2)]) {
    const p = clues(answer, n);
    same(p, reference(answer, n));
    const r = solve(p);
    same(r.solutions, [answer]);
    assert.ok(r.logical && complete(p, r.solutions[0]));
    assert.equal(hint(p, r.forced), null);
  }
  const many = clues(blank(n).map((_, i) => +(i % (n + 1) === 0)), n);
  assert.equal(solve(many).status, 'multiple');
});

test('拒绝错误尺寸、缺失元素、非法颜色、非法提示与错误预算，输入保持不变', () => {
  const p = clues([1,0,0,1], 2);
  const old = structuredClone(p);
  for (const size of [0, -1, 16, 1.5, '5', NaN]) assert.throws(() => clues([], size));
  for (const grid of [null, [1], [0,0,0,-1], Array(4)]) assert.throws(() => clues(grid, 2));
  for (const cells of [[1], [0,0,0,2], [0,0,0,true], Array(4)]) {
    for (const fn of [solve, hint, complete]) assert.throws(() => fn(p, cells));
  }
  for (const rows of [[], [[0],[]], [[1.5],[]], [1,[]], Array(2)]) {
    assert.throws(() => solve({...p, rows}));
  }
  for (const maxNodes of [-1, 1.5, Infinity, '2']) assert.throws(() => solve(p, undefined, {maxNodes}));
  solve(p);
  hint(p);
  same(p, old);
});
