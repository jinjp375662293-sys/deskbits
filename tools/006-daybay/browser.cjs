'use strict';
// 仅操作本地文件和新建的离线浏览器环境。下载文件由无痕上下文自动回收。
const {chromium}=require('playwright-core');
const {readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const url=pathToFileURL(join(__dirname,'index.html')).href;
const errors=[];
async function init(browser,width,height){
 const page=await browser.newPage({offline:true,serviceWorkers:'block',viewport:{width,height},locale:'zh-CN'});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('unexpected web request')});
 page.setDefaultTimeout(6500);
 await page.goto(url);
 await page.waitForFunction(()=>document.querySelector('#after').width===1536);
 await page.waitForSelector('#export:enabled');
 assert(await page.evaluate(()=>{
  const ids=Array.from(document.querySelectorAll('[id]'),e=>e.id);
  return ids.length===new Set(ids).size && !Array.from(document.scripts).some(e=>e.getClientRects().length);
 }),'重复的 id 或意外显示的代码');
 return page;
}
async function photo(p,w,h,mimeType='image/png',transparent=false){
 const data=await p.evaluate(([w,h,mime,transparent])=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d');
  for(const [x,y,v] of [[0,0,'#ffe900'],[1,0,'#00afed'],[0,1,'#ea3155'],[1,1,'#09ea94']]){
    g.fillStyle=v;g.fillRect(x*w/2,y*h/2,w/2,h/2);
  }
  if(transparent)g.clearRect(0,0,w/4,h/4);
  return c.toDataURL(mime,.98).split(',')[1];
 },[w,h,mimeType,transparent]);
 return {name:'灯塔 <img> & 1.'+mimeType.split('/')[1],mimeType,buffer:Buffer.from(data,'base64')};
}
const settle=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
async function load(p,file,w,h){
 await p.setInputFiles('#file',file);
 await p.waitForFunction(s=>document.querySelector('#size').textContent===s,w+' × '+h);
 assert.equal(await p.locator('#filename').innerText(),file.name);
 assert.equal(await p.locator('#filename img').count(),0);
}
async function save(p,type,width,height,scale=0){
 await p.click('#export');
 await p.selectOption('#format',type);
 await p.selectOption('#scale',String(scale));
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('#save')]);
 const ext=type==='image/jpeg'?'jpg':type.split('/')[1];
 assert.equal(download.suggestedFilename(),'daybay-'+width+'x'+height+'.'+ext);
 const bytes=readFileSync(await download.path());
 const {colors,w,h,diff}=await p.evaluate(async([mime,base64])=>{
   const image=new Image();image.src='data:'+mime+';base64,'+base64;await image.decode();
   const w=image.naturalWidth,h=image.naturalHeight;
   const c=document.createElement('canvas');c.width=w;c.height=h;
   const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);
   const colors=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]].map(([x,y])=>Array.from(g.getImageData(x,y,1,1).data));
   const preview=document.querySelector('#after');let diff=null;
   if(mime==='image/png'&&preview.width===w&&preview.height===h){
     const a=g.getImageData(0,0,w,h).data,b=preview.getContext('2d').getImageData(0,0,w,h).data;
     diff=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])diff++;
   }
   return {colors,w,h,diff};
 },[type,bytes.toString('base64')]);
 assert.deepEqual([w,h],[width,height]);if(diff!==null)assert.equal(diff,0);
 return colors;
}
async function testDesktop(b){
 const p=await init(b,1280,820);
 const enabled=id=>p.locator('#'+id).isEnabled();
 assert(!(await enabled('undo')));
 await p.locator('.look').nth(4).click();
 await p.fill('#mix','68');
 await p.locator('summary').filter({hasText:'质感'}).click();await p.fill('#grain','16');
 await p.fill('#exposure','0.3');
 await p.click('#undo');assert.equal(await p.inputValue('#exposure'),'0');
 await p.click('#redo');assert.equal(await p.inputValue('#exposure'),'0.3');
 await p.focus('#stage');await p.keyboard.down('Space');
 assert(await p.isVisible('#before'));await p.keyboard.up('Space');assert(!(await p.isVisible('#before')));
 await p.click('#compare');await p.fill('#split','22');
 assert.equal(await p.locator('#frame').evaluate(el=>el.style.getPropertyValue('--at')),'22%');
 await p.keyboard.press('Escape');assert(!(await p.isVisible('#split')));
 await p.click('#in');await p.click('#fit');assert.equal(await p.innerText('#fit'),'适应');
 await save(p,'image/png',1536,1024);
 console.log('原图调色、风格、颗粒、历史记录、分屏通过，导出 1536×1024 PNG 每一通道与预览相同');
 await p.click('#reset');await p.click('#auto');assert(await enabled('reset'));
 await p.setInputFiles('#file',{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('not-an-image')});
 await p.waitForSelector('#toast.error');assert.equal(await p.innerText('#size'),'1536 × 1024');
 const src=await photo(p,80,40,'image/png',true);
 await p.setInputFiles('#file',src);await p.click('#confirm [value=no]');assert.equal(await p.innerText('#size'),'1536 × 1024');
 await p.setInputFiles('#file',src);await p.click('#confirm [value=yes]');
 await p.waitForFunction(()=>document.querySelector('#size').textContent==='80 × 40');
 const [a,b1,c,d]=await save(p,'image/png',80,40);
 assert.deepEqual(a,[0,0,0,0]);assert.deepEqual(b1,[0,175,237,255]);
 assert.deepEqual(c,[234,49,85,255]);assert.deepEqual(d,[9,234,148,255]);
 const jpg=await save(p,'image/jpeg',80,40);
 assert(jpg[0].every(v=>v>=240));assert.equal((await save(p,'image/webp',80,40))[0][3],0);
 await p.click('button[data-view=crop]');await p.click('[data-act=right]');await p.click('#applyCrop');
 assert.deepEqual(await save(p,'image/png',40,80),[c,a,d,b1]);
 await p.click('button[data-view=crop]');await p.click('[data-act=mirror]');await p.click('#applyCrop');
 assert.deepEqual(await save(p,'image/png',40,80),[a,c,b1,d]);
 await p.click('#undo');assert.deepEqual(await save(p,'image/png',40,80),[c,a,d,b1]);
 await load(p,await photo(p,2400,1600,'image/jpeg'),2400,1600);
 await p.click('button[data-view=crop]');await p.getByText('1:1',{exact:true}).click();
 assert.equal(await p.locator('#ratios [aria-pressed=true]').innerText(),'1:1');
 await p.click('#applyCrop');
 const scaled=await save(p,'image/png',1280,1280,1280);
 assert(scaled[0][0]>240&&scaled[2][0]>200);
 await load(p,await photo(p,50,20,'image/webp'),50,20);
 const portrait=await photo(p,96,64,'image/jpeg');
 // EXIF orientation 6 表示顺时针旋转 90 度显示。
 const exif=Buffer.from('ffe100224578696600004d4d002a00000008000101120003000000010006000000000000','hex');
 portrait.buffer=Buffer.concat([portrait.buffer.subarray(0,2),exif,portrait.buffer.subarray(2)]);
 await load(p,portrait,64,96);
 const turned=await save(p,'image/png',64,96);
 for(const [i,expected] of [[0,c],[1,[255,233,0,255]],[2,d],[3,b1]]){
   assert(turned[i].every((v,k)=>Math.abs(v-expected[k])<8),'EXIF 方向错误');
 }
 console.log('EXIF 方向 6 的横向存储 JPEG 已按竖图导出，四角颜色吻合');
 await load(p,await photo(p,1,1),1,1);await save(p,'image/png',1,1);
 console.log('通过文件损坏恢复、更换确认、透明 PNG 与 WebP、白底 JPEG、旋转翻转及 2400×1600 裁切缩放、1×1 边界测试');
 await p.close();
}
async function responsive(b,w,h){
 const p=await init(b,w,h);
 const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.body.scrollWidth<=innerWidth));
 await fit();
 if(w<=760)await p.click('button[data-view=looks]');
 await p.locator('.look').nth(7).click();await p.click('#compare');await fit();
 const peek=await p.locator('#peek').boundingBox();
 await p.mouse.move(peek.x+8,peek.y+8);await p.mouse.down();assert(!await p.isVisible('#split'));
 await p.mouse.move(peek.x+150,peek.y);await p.mouse.up();assert(await p.isVisible('#split'));
 await p.click('button[data-view=crop]');
 await p.getByText('4:5',{exact:true}).click();await settle(p);
 assert.equal(await p.innerText('#cropSize'),'819 × 1024 px');
 await p.click('[data-act=right]');
 assert.equal(await p.innerText('#cropSize'),'1024 × 819 px');
 assert.equal(await p.innerText('#ratios [aria-pressed=true]'),'5:4');
 await p.click('[data-act=left]');
 assert.equal(await p.innerText('#ratios [aria-pressed=true]'),'4:5');
 const r=await p.locator('.crop-rect').boundingBox();
 await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
 await p.mouse.move(r.x+r.width,r.y+r.height/2,{steps:6});await p.mouse.up();
 assert.equal(await p.innerText('#cropSize'),'819 × 1024 px');
 const placed=await p.locator('.crop-rect').boundingBox();
 assert(placed.x>r.x);
 await p.getByText('4:5',{exact:true}).click();
 assert.equal((await p.locator('.crop-rect').boundingBox()).x,placed.x);
 await p.getByText('9:16',{exact:true}).click();
 const narrower=await p.locator('.crop-rect').boundingBox();
 assert(Math.abs(narrower.x+narrower.width/2-placed.x-placed.width/2)<1);
 await p.click('#cancelCrop');assert.equal(await p.innerText('#size'),'1536 × 1024');
 await p.click('button[data-view=crop]');await p.getByText('9:16',{exact:true}).click();
 await p.click('#applyCrop');await fit();await save(p,'image/png',576,1024);
 await p.click('#undo');assert.equal(await p.innerText('#size'),'1536 × 1024');
 console.log(w+'×'+h+' 风格、拖动、取消、竖幅导出和撤销通过');await p.close();
}
async function lighthouse(b){
 const p=await init(b,1280,820);
 const layers=()=>p.locator('#localSelect option').count();
 await p.click('#tryLight');
 await p.waitForSelector('#lesson');assert.equal(await layers(),2);
 await p.fill('#split','81');
 await p.click('#tryEdit');assert(await p.isVisible('#lightCenter'));
 assert.equal(await p.inputValue('#localEv'),'0.9');
 assert.equal(await p.inputValue('#localRadius'),'34');
 await p.click('#localHide');await p.click('#compare');await p.click('#tryEdit');
 assert(await p.isVisible('#lightCenter'));
 await p.click('#undo');assert.equal(await layers(),1);
 assert.equal(await p.inputValue('#localEv'),'-0.55');
 await p.click('#undo');assert.equal(await layers(),0);
 await p.click('#redo');await p.click('#redo');assert.equal(await layers(),2);
 await p.click('button[data-view=crop]');
 await p.getByText('4:5',{exact:true}).click();
 const r=await p.locator('.crop-rect').boundingBox();
 await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.down();
 await p.mouse.move(r.x+r.width*1.08,r.y+r.height/2,{steps:6});await p.mouse.up();
 await p.click('#applyCrop');
 await save(p,'image/png',819,1024);
 await p.close();
 console.log('灯塔示范的两个局部图层可编辑撤销，右移 4:5 选框后 PNG 回读吻合');
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
   await testDesktop(b);
   await lighthouse(b);
   for(const [w,h] of [[1440,900],[768,900],[390,844],[320,580]])await responsive(b,w,h);
   assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
