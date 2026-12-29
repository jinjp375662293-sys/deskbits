'use strict';
// Node.js 22+。运行 node --test print.test.cjs，直接读取发布版里的排版代码。
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {crc32} = require('node:zlib');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const source = html.match(/\/\* BEGIN print \*\/([\s\S]*?)\/\* END print \*\//);
assert.ok(source, '需要同目录的完整折一册 index.html');
const print = vm.runInNewContext(source[1] + '\nFoldPrint', {Blob});
const pages = Array.from({length: 8}, (_, i) => ({width: 877, height: 1240, n: i + 1}));

// 记录每张书页在纸上的真实四角，不能只检查页码数组。
function draw(width, height, marks) {
  const faces = {}, strokes = [], circles = [];
  let matrix, lines, dash, saves = 0;
  const context = {
    save() { saves++; },
    restore() { saves--; },
    fillRect() {}, fill() {},
    setTransform(...args) { matrix = args; },
    drawImage({n}, x, y, w, h) {
      const [a, b, c, d, e, f] = matrix;
      const at = (u, v) => [a*u + c*v + e, b*u + d*v + f];
      faces[n] = {
        tl: at(x,y), tr: at(x+w,y), bl: at(x,y+h), br: at(x+w,y+h)
      };
    },
    beginPath() { lines = []; },
    moveTo(x, y) { lines.push([x,y]); },
    lineTo(x, y) { lines.at(-1).push(x,y); },
    arc(x, y) { circles.push([x,y]); },
    setLineDash(pattern) { dash = pattern.length > 0; },
    stroke() {
      if (lines.length) {
        assert.deepEqual(matrix, [1,0,0,1,0,0]);
        strokes.push({dash, lines});
      }
    }
  };
  const canvas = {width, height, getContext: () => context};
  assert.equal(print.compose(canvas, pages, marks), canvas);
  assert.equal(saves, 0);
  return {faces, strokes, circles};
}

test('八页折书的书脊、外沿与两个纸桥相接，正反页不会镜像', () => {
  const {faces: f} = draw(3508, 2480, 'none');
  assert.deepEqual(f[1].br, [3508,2480]);
  assert.deepEqual(f[1].tl, [2631,1240]);
  for (let n=1; n<=8; n++) {
    const {tl,tr,bl,br} = f[n];
    const direction = n>=2 && n<=5 ? -1 : 1;
    assert.deepEqual(tr, [tl[0] + direction*877, tl[1]]);
    assert.deepEqual(bl, [tl[0], tl[1] + direction*1240]);
    assert.deepEqual(br, [tr[0],bl[1]]);
  }
  // 阅读时同一跨页沿书脊相接。封底和封面也必须背靠同一条折线。
  for (const [l,r] of [[2,3],[4,5],[6,7],[8,1]]) {
    assert.deepEqual(f[l].tr, f[r].tl);
    assert.deepEqual(f[l].br, f[r].bl);
  }
  // 第三、四页及第七、八页由外沿相连。第一、二页及第五、六页书头相接。
  for (const [l,r] of [[3,4],[7,8]]) {
    assert.deepEqual(f[l].tr, f[r].tl);
    assert.deepEqual(f[l].br, f[r].bl);
  }
  for (const [a,b] of [[1,2],[5,6]]) {
    assert.deepEqual(f[a].tr, f[b].tl);
    assert.deepEqual(f[a].tl, f[b].tr);
  }
});

test('奇数宽高的预览中，每行每列相邻边界无重叠、无缝隙', () => {
  for (const [w,h] of [[321,227],[853,603],[1190,841],[3508,2480]]) {
    const {faces} = draw(w,h,'none');
    const areas = Object.values(faces).map(({tl,br}) => [
      Math.min(tl[0],br[0]), Math.min(tl[1],br[1]),
      Math.max(tl[0],br[0]), Math.max(tl[1],br[1])
    ]).sort((a,b) => a[1]-b[1] || a[0]-b[0]);
    assert.equal(areas.length, 8);
    for (let i=0; i<8; i++) {
      const col=i%4, row=Math.floor(i/4);
      assert.deepEqual(areas[i], [Math.round(w*col/4),Math.round(h*row/2),
        Math.round(w*(col+1)/4),Math.round(h*(row+1)/2)]);
    }
  }
});

test('只剪正中 148.5 毫米。全标记有五段虚线，只切线和净图不留折痕', () => {
  for (const mode of ['full','cut','none']) {
    const {circles, strokes} = draw(2970,2100,mode);
    const cut = strokes.filter(s => !s.dash);
    const fold = strokes.filter(s => s.dash);
    assert.deepEqual(circles, mode==='none' ? [] : [[742.5,1050],[2227.5,1050]]);
    assert.equal(cut.length>0, mode!=='none');
    assert.equal(fold.length>0, mode==='full');
    for (const s of cut) assert.deepEqual(s.lines, [[742.5,1050,2227.5,1050]]);
    for (const s of fold) assert.deepEqual(s.lines, [
      [742.5,0,742.5,2100],[1485,0,1485,2100],[2227.5,0,2227.5,2100],
      [0,1050,742.5,1050],[2227.5,1050,2970,1050]
    ]);
  }
});

test('缺页、空画布、错误模式及编码失败都有可恢复提示', async () => {
  const output = {width:3508, height:2480, toBlob: cb=>cb(null)};
  assert.throws(() => print.compose(output, pages.slice(1)), /八个页面/);
  assert.throws(() => print.compose(output, Array(8)), /八个页面/);
  assert.throws(() => print.compose(output, [...pages.slice(1),output]), /八个页面/);
  assert.throws(() => print.compose(output, pages, 'other'), /折线样式/);
  await assert.rejects(print.pdf(output), /重试/);
  await assert.rejects(print.png(output), /重试/);
});

test('PDF 的单页横向 A4 尺寸、二进制图像流和交叉引用偏移正确', async () => {
  // 模拟浏览器编码器返回的二进制流，包含高位字节和换行符。
  const payload = Buffer.from([255,216,0,31,245,13,10,255,217]);
  const blob = await print.pdf({width:3508, height:2480, toBlob(cb, type, quality) {
    assert.equal(type,'image/jpeg');
    assert.ok(quality >= .97);
    cb(new Blob([payload],{type}));
  }});
  assert.equal(blob.type, 'application/pdf');
  const bytes = Buffer.from(await blob.arrayBuffer());
  const text = bytes.toString('latin1');
  const start = Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  const xref = text.slice(start).split('\n');
  assert.equal(xref[0],'xref');
  assert.equal(xref[1],'0 6');
  for (let i=1; i<=5; i++) {
    const offset = Number(xref[i+2].slice(0,10));
    assert.equal(text.slice(offset, offset+7),i + ' 0 obj');
  }
  assert.match(text, /\/Count 1 /);
  assert.match(text, /\/Duplex \/Simplex/);
  const [,w,h] = text.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  assert.ok(Math.abs(Number(w)*25.4/72 - 297)<0.00001);
  assert.ok(Math.abs(Number(h)*25.4/72 - 210)<0.00001);
  assert.ok(text.includes(w+' 0 0 '+h+' 0 0 cm\n/Sheet Do'));
  assert.match(text, /\/Width 3508 \/Height 2480 /);
  const streams = [...text.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)];
  assert.equal(streams.length, 2);
  assert.equal(Number(streams[0][1]), payload.length);
  assert.deepEqual(Buffer.from(streams[0][2],'latin1'), payload);
  assert.equal(Number(streams[1][1]), streams[1][2].length);
});

test('无损 PDF 分带压缩正确处理末行，保留全部 RGB，没有透明通道', async () => {
  const api=vm.runInNewContext(source[1]+'\nFoldPrint',{Blob,CompressionStream,Response,ReadableStream});
  const width=31,height=129,called=[];
  const rgb=Buffer.alloc(width*height*3);
  for(let i=0;i<rgb.length;i++)rgb[i]=(i*7+Math.floor(i/3))%256;
  const ctx={getImageData(x,y,w,h){
    called.push([x,y,w,h]);
    const data=new Uint8ClampedArray(w*h*4);
    for(let i=0;i<w*h;i++){
      const j=3*(y*w+i);
      data.set([rgb[j],rgb[j+1],rgb[j+2],255],i*4);
    }
    return {data};
  }};
  const file=await api.pdf({width,height,getContext:()=>ctx},true);
  assert.deepEqual(called,[[0,0,width,64],[0,64,width,64],[0,128,width,1]]);
  const pdf=Buffer.from(await file.arrayBuffer());
  const entry=pdf.toString('latin1').match(/\/FlateDecode \/Length (\d+) >>\nstream\n/);
  assert(entry);
  const start=entry.index+entry[0].length;
  assert.deepEqual(require('node:zlib').inflateSync(pdf.subarray(start,start+Number(entry[1]))),rgb);
});

test('阅读版八页正序排列，独立的图像和内容流可定位，内存逐页释放', async () => {
  const pages=[];
  const pdf=await print.reading(n=>{
    if(n)assert.equal(pages[n-1].width,1);
    const page={width:877,height:1240,toBlob(cb,type){
      cb(new Blob([Buffer.from([255,216,8,n+1,255,217])],{type}));
    }};
    pages.push(page);return {page,lossless:false};
  });
  assert.equal(pages.length,8);assert(pages.every(p=>p.width===1&&p.height===1));
  const text=Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  const xref=Number(text.match(/startxref\n(\d+)\n%%EOF/)[1]);
  const entries=text.slice(xref).split('\n');
  assert.equal(entries[1],'0 27');
  assert(text.includes('/Count 8 /Kids [3 0 R 6 0 R 9 0 R 12 0 R 15 0 R 18 0 R 21 0 R 24 0 R]'));
  const obj=i=>{
    const offset=Number(entries[i+2].slice(0,10));
    assert.equal(text.slice(offset,offset+String(i).length+6),i+' 0 obj');
    return text.slice(offset,text.indexOf('endobj',offset));
  };
  for(let i=0;i<8;i++){
    const pos=3+i*3,page=obj(pos),img=obj(pos+1),draw=obj(pos+2);
    assert(page.includes('/Sheet '+(pos+1)+' 0 R'));assert(page.includes('/Contents '+(pos+2)+' 0 R'));
    const [,w,h]=page.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
    assert(Math.abs(Number(w)*25.4/72-74.25)<1e-5);
    assert(Math.abs(Number(h)*25.4/72-105)<1e-5);
    assert(img.includes('/Width 877 /Height 1240'));
    assert.equal(img.charCodeAt(img.indexOf('stream\n')+10),i+1);
    assert(draw.includes(w+' 0 0 '+h+' 0 0 cm\n/Sheet Do'));
  }
});

test('PNG 有无旧密度块都只写一个 300 dpi 标记，不改动已有像素数据', async () => {
  const signature = Buffer.from('89504e470d0a1a0a','hex');
  function chunk(name, data) {
    const b = Buffer.alloc(12+data.length);
    b.writeUInt32BE(data.length);
    b.write(name,4);
    data.copy(b,8);
    b.writeUInt32BE(crc32(b.subarray(4,-4)), b.length-4);
    return b;
  }
  const start = Buffer.concat([signature, chunk('IHDR',Buffer.from('00000001000000010802000000','hex'))]);
  const end = Buffer.concat([chunk('IDAT',Buffer.from('789c63606060000000040001','hex')),chunk('IEND',Buffer.alloc(0))]);
  const expected = chunk('pHYs',Buffer.from('00002e2300002e2301','hex'));
  const old = chunk('pHYs',Buffer.from('00000ec400000ec401','hex'));
  const bitmap = parts => ({toBlob: (cb,type) => cb(new Blob(parts,{type}))});
  for (const parts of [[start,end],[start,old,end]]) {
    const blob = await print.png(bitmap(parts));
    assert.equal(blob.type,'image/png');
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()),Buffer.concat([start,expected,end]));
  }
  await assert.rejects(print.png(bitmap([start,end.subarray(0,9)])), /不完整/);
});
