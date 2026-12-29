'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');

// Use the production code and the pattern embedded in the downloadable file.
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const code=html.match(/<script id="engine">([\s\S]*?)<\/script>/);
assert.ok(code,'页面中缺少计算逻辑');
const {palette,letter,dimensions,nearest,quantize,inventory,detect}=
  Function(code[1]+'\nreturn {palette,letter,dimensions,nearest,quantize,inventory,detect}')();
const rgb=palette.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));

// Paint 4 x 4 samples per cell in row-major RGBA order.
function pixels(w,h,at) {
  const bytes=new Uint8ClampedArray(w*h*64);
  let offset=0;
  for(let y=0;y<4*h;y++) for(let x=0;x<4*w;x++) {
    const [r,g,b,a=255]=at(Math.floor(x/4),Math.floor(y/4),x%4,y%4);
    bytes.set([r,g,b,a],offset);
    offset+=4;
  }
  return bytes;
}

test('横图、竖图、方图等比取整，极窄的边至少保留一格',()=>{
  for(const [w,h,n,x,y] of [[480,480,24,24,24],[32,17,8,8,4],[16,9,8,8,5],
    [90,160,64,36,64],[16384,1,64,64,1],[1,16384,8,1,8],[6000,4000,30,30,20]]) {
    assert.deepEqual(dimensions(w,h,n),[x,y]);
    assert.deepEqual(dimensions(h,w,n),[y,x]);
  }
});
test('拒绝无效尺寸、超限格数和过大的原图',()=>{
  for(const args of [[0,1,24],[1,-1,24],[3.5,4,24],[1,1,7],[1,1,65],[1,1,8.1],
    [NaN,1,8],[1,1,'24'],[6001,4000,32],[16385,1,8],[1,16385,8]]) {
    assert.throws(()=>dimensions(...args));
  }
});
test('按文件头识别三种图片，截断的 PNG 与其他 RIFF 文件不会当成图片',()=>{
  for(const [hex,mime] of [['89504e470d0a1a0a','image/png'],['ffd8ffdb','image/jpeg'],
    ['524946460a00000057454250','image/webp']]) {
    assert.equal(detect(Buffer.from(hex,'hex')),mime);
  }
  for(const text of ['','GIF89a','RIFF....WAVE','RIFFWEBP','<svg>']) {
    assert.throws(()=>detect(Buffer.from(text)));
  }
  assert.throws(()=>detect(Buffer.from('89504e470d0a1a','hex')));
});
test('每种标准色可原样匹配，轻微偏色仍映射到正确编号',()=>{
  assert.equal(palette.length,24);
  rgb.forEach(([r,g,b],id)=>{
    assert.equal(nearest(r,g,b),id);
    assert.equal(nearest(Math.abs(r-1),g,Math.abs(b-2)),id);
    assert.equal(letter(id),'ABCDEFGHIJKLMNOPQRSTUVWX'[id]);
  });
});
test('平均透明度的 127/128 分界，完全透明的彩色像素不影响结果',()=>{
  const image=pixels(4,1,(x,y,i,j)=>{
    if(x<2) return [...rgb[2],127+x];
    return i+4*j < x+6 ? [...rgb[2],255] : [...rgb[0],0];
  });
  assert.deepEqual(quantize(image,4,1,false),[-1,2,-1,2]);
  assert.deepEqual(quantize(pixels(1,1,()=>[255,255,255,0]),1,1,true),[-1]);
});
test('只去掉与边沿四向连通的近白区域，保留斜角相邻的内部白格',()=>{
  const rows=['AAGAAAA','AAGGAAA','AAAAGAA','AAGAGAA','AAAAAAA'];
  const bytes=pixels(7,5,(x,y)=>rgb[rows[y][x]==='A'?0:6]);
  assert.equal(inventory(quantize(bytes,7,5,false)).total,35);
  const actual=quantize(bytes,7,5,true).map(c=>c<0?'.':letter(c)).join('');
  assert.equal(actual,['AA.AAAA','AA..AAA','AAAAGAA','AAGAGAA','AAAAAAA'].join(''));
  const edge=pixels(3,1,x=>[[245,246,255],[255,244,255],rgb[1]][x]);
  const clean=quantize(edge,3,1,true);
  assert.equal(clean[0],-1);
  assert.ok(clean[1]>=0);
  assert.equal(clean[2],1);
});
test('多种宽高及打乱的颜色均保持行列顺序，统计与原始序列一致',()=>{
  let seed=123456;
  for(const [w,h] of [[1,1],[1,64],[64,1],[7,13],[13,7],[24,24],[64,64]]) {
    const cells=Array.from({length:w*h},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed%25-1;
    });
    const bytes=pixels(w,h,(x,y)=>rgb[cells[y*w+x]]||[0,0,0,0]);
    const actual=quantize(bytes,w,h,false);
    assert.deepEqual(actual,cells);
    const counts=palette.map((_,id)=>cells.filter(c=>c===id).length);
    const total=cells.filter(c=>c>=0).length;
    assert.deepEqual(inventory(actual),{counts,total,empty:w*h-total,used:new Set(cells.filter(c=>c>=0)).size});
  }
});
test('无效取样与色号会报错，空白图纸用量为零',()=>{
  for(const args of [[new Uint8Array(63),1,1],[new Uint8Array(),0,0],[new Uint8Array(65*64),1,65]]) {
    assert.throws(()=>quantize(...args));
  }
  for(const bad of [-2,24,1.25,null,'0']) assert.throws(()=>inventory([0,bad]));
  const stats=inventory(Array(576).fill(-1));
  assert.deepEqual([stats.total,stats.empty,stats.used],[0,576,0]);
});
test('橘猫示例的实际图纸只用六色，擦去一格橘色后总数和 C 色同步减少',()=>{
  const rows=[...html.matchAll(/['"]([A-F.]{24})['"]/g)].map(m=>m[1]);
  assert.equal(rows.length,24);
  const image=pixels(24,24,(x,y)=>rgb[rows[y].charCodeAt(x)-65]||[0,0,0,0]);
  const cells=quantize(image,24,24,false);
  assert.equal(cells.map(c=>c===-1?'.':letter(c)).join(''),rows.join(''));
  const {counts,total,used,empty}=inventory(cells);
  assert.deepEqual(counts.slice(0,6),[176,65,122,12,13,54]);
  assert.deepEqual([total,used,empty],[442,6,134]);
  cells[cells.indexOf(2)]=-1;
  const edited=inventory(cells);
  assert.equal(edited.total,total-1);
  assert.equal(edited.counts[2],counts[2]-1);
});
