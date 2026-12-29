'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const source=page.match(/<script id="recipe">([\s\S]*?)<\/script>/)?.[1];
assert.ok(source,'单文件应用缺少配方模块');
const R=vm.runInNewContext(source+'\nRecipe');
const controls={exposure:.29,contrast:10,highlights:-12,shadows:34,whites:8,blacks:-21,
  temp:0,tint:15,vibrance:3,saturation:5,fade:0,vignette:7,grain:31};
const state={p:controls,style:4,mix:69};
const text=R.encode(state);
const plain=o=>JSON.parse(JSON.stringify(o));
const alter=change=>{const v=JSON.parse(text);change(v);return JSON.stringify(v)};
test('配方为可读 JSON，所有风格、强度边界、曝光步长及 BOM 均可还原',()=>{
  const header={format:'daybay-recipe',version:1};
  assert.deepEqual(JSON.parse(text),{...header,...state});
  assert.deepEqual(plain(R.decode('\ufeff'+text)),state);
  for(let n=-300;n<=300;n++){
    const s={style:(n+300)%8,mix:n%2?0:100,p:{...controls,exposure:n/100}};
    const t=R.encode(s);
    assert.deepEqual(plain(R.decode(t)),s);
    assert.equal(R.encode(R.decode(t)),t);
  }
});
test('仅序列化全局参数，排除照片、文件名、裁剪、局部范围和未知字段',()=>{
  const extra={...state,photo:'sample.jpg',fileName:'sample.jpg',turn:1,flip:true,masks:[{ev:1}],rect:{x:.3},
    p:{...controls,extra:'private',toJSON:()=>({photo:'private'})}};
  extra.self=extra;
  assert.equal(R.encode(extra),text);
  const v=R.decode(text);v.p.exposure=1;
  assert.equal(R.decode(text).p.exposure,.29);
});
test('空文件、非法 JSON、别的应用、未知版本、键缺失、额外键及重复键都会被拒绝',()=>{
  for(const v of [false,null,[],{},undefined,'',' \r\n','\ufeff','{','{}','[]','null','"\\""',text+text]){
    assert.throws(()=>R.decode(v),/配方|JSON/);
  }
  for(const change of [
    v=>v.format='other',v=>v.version='1',v=>v.version=2,v=>delete v.mix,v=>v.filename='x',
    v=>v.p=null,v=>v.p=[],v=>delete v.p.tint,v=>v.p.ev=1,v=>v.p.constructor='x'
  ])assert.throws(()=>R.decode(alter(change)),/配方/);
  assert.throws(()=>R.decode(text.replace('"version"', '"__proto__":{"test":1},"version"')),/字段/);
  assert.throws(()=>R.decode(text.replace('"mix"', '"mix":10,"mix"')),/重复/);
  assert.throws(()=>R.decode(text.replace('"fade"', '"\\u0066ade":10,"fade"')),/重复/);
});
test('每个参数的边界和小数精度按编辑器滑杆校验',()=>{
  for(const k of Object.keys(controls)){
    const low=k==='exposure'?-3:['fade','vignette','grain'].includes(k)?0:-100;
    const high=k==='exposure'?3:100;
    for(const n of [low,high]){
      assert.equal(R.decode(alter(v=>v.p[k]=n)).p[k],n);
    }
    for(const n of [low-1,high+1,.001,'1',true,null,[],{}]){
      assert.throws(()=>R.decode(alter(v=>v.p[k]=n)),/须|小数/);
    }
  }
  for(const k of ['style','mix']){
    for(const n of [-1,k==='style'?8:101,'0',false,null,.5]){
      assert.throws(()=>R.decode(alter(v=>v[k]=n)),/风格/);
    }
  }
  for(const n of [NaN,Infinity,-Infinity])assert.throws(()=>R.encode({...state,p:{...controls,temp:n}}),/色温/);
  for(const token of ['NaN','Infinity','1e3000','1e-3000','0.100000000000000001']){
    assert.throws(()=>R.decode(text.replace('0.29',token)),/曝光|JSON/);
  }
});
test('配方字节上限包含 UTF-8 BOM，允许恰好 4 KiB',()=>{
  assert.equal(R.maxBytes,4096);
  const limit='\ufeff'+text.padEnd(R.maxBytes-3);
  assert.equal(Buffer.byteLength(limit),R.maxBytes);
  assert.deepEqual(plain(R.decode(limit)),state);
  assert.throws(()=>R.decode(limit+' '),/4 KiB/);
  assert.throws(()=>R.decode(text.padEnd(R.maxBytes+1)),/4 KiB/);
});
