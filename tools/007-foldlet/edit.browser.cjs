'use strict';
// 书页复用同一编辑面板，撤销历史必须跟着正确的书和页走。
// Chrome 输入法与触摸模拟。所有操作只针对同目录下的离线样书。
const {chromium}=require('playwright-core');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const url=pathToFileURL(join(__dirname,'index.html')).href;
const errors=[];
const tick=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
async function open(b,width,height){
  const p=await b.newPage({offline:true,isMobile:width<=800,hasTouch:width<=800,
    viewport:{width,height},locale:'zh-CN',serviceWorkers:'block'});
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push('外部请求')});
  await p.goto(url);await p.waitForSelector('#strip button:nth-child(8)');
  return p;
}
async function checkInput(b){
  const p=await open(b,1280,800),protocol=await p.context().newCDPSession(p);
  const f=p.locator('#title'),body=p.locator('#body');
  await f.fill('出发啦');
  await p.locator('#next').click();await f.fill('出发啦');
  await p.locator('#prev').click();await f.press('Control+z');
  assert.equal(await f.inputValue(),'一闪，一闪');
  assert.match(await p.locator('#which').innerText(),/2/);
  await f.press('Control+z');assert.equal(await f.inputValue(),'星星邮局');
  await f.fill('');await p.locator('#new').click();
  await p.getByText('新建空白书',{exact:true}).click();
  await p.getByText('继续替换',{exact:true}).click();
  await f.press('Control+z');assert.equal(await f.inputValue(),'');
  await body.press('Control+a');await p.keyboard.insertText('前页\f后页');
  assert.equal(await body.inputValue(),'前页\n后页');
  await body.press('Control+a');await body.press('Backspace');
  await body.press('Control+z');assert.equal(await body.inputValue(),'前页\n后页');
  const start='字'.repeat(41);
  await f.fill(start);await f.press('End');
  async function type(){
    for(const text of ['ni','nihao','你好']){
      await protocol.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
    }
    await protocol.send('Input.insertText',{text:'你好'});
  }
  await type();
  assert.equal(await f.inputValue(),start);
  assert.match(await p.locator('#toast').innerText(),/已保留原文/);
  await f.press('Shift+ArrowLeft');await type();
  assert.equal(await f.inputValue(),start.slice(1)+'你好');
  const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);
  const saved=JSON.parse(readFileSync(await download.path(),'utf8'));
  assert.equal(saved.pages[0].title,await f.inputValue());
  assert.equal(saved.pages[0].body,'前页\n后页');
  console.log('跨页同名、新建隔离、误删恢复、分页符及临界长度输入法通过');
  await p.close();
}
async function checkTouch(b,w,h){
  const p=await open(b,w,h),touch=await p.context().newCDPSession(p);
  const tap=async sel=>{await p.locator(sel).tap();await tick(p)};
  await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await tap('#peekNext');await p.locator('#body').fill('星星落下了。');
  await tick(p);
  const fresh=()=>p.evaluate(()=>{
    const el=id=>document.getElementById(id),r=id=>el(id).getBoundingClientRect();
    const page=r('mini'),peek=r('peek');
    return page.width>0&&page.top>=peek.top&&page.bottom<=peek.bottom&&peek.bottom<=r('body').top&&
      el('editor').toDataURL()===el('mini').toDataURL()&&document.documentElement.scrollWidth<=innerWidth;
  });
  assert(await fresh());
  await tap(w<=560?'#peekUndo':'#undo');assert.match(await p.locator('#body').inputValue(),/喷嚏/);
  await tap(w<=560?'#peekRedo':'#redo');assert.equal(await p.locator('#body').inputValue(),'星星落下了。');
  await tap('#peekZoom');assert.match(await p.locator('#dialogTitle').innerText(),/第 2 页/);
  await tap('#close');assert(await fresh());
  await tap('#peekTop');assert.equal(await p.evaluate(()=>window.scrollY),0);
  await tap('[data-mode=read]');
  async function swipe(d){
    const box=await p.locator('#spread').boundingBox();
    const x=box.x+box.width/2-12,y=box.y+box.height/2;
    for(let i=0;i<=6;i++){
      await touch.send('Input.dispatchTouchEvent',{type:i===0?'touchStart':i===6?'touchEnd':'touchMove',
        touchPoints:i===6?[]:[{id:0,x:x+i*13*d,y}]});
    }
    await tick(p);
  }
  await swipe(-1);assert.match(await p.locator('#hint').innerText(),/4.+5/);
  await swipe(1);assert.match(await p.locator('#hint').innerText(),/2.+3/);
  await tap('#spread button:nth-child(2)');
  assert.equal(await p.locator('#title').inputValue(),'捡到一封信');
  assert(await p.locator('#inspector').isVisible());
  console.log(w+' × '+h+' 即时预览、放大返回、撤销、左右滑动与点页编辑通过');
  await p.close();
}
(async()=>{
  const b=await chromium.launch({channel:'chrome',headless:true});
  try{
    await checkInput(b);
    for(const [w,h] of [[390,844],[320,568],[768,1024]])await checkTouch(b,w,h);
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
