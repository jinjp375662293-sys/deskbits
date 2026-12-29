'use strict';
// 在离线 Chrome 里同时操作触屏、鼠标和键盘。所有照片均为内置样片或合成色块。
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');

async function test(p){
  const session=await p.context().newCDPSession(p);
  const text=id=>p.innerText('#'+id),click=id=>p.click('#'+id),key=k=>p.keyboard.press(k);
  const input=id=>p.inputValue('#'+id);
  const tool=name=>p.click('button[data-view="'+name+'"]');
  const settle=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
  async function point(selector,u=.5,v=.5){
    const r=await p.locator(selector).boundingBox();
    assert(r,selector+' 应可见');
    return [r.x+r.width*u,r.y+r.height*v];
  }
  async function hold(...args){
    await p.mouse.move(...await point(...args));
    await p.mouse.down();
  }
  // 用浏览器实际分发的触屏事件保持触点，同时允许独立的鼠标或键盘操作。
  async function touch(type,selector,...args){
    const [x,y]=selector?await point(selector,...args):[0,0];
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:selector?[{x,y,id:1}]:[]});
    await settle();
  }
  async function gray(w,h){
    const data=await p.evaluate(([w,h])=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const g=c.getContext('2d');g.fillStyle='#606060';g.fillRect(0,0,w,h);
      return c.toDataURL('image/png').split(',')[1];
    },[w,h]);
    return {name:w+'x'+h+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};
  }
  const loaded=file=>p.waitForFunction(name=>document.getElementById('filename').textContent===name,file.name);
  const center=()=>p.locator('#lightCenter').evaluate(el=>parseFloat(el.style.left));
  async function guard(){
    assert(!await p.isVisible('#download'),'仍在调整照片时不应打开导出框');
    assert(await p.isVisible('#toast'),'应提示用户结束拖动');
    assert.match(await text('toast'),/松开/);
  }

  await p.goto(pathToFileURL(join(__dirname,'index.html')).href);
  await p.waitForSelector('#export:enabled');
  await click('tryLight');await click('tryEdit');await click('localHide');
  assert(!await p.isVisible('#lightCenter'));
  await click('compare');await click('tryEdit');
  assert(await p.isVisible('#lightCenter'));assert(await p.locator('#lightCenter').evaluate(el=>el===document.activeElement));
  console.log('示范退出对比时恢复控制点和键盘焦点通过');
  await p.reload();await p.waitForSelector('#export:enabled');
  await p.locator('.look').filter({hasText:'海盐'}).click();
  await hold('#exposure',.70);
  const ev=await input('exposure');assert(+ev>0);
  await key('Control+s');await guard();
  await key('Control+z');await p.mouse.up();
  assert.equal(await text('styleName'),'海盐');assert.equal(await input('exposure'),'0');
  await key('Control+y');assert.equal(await input('exposure'),ev);
  await key('Control+z');await key('Control+z');assert.equal(await text('styleName'),'原色');
  console.log('曝光拖动中导出拦截、撤销、重做均通过');

  await tool('crop');
  const full=await text('cropSize');
  await touch('touchStart','.crop-rect',.99,.99);
  await touch('touchMove','#frame',.70,.80);
  assert.notEqual(await text('cropSize'),full);
  await click('uncrop');
  await touch('touchMove','#frame',.68,.80);await touch('touchEnd');
  assert.equal(await text('cropSize'),full,'旧手势覆盖了已经还原的裁剪');
  await p.locator('#ratios').getByText('4:5',{exact:true}).click();
  await p.click('[data-act=right]');
  assert.equal(await p.innerText('#ratios [aria-pressed=true]'),'5:4');
  await click('cancelCrop');
  console.log('触屏拖动期间鼠标还原裁剪、旋转后比例状态通过');

  await tool('local');await click('addSpot');
  const initial=await input('localEv');
  await hold('#localEv',.83);
  const adjusted=await input('localEv');assert.notEqual(adjusted,initial);
  await key('Control+z');await p.mouse.up();
  assert.equal(await text('localCount'),'1 / 6');assert.equal(await input('localEv'),initial);
  await key('Control+y');assert.equal(await input('localEv'),adjusted);
  const radius=await text('localRadiusVal');
  await hold('#lightEdge');await p.mouse.move(...await point('#frame',1.05,.5));
  assert(!await p.isVisible('#lightEdge'));assert.notEqual(await text('localRadiusVal'),radius);
  await key('Escape');await p.mouse.up();
  assert.equal(await text('localRadiusVal'),radius);assert(await p.isVisible('#lightEdge'));
  await key('Control+z');assert.equal(await input('localEv'),initial,'取消操作不应新增历史记录');
  await touch('touchStart','#lightCenter');await touch('touchMove','#frame',.64,.58);
  const moved=await center();assert(Math.abs(moved-64)<.1);
  await tool('adjust');
  await touch('touchMove','#frame',.78,.58);await touch('touchEnd');
  await tool('local');assert.equal(await center(),moved,'离开工具后旧手势仍在修改蒙版');
  await key('Control+z');assert.equal(await center(),50);
  await key('Control+z');assert.equal(await text('localCount'),'0 / 6');
  console.log('局部滑杆历史、白点越界 Esc 还原、拖动中切换工具通过');

  const small=await gray(1200,800),large=await gray(3900,2800);
  await p.setInputFiles('#file',small);await loaded(small);
  await tool('crop');await p.locator('#ratios').getByText('4:5',{exact:true}).click();
  await click('applyCrop');assert.equal(await text('size'),'640 × 800');
  await tool('local');await click('addSpot');
  await hold('#lightCenter');await p.mouse.move(...await point('#frame',1.05,.5));await p.mouse.up();
  assert.equal(await center(),100);assert(await p.isVisible('#lightCenter'),'边缘绿点因浮点误差消失');
  await p.setInputFiles('#file',{name:'broken.png',mimeType:'image/png',buffer:small.buffer.subarray(0,19)});
  await p.waitForSelector('#toast.error:visible');
  await p.setInputFiles('#file',large);await p.click('#confirm [value=no]');
  await p.waitForSelector('#export:enabled');
  assert.equal(await text('filename'),small.name);assert.equal(await text('size'),'640 × 800');
  assert.equal(await center(),100);await key('Control+z');assert.equal(await center(),50);
  await p.setInputFiles('#file',large);await p.click('#confirm [value=yes]');await loaded(large);
  assert(await p.isDisabled('#undo'));assert(await p.isDisabled('#redo'));
  console.log('边界绿点、坏文件恢复、取消替换、确认替换与历史隔离通过');

  // 原缺陷发生在保存分块之间。拖着左侧圆形时点击导出，继续向右拖。
  // 合法流程须先拒绝导出，松手后重试，成片只能在右侧出现完整亮圆。
  await tool('local');await click('addSpot');await p.fill('#localFeather','0');
  await touch('touchStart','#lightCenter');await touch('touchMove','#frame',.23,.5);
  assert(Math.abs(await center()-23)<.1);
  await p.setInputFiles('#file',small);await settle();
  assert(!await p.isVisible('#confirm'));assert.equal(await text('filename'),large.name);
  assert.match(await text('toast'),/松开/);
  await click('export');await guard();
  await touch('touchMove','#frame',.77,.5);await touch('touchEnd');
  assert(Math.abs(await center()-77)<.1);
  await click('export');await p.selectOption('#format','image/png');await p.selectOption('#scale','0');
  const [download]=await Promise.all([p.waitForEvent('download'),click('save')]);
  const range=await p.evaluate(async data=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    if(c.width!==3900||c.height!==2800)throw Error('成片尺寸错误');
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
    const column=x=>g.getImageData(Math.round(x*c.width),0,1,c.height).data;
    const l=column(.23),r=column(.77);let start=-1,end=-1,count=0;
    for(let y=0;y<c.height;y++){
      const i=y*4;
      if(l[i]!==96||l[i+3]!==255||r[i+3]!==255)throw Error('左侧旧光斑残留或透明，行 '+y);
      if(r[i]>96){if(start<0)start=y;end=y;count++}
    }
    return [start,end,count];
  },readFileSync(await download.path()).toString('base64'));
  const [start,end,count]=range;
  assert(Math.abs(start-616)<=1&&Math.abs(end-2183)<=1&&count===end-start+1,'光斑被分块截断 '+range);
  console.log('跨输入方式并发导出已拦截，重开 PNG 核对 2800 行，亮圆只在右侧且连续',range);
}

(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  try{
    const p=await b.newPage({offline:true,serviceWorkers:'block',locale:'zh-CN',hasTouch:true,
      viewport:{width:1280,height:820}});
    p.setDefaultTimeout(12000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('意外联网请求')});
    await test(p);
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
