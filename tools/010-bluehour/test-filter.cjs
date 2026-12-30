'use strict';
// node --test test-filter.cjs 直接运行公开页面中的算法，不使用网络、图像包或私有文件。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const source=html.match(/<script id="filter">([\s\S]*?)<\/script>/);
assert.ok(source,'页面缺少蓝调处理代码');
const context={};
vm.runInNewContext(source[1],context,{filename:'index.html#filter'});
const {apply,defaults,presets}=context.BlueHour;
const bytes=xs=>new Uint8ClampedArray(xs);
const run=(src,p,mask=false)=>apply(src,new Uint8ClampedArray(src.length),p,mask);
const pixel=(rgb,p,mask)=>Array.from(run(bytes([...rgb,255]),p,mask)).slice(0,3);
const gray=y=>[y,y,y];
const grid=bytes(Array.from({length:4096},(_,i)=>[
  (i>>8)*17, ((i>>4)&15)*17, (i&15)*17, i%256
]).flat());

test('四种预设互不相同，默认暮蓝把中性灰转成冷蓝',()=>{
  assert.deepEqual(Array.from(presets,p=>p.name),['暮蓝','潮汐','靛夜','灯火']);
  assert.equal(defaults,presets[0]);
  assert.equal(new Set(presets.map(p=>pixel(gray(128),p).join())).size,4);
  const [r,g,b]=pixel(gray(128));
  assert.ok(r<g && g<b && b-r>70);
  assert.deepEqual(run(grid),run(grid,presets[0]));
});

test('强度为零时逐字节还原，含透明像素以及遮罩模式',()=>{
  for(const p of presets)for(const mask of [false,true]) {
    assert.deepEqual(run(grid,{...p,strength:0},mask),grid);
  }
  const src=grid.slice();
  for(const mask of [false,true]) {
    const out=run(src,defaults,mask);
    for(let i=0;i<src.length;i+=4) {
      assert.equal(out[i+3],src[i+3]);
      if(!src[i+3])assert.deepEqual(out.slice(i,i+4),src.slice(i,i+4));
    }
  }
  assert.deepEqual(src,grid);
});

test('暖灯从 0 提到 100 逐步保留橙色，不改变同图的冷色和中性区域',()=>{
  const orange=[255,165,38];
  const cold=pixel(orange,{warmth:0});
  assert.ok(cold[0]<cold[2]);
  let last=Infinity;
  for(let warmth=0;warmth<=100;warmth+=10) {
    const rgb=pixel(orange,{warmth});
    const distance=rgb.reduce((sum,x,k)=>sum+Math.abs(x-orange[k]),0);
    assert.ok(distance<last);
    last=distance;
  }
  assert.equal(last,0);
  for(const rgb of [[50,109,196],[48,180,65],[77,38,12],[206,69,208],gray(202)]) {
    assert.deepEqual(pixel(rgb,{warmth:0}),pixel(rgb,{warmth:100}));
  }
});

test('琥珀遮罩与实际保暖选择一致，关掉保护后只显示灰度',()=>{
  for(const [rgb,warm] of [[[255,165,38],true],[[236,210,66],true],
    [[109,198,247],false],[[90,60,20],false],[gray(192),false]]) {
    const [r,g,b]=pixel(rgb,{warmth:100},true);
    assert.equal(r>g && g>b,warm);
    assert.equal(new Set(pixel(rgb,{warmth:0},true)).size,1);
    const normal=pixel(rgb,{warmth:100});
    assert.equal(normal.join()===rgb.join(),warm);
  }
});

test('暗部调整对阴影的影响大于高光，色调从青蓝移向靛蓝',()=>{
  const diff=y=>pixel(gray(y),{lift:50})[1]-pixel(gray(y),{lift:-50})[1];
  assert.ok(diff(64)>30 && diff(64)>4*diff(224));
  assert.equal(diff(255),0);
  const cyan=pixel(gray(128),{tone:0}), indigo=pixel(gray(128),{tone:100});
  assert.ok(cyan[1]>indigo[1] && cyan[0]<indigo[0] && cyan[2]<indigo[2]);
});

test('256 级灰阶在明暗和色调边界单调，保留层次',()=>{
  const src=bytes(Array.from({length:256},(_,i)=>[i,i,i,255]).flat());
  for(const lift of [-50,0,50])for(const tone of [0,25,50,75,100]) {
    const out=run(src,{strength:100,lift,tone});
    const levels=new Set();
    for(let i=0;i<out.length;i+=4) {
      levels.add(out.slice(i,i+3).join());
      if(i)for(let j=i;j<i+3;j++) {
        const delta=out[j]-out[j-4];
        assert.ok(delta>=0 && delta<=4);
      }
    }
    assert.ok(levels.size>=225);
  }
});

test('单次处理、分块处理和原地处理结果相同',()=>{
  for(const mask of [false,true]) {
    const out=run(grid,presets[2],mask);
    const chunked=new Uint8ClampedArray(grid.length);
    for(let i=0;i<grid.length;i+=652) {
      apply(grid.subarray(i,i+652),chunked.subarray(i,i+652),presets[2],mask);
    }
    assert.deepEqual(chunked,out);
    const inplace=grid.slice();
    apply(inplace,inplace,presets[2],mask);
    assert.deepEqual(inplace,out);
    const shifted=new Uint8ClampedArray(grid.length+4);
    shifted.set(grid);
    apply(shifted.subarray(0,grid.length),shifted.subarray(4),presets[2],mask);
    assert.deepEqual(shifted.subarray(4),out);
  }
});

test('拒绝残缺的像素和尺寸不一致的缓冲区，滑杆值超出边界时归一',()=>{
  assert.throws(()=>run(bytes([0,2,3])),/RGBA/);
  assert.throws(()=>apply(grid,bytes([0,0,0,255])),/RGBA/);
  assert.deepEqual(run(grid,{tone:109,warmth:-1,lift:98}),run(grid,{tone:100,warmth:0,lift:50}));
  assert.deepEqual(run(grid,{strength:NaN,lift:Infinity}),run(grid));
});
