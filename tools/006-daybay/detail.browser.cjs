'use strict';
// 在离线 Chrome 中对照原始纹理和实际下载的 PNG，逐通道核对原像素检视。
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {join}=require('node:path');

async function prepare(p){
  const source=await p.evaluateHandle(()=>{
    const c=document.createElement('canvas');c.width=2600;c.height=1760;
    const g=c.getContext('2d'),img=g.createImageData(c.width,c.height);
    for(let y=0,i=0;y<c.height;y++)for(let x=0;x<c.width;x++){
      img.data[i++]=(x*41+y*7)%256;
      img.data[i++]=(y*59+x*5)%256;
      img.data[i++]=(x^y)&1?223:32;
      img.data[i++]=255;
    }
    g.putImageData(img,0,0);return c;
  });
  const data=await source.evaluate(c=>c.toDataURL('image/png').split(',')[1]);
  await p.setInputFiles('#file',{name:'纹理.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await p.waitForFunction(()=>document.querySelector('#size').textContent==='2600 × 1760');
  await p.locator('.look').filter({hasText:'海盐'}).click();
  await p.locator('summary').filter({hasText:'质感'}).click();
  await p.fill('#grain','30');await p.fill('#vignette','40');
  await p.click('button[data-view=local]');await p.click('#addLine');await p.click('#addSpot');
  await p.click('button[data-view=crop]');await p.click('[data-act=right]');await p.click('[data-act=mirror]');
  await p.locator('#ratios').getByText('4:5',{exact:true}).click();await p.click('#applyCrop');
  assert.equal(await p.innerText('#size'),'1760 × 2200');
  // 右转和水平翻转合起来交换两轴，居中裁剪再从上下各去掉 200 行。
  const original=await source.evaluateHandle(c=>{
    const out=document.createElement('canvas');out.width=1760;out.height=2200;
    const ctx=out.getContext('2d',{willReadFrequently:true});
    ctx.setTransform(0,1,1,0,0,-200);ctx.drawImage(c,0,0);return out;
  });
  await p.click('#export');await p.selectOption('#format','image/png');await p.selectOption('#scale','0');
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#save')]);
  const edited=await p.evaluateHandle(async png=>{
    const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    c.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0);return c;
  },readFileSync(await file.path()).toString('base64'));
  return {original,edited};
}

async function check(p,refs,mode,prev=null){
  await p.waitForFunction(({mode,prev})=>{
    const c=document.querySelector('#detail');
    return c?.dataset.mode===mode&&c.getClientRects().length&&getComputedStyle(c).visibility==='visible'&&
      (!prev||+c.dataset.x!==prev.x||+c.dataset.y!==prev.y);
  },{mode,prev});
  return p.evaluate(ref=>{
    const c=document.querySelector('#detail'),x=+c.dataset.x,y=+c.dataset.y,w=c.width,h=c.height;
    const frame=document.querySelector('#frame').getBoundingClientRect(),r=c.getBoundingClientRect();
    const view=document.querySelector('#stage').getBoundingClientRect();
    if(frame.width!==1760||frame.height!==2200||ref.width!==1760||ref.height!==2200)throw Error('成片像素与画幅尺寸不符');
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x+w>ref.width||y+h>ref.height)throw Error('取样越界');
    if(r.width!==w||r.height!==h||Math.abs(r.x-frame.x-x)>.51||Math.abs(r.y-frame.y-y)>.51)throw Error('画面与取样坐标未对齐');
    if(r.left>view.left+1||r.top>view.top+1||r.right<view.right-1||r.bottom<view.bottom-1)throw Error('高清画面未覆盖视口');
    const a=c.getContext('2d').getImageData(0,0,w,h).data,b=ref.getContext('2d').getImageData(x,y,w,h).data;
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])throw Error('像素不符，通道序号 '+i+'，实际 '+a[i]+'，预期 '+b[i]);
    return {x,y};
  },refs[mode]);
}

(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true}),errors=[];
  try{
    const p=await b.newPage({offline:true,serviceWorkers:'block',viewport:{width:1280,height:820},locale:'zh-CN'});
    p.on('pageerror',err=>errors.push(err.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('出现外部请求')});
    p.setDefaultTimeout(15000);
    await p.goto(pathToFileURL(join(__dirname,'index.html')).href);await p.waitForSelector('#export:enabled');
    const refs=await prepare(p);
    await p.click('#nativeZoom');const initial=await check(p,refs,'edited');
    const s=await p.locator('#stage').boundingBox(),cx=s.x+s.width/2,cy=s.y+s.height/2;
    await p.mouse.move(cx+190,cy+105);await p.mouse.down();
    await p.mouse.move(cx-150,cy-95,{steps:6});await p.mouse.up();
    const moved=await check(p,refs,'edited',initial);
    assert(moved.x>initial.x&&moved.y>initial.y,'平移后取样方向错误');
    await p.hover('#peek');await p.mouse.down();
    assert.deepEqual(await check(p,refs,'original'),moved);
    await p.mouse.up();assert.deepEqual(await check(p,refs,'edited'),moved);
    await p.click('#fit');await p.waitForSelector('#detail',{state:'hidden'});
    assert.deepEqual(errors,[]);console.log('原像素检视、平移与按住看原色均通过，纹理及调色逐通道匹配');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
