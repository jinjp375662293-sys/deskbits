'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const code=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const {plan,imageType}=Function(code+'\nreturn {plan,imageType}')();
const row=(cut=0,w=720,h=460)=>({cut,w,h});
const three=[row(),row(80),row(80)];

test('示例裁顶只影响后两张，接缝无空行',()=>{
  assert.equal(plan([row(),row(),row()],720).height,1380);
  assert.deepEqual(plan(three,720),{
    width:720,height:1220,saved:160,
    parts:[{y:0,height:460},{y:460,height:380},{y:840,height:380}]
  });
});
test('不同宽度按原图先裁后缩放，单张分别取整',()=>{
  assert.equal(plan(three,360).height,610);
  assert.deepEqual(plan([row(1,2,4),row(5,3,6),row(199,400,200)],3).parts,
    [{y:0,height:5},{y:5,height:1},{y:6,height:1}]);
});
test('首张可裁顶，裁切跟随图片，重复图片允许保留',()=>{
  const a=row(4), b=row(3);
  assert.deepEqual(plan([b,a,b],720).parts.map(p=>p.y),[0,457,913]);
  assert.equal(a.cut,4);
});
test('阻止空列表、超量与错误图片尺寸',()=>{
  assert.throws(()=>plan([],1),/添加/);
  assert.throws(()=>plan(Array(21).fill(row()),1),/20/);
  assert.equal(plan(Array(20).fill(row()),1).height,20);
  for (const n of [-1,0,NaN,Infinity,0.5])
    assert.throws(()=>plan([row(0,n)],1),/原图/);
});
test('裁切值必须是非负整数，至少保留一行',()=>{
  for (const n of [null,'',-1,1.5,NaN,Infinity,460,999])
    assert.throws(()=>plan([row(),row(n)],720),/第 2 张/);
  assert.equal(plan([row(459)],720).height,1);
});
test('宽度的有效区间为 1 至 4096',()=>{
  for (const n of [0,2.5,-100,4097,NaN,'10'])
    assert.throws(()=>plan(three,n),/宽度/);
  assert.equal(plan([row()],4096).width,4096);
});
test('原图合计像素数、导出高度与总像素分别设限',()=>{
  assert.equal(plan([row(0,8000,4000)],1600).height,800);
  assert.throws(()=>plan([row(0,8000,4000),row()],100),/3200/);
  assert.equal(plan([row(0,1,16384)],1).height,16384);
  assert.throws(()=>plan([row(0,1,16385)],1),/长图/);
  assert.equal(plan([row(0,8,8)],4000).height,4000);
  assert.throws(()=>plan([row(0,8,8)],4001),/长图/);
});
test('按文件签名筛选常见图片，拒绝伪装和不完整签名',()=>{
  assert.equal(imageType(Buffer.from('89504e470d0a1a0a','hex')),'image/png');
  assert.equal(imageType(Buffer.from('ffd8ffe1','hex')),'image/jpeg');
  assert.equal(imageType(Buffer.from('RIFF1234WEBP')),'image/webp');
  for (const s of ['RIFF1234WAVE','<svg>','PNG','GIF89a',''])
    assert.equal(imageType(Buffer.from(s)),null);
});
