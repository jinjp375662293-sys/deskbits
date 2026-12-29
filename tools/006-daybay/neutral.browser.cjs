'use strict';
// 在独立离线 Chrome 中用合成色卡测试吸管。无需真实照片或联网。
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {join}=require('node:path');
const url=pathToFileURL(join(__dirname,'index.html')).href;
const settle=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
const active=p=>p.getAttribute('#neutral','aria-pressed').then(v=>v==='true');
const sliders=async p=>[+await p.inputValue('#temp'),+await p.inputValue('#tint')];

async function open(b,mobile,errors){
  const p=await b.newPage({offline:true,serviceWorkers:'block',locale:'zh-CN',hasTouch:mobile,isMobile:mobile,
    viewport:mobile?{width:390,height:844}:{width:1280,height:820}});
  p.setDefaultTimeout(6500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('出现外部请求')});
  await p.goto(url);await p.waitForSelector('#export:enabled');
  const data=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=400;c.height=300;
    const g=c.getContext('2d');
    // 左上纯黑，右上纯白，左下全透明，右下偏暖灰卡。
    g.fillStyle='#000';g.fillRect(0,0,200,150);
    g.fillStyle='#fff';g.fillRect(200,0,200,150);
    g.fillStyle='rgb(170,160,138)';g.fillRect(200,150,200,150);
    return c.toDataURL('image/png').split(',')[1];
  });
  await p.setInputFiles('#file',{name:'偏暖灰卡.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await p.waitForFunction(()=>document.querySelector('#size').textContent==='400 × 300');
  await settle(p);
  return p;
}
async function pixel(p,x,y,png=null){
  await settle(p);
  return p.evaluate(async({x,y,png})=>{
    let c=document.querySelector('#after');
    if(png){
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
      c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      c.getContext('2d').drawImage(img,0,0);
    }
    return [...c.getContext('2d').getImageData(Math.floor(c.width*x),Math.floor(c.height*y),1,1).data];
  },{x,y,png});
}
function neutral([r,g,b,a]){
  assert.equal(a,255);
  assert(Math.max(r,g,b)-Math.min(r,g,b)<=2,'灰卡仍有偏色 '+[r,g,b]);
  assert(g>110&&g<215,'校正不应将灰卡推到纯白或纯黑');
}
async function at(p,x,y){
  const frame=await p.locator('#frame').boundingBox();
  return {x:frame.x+frame.width*x,y:frame.y+frame.height*y};
}
async function desktop(b,errors){
  const p=await open(b,false,errors);
  const original=[170,160,138,255];
  assert.deepEqual(await pixel(p,.75,.75),original);
  await p.click('#neutral');assert(await active(p));
  await p.keyboard.press('Escape');assert(!await active(p),'Esc 应退出取色');
  await p.click('#neutral');await p.click('#neutral');assert(!await active(p),'再次点吸管应取消');
  await p.click('#neutral');
  for(const [x,y,name] of [[.25,.25,'全黑'],[.75,.25,'全白'],[.25,.75,'透明']]){
    const pt=await at(p,x,y);await p.mouse.click(pt.x,pt.y);await settle(p);
    assert(await active(p),name+'区域应拒绝且允许重新取色');
    assert(!await p.isVisible('#loupe'));
    assert.deepEqual(await sliders(p),[0,0]);
    assert(await p.isDisabled('#undo'),'失败或取消时不应新增历史记录');
  }
  const start=await at(p,.25,.25),end=await at(p,.75,.75);
  await p.mouse.move(start.x,start.y);await p.mouse.down();
  await p.mouse.move(end.x,end.y,{steps:6});
  await p.waitForSelector('#loupe:visible');
  await p.mouse.up();await settle(p);
  assert(!await active(p));assert(!await p.isVisible('#loupe'));
  const corrected=await pixel(p,.75,.75);
  neutral(corrected);
  const balance=await sliders(p);assert(balance[0]<0&&balance[1]>0,'色温与色调应同时修正');
  await p.click('#undo');assert.deepEqual(await sliders(p),[0,0]);
  assert.deepEqual(await pixel(p,.75,.75),original);
  await p.click('#redo');assert.deepEqual(await pixel(p,.75,.75),corrected);

  // 叠加暖调风格和已有的手动设置，检查取样是否仍基于底片。
  await p.click('#reset');
  await p.locator('.look').filter({hasText:'琥珀'}).click();
  await p.fill('#mix','50');await p.fill('#temp','17');await p.fill('#tint','-14');
  const warm=await pixel(p,.75,.75);
  assert(warm[0]-warm[2]>20);
  await p.click('#neutral');const pt=await at(p,.75,.75);await p.mouse.click(pt.x,pt.y);
  neutral(await pixel(p,.75,.75));
  assert.equal(await p.inputValue('#mix'),'50');
  assert.equal(await p.locator('.look[aria-pressed=true]').innerText(),'琥珀');
  assert((await sliders(p))[0]<balance[0]-12,'保留风格时应抵消额外暖色温');
  await p.click('#undo');assert.deepEqual(await sliders(p),[17,-14]);
  assert.deepEqual(await pixel(p,.75,.75),warm);
  console.log('鼠标取消、无效色块重试、拖动放大镜、灰卡校正、风格补偿与历史恢复通过',corrected);
  await p.close();
}
async function mobile(b,errors){
  const p=await open(b,true,errors);
  await p.tap('button[data-view=crop]');await p.tap('[data-act=right]');await p.tap('#applyCrop');
  assert.equal(await p.innerText('#size'),'300 × 400');
  // 顺时针旋转后右下角的暖灰移到左下角，原来的左下透明区移到左上。
  assert.deepEqual(await pixel(p,.25,.75),[170,160,138,255]);
  await p.tap('#neutral');
  const session=await p.context().newCDPSession(p);
  const send=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const start=await at(p,.25,.25),end=await at(p,.25,.75);
  await p.touchscreen.tap(start.x,start.y);await settle(p);
  assert(await active(p));assert.deepEqual(await sliders(p),[0,0]);
  await send('touchStart',start);
  await p.waitForSelector('#loupe:visible');
  await p.waitForTimeout(550); // 模拟手指停留，避免长按误触浏览器菜单或提前应用
  assert(await p.isVisible('#loupe')&&await active(p),'手指停留期间放大镜应持续显示');
  await send('touchMove',end);await settle(p);
  const loupe=await p.locator('#loupe').boundingBox();
  assert(loupe&&loupe.x>=-1&&loupe.y>=-1&&loupe.x+loupe.width<=391&&loupe.y+loupe.height<=845,'放大镜应完整可见');
  await send('touchEnd');await settle(p);
  assert(!await active(p));assert(!await p.isVisible('#loupe'));
  const preview=await pixel(p,.25,.75);neutral(preview);
  await p.tap('#export');await p.selectOption('#format','image/png');
  const [download]=await Promise.all([p.waitForEvent('download'),p.tap('#save')]);
  const png=readFileSync(await download.path()).toString('base64');
  assert.deepEqual(await pixel(p,.25,.75,png),preview);
  assert.equal((await pixel(p,.25,.25,png))[3],0);
  await p.tap('#undo');assert.deepEqual(await pixel(p,.25,.75),[170,160,138,255]);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('触摸按住、旋转后定位、导出重新解码和透明度校验通过',preview);
  await p.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true}),errors=[];
  try{await desktop(browser,errors);await mobile(browser,errors);assert.deepEqual(errors,[])}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
