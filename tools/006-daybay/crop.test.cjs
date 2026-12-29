'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const page=path.join(__dirname,'index.html');
const source=fs.existsSync(page)
  ? fs.readFileSync(page,'utf8').match(/<script id="crop">([\s\S]*?)<\/script>/)?.[1]
  : fs.readFileSync(path.join(__dirname,'../crop.js'),'utf8');
assert.ok(source,'Missing crop script');
const Crop=vm.runInNewContext(source+'\nCrop');
const full={x:0,y:0,w:1,h:1};
function close(v,expected) {
  assert(Math.abs(v-expected)<1e-8, v+' != '+expected);
}
function check(r,W,H) {
  assert(r.w>0 && r.h>0 && r.x>=0 && r.y>=0 && r.x+r.w<=1+1e-12 && r.y+r.h<=1+1e-12);
  const p=Crop.pixels(r,W,H);
  assert(Object.values(p).every(Number.isInteger));
  assert(p.w>0 && p.h>0 && p.x>=0 && p.y>=0 && p.x+p.w<=W && p.y+p.h<=H);
  return p;
}
test('横幅转方形、竖幅转横幅，居中取景',()=>{
  const square=Crop.fit(full,1500,1000,1);
  assert.deepEqual({...check(square,1500,1000)},{x:250,y:0,w:1000,h:1000});
  const wide=Crop.fit(full,1000,1500,2);
  assert.deepEqual({...check(wide,1000,1500)},{x:0,y:500,w:1000,h:500});
});
test('自由裁剪保持选区，固定比例在边界处保留原内容',()=>{
  const edge={x:.8,y:.25,w:.2,h:.5};
  assert.deepEqual({...Crop.fit(edge,600,600,0)},edge);
  const square=Crop.fit(edge,600,600,1);
  assert.deepEqual({...check(square,600,600)},{x:300,y:150,w:300,h:300});
});
test('移动带小数的裁剪框不会改变导出尺寸',()=>{
  for(let i=0;i<100;i++) {
    const p=Crop.pixels({x:i/200,y:i/200,w:.30051,h:.30149},1000,1000);
    assert.equal(p.w,301);
    assert.equal(p.h,301);
  }
});
test('损坏的选区和极小图片至少保留一个像素',()=>{
  for(const bad of [null,{}, {x:-1,y:2,w:0,h:-1}, {x:NaN,y:Infinity,w:Infinity,h:NaN}]) {
    check(Crop.fit(bad,1,900,3/2),1,900);
    assert.deepEqual({...Crop.pixels(bad,1,1)},{x:0,y:0,w:1,h:1});
  }
});
test('5000 组尺寸、裁剪比例与边界均合法，反复同步无漂移',()=>{
  let seed=41027;
  const rand=()=> (seed= Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let i=0;i<5000;i++) {
    const W=Math.floor(rand()*12000)+1,H=Math.floor(rand()*12000)+1;
    const ratio=[0,1,3/2,4/5,9/16,16/9,2/3][i%7];
    const r=Crop.fit({x:rand(),y:rand(),w:rand(),h:rand()},W,H,ratio);
    check(r,W,H);
    if (ratio) close(r.w*W/(r.h*H),Math.max(1/H,Math.min(W,ratio)));
    const again=Crop.fit(r,W,H,ratio);
    for(const k of ['x','y','w','h']) close(again[k],r[k]);
  }
});
test('非对称像素边距在镜像与旋转时也精确交换',()=>{
 const start=Crop.fit(full,1536,1024,.8);
 const before=check(start,1536,1024);
 assert.deepEqual({...before},{x:358,y:0,w:819,h:1024});
 const mirror=Crop.transform(start,1536,1024,'mirror');
 assert.equal(check(mirror,1536,1024).x,359);
 let seed=54031;
 const rand=()=> (seed= Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
 for(let i=0;i<2500;i++){
   const W=1+Math.floor(rand()*16384),H=1+Math.floor(rand()*16384);
   const r=Crop.fit({x:rand(),y:rand(),w:rand(),h:rand()},W,H,[0,1,4/5,16/9,9/16][i%5]);
   const {x,y,w,h}=check(r,W,H);
   const flip=Crop.transform(r,W,H,'mirror');
   const right=Crop.transform(r,W,H,'right');
   const left=Crop.transform(r,W,H,'left');
   assert.deepEqual({...check(flip,W,H)},{x:W-x-w,y,w,h});
   assert.deepEqual({...check(right,H,W)},{x:H-y-h,y:x,w:h,h:w});
   assert.deepEqual({...check(left,H,W)},{x:y,y:W-x-w,w:h,h:w});
   assert.deepEqual({...check(Crop.transform(left,H,W,'right'),W,H)},{x,y,w,h});
 }
});
