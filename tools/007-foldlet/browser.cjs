'use strict';
// 在全新的无痕浏览器中打开本地单文件。只使用虚构文字和程序生成的照片。
const {chromium}=require('playwright-core');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const url=pathToFileURL(join(__dirname,'index.html')).href,errors=[];
const loc=(p,id)=>p.locator('#'+id);
const named=(p,t)=>p.getByRole('button',{name:t,exact:true});
async function open(b,width=1280,height=800,sample=false){
 const p=await b.newPage({offline:true,locale:'zh-CN',viewport:{width,height},serviceWorkers:'block',hasTouch:width<=800,isMobile:width<=800});
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('有外部请求')});
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(6000);await p.goto(url+(sample?'#sample':''));
 await p.waitForSelector('#strip button:nth-child(8)');
 assert.equal(await p.locator('#strip button').count(),8);
 assert(await p.evaluate(()=>{const ids=Array.from(document.querySelectorAll('[id]'),el=>el.id);return new Set(ids).size===ids.length}));
 return p;
}
async function download(p,b){
 const [d]=await Promise.all([p.waitForEvent('download',{timeout:18000}),b.click()]);
 const data=readFileSync(await d.path());
 return {name:d.suggestedFilename(),buffer:data};
}
async function read(p,file){
 await loc(p,'bookFile').setInputFiles({...file,mimeType:'application/json'});
 if(await named(p,'继续替换').isVisible())await named(p,'继续替换').click();
}
async function cover(p){
 return loc(p,'editor').evaluate(c=>c.toDataURL());
}
async function image(p,type='image/png'){
 const data=await p.evaluate(t=>{
   const c=document.createElement('canvas');c.width=1200;c.height=600;
   const g=c.getContext('2d');
   for(const [i,col] of ['#d13137','#139b8c','#eb9c2f','#2f49ac'].entries()){
     g.fillStyle=col;g.fillRect(i%2*600,i>1?300:0,600,300);
   }
   return c.toDataURL(t,.96).split(',')[1];
 },type);
 return {name:'四方色块 < & >.'+type.split('/')[1],mimeType:type,buffer:Buffer.from(data,'base64')};
}
async function testWorkflow(b){
 const p=await open(b);
 const title=loc(p,'title'),body=loc(p,'body');
 assert.equal(await title.inputValue(),'星星邮局');
 const original=await cover(p);
 await loc(p,'new').click();await named(p,'新建空白书').click();
 assert.equal(await title.inputValue(),'');
 await loc(p,'name').fill('测试/小册?');
 await title.fill('月亮 <i>001</i>');
 await body.fill('上面一行\n下面一行 & ✦');
 const noClip=await body.evaluate(el=>{
   const sample=new DataTransfer();sample.setData('text/plain','很长的正文。'.repeat(100));
   return !el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:sample,cancelable:true,bubbles:true}));
 });
 assert(noClip);assert.match(await loc(p,'toast').innerText(),/没有粘贴/);
 assert.equal(await body.inputValue(),'上面一行\n下面一行 & ✦');
 await loc(p,'later').click();
 assert.equal(await loc(p,'which').innerText(),'第 2 页');
 await loc(p,'undo').click();assert.equal(await loc(p,'title').inputValue(),'月亮 <i>001</i>');
 await loc(p,'redo').click();assert.equal(await loc(p,'which').innerText(),'第 2 页');
 await named(p,'选择第 1 页').click();assert.equal(await title.inputValue(),'');
 await p.locator('[data-style=art]').click();await p.locator('.gallery button').nth(0).click();
 await title.fill('星星邮局');await body.fill('一封寄给明天的信');
 assert((await cover(p))===original,'相同插画和文字的输出应一致');
 await named(p,'选择第 2 页').click();
 await body.fill('一行\n'.repeat(120));assert(await loc(p,'textWarning').isVisible());
 await loc(p,'export').click();assert(await named(p,'下载 PDF').isDisabled());
 await p.locator('dialog .check').first().click();
 assert.equal(await body.inputValue(),'一行\n'.repeat(120));
 await body.fill('短短的两行\n恢复好了。');assert(!(await loc(p,'warn').isVisible()));
 await p.locator('[data-mode=read]').click();assert.equal(await p.locator('#toc i').count(),0);
 assert.equal(await p.locator('#spread canvas').count(),2);
 await loc(p,'next').click();assert.match(await loc(p,'hint').innerText(),/4.+5/);
 await loc(p,'finish').click();assert(await loc(p,'cut').isVisible());
 await p.locator('[data-marks=none]').click();assert(!(await loc(p,'cut').isVisible()));
 await p.locator('#cells button').first().click();
 assert.equal(await loc(p,'which').innerText(),'第 5 页');
 await loc(p,'photoFile').setInputFiles({name:'坏照片.png',mimeType:'image/png',buffer:Buffer.from('not a picture')});
 await p.getByText('没有完成',{exact:true}).waitFor();await loc(p,'close').click();
 await p.locator('[data-style=photo]').click();
 await loc(p,'photoFile').setInputFiles(await image(p));
 await loc(p,'photoBox').waitFor();
 await loc(p,'zoom').press('End');await loc(p,'posX').press('Home');await loc(p,'posY').press('End');
 const shot=await cover(p);
 const f=await download(p,loc(p,'save'));assert.equal(f.name,'测试-小册-.foldlet.json');
 const book=JSON.parse(f.buffer);
 assert.equal(book.pages[4].zoom,3);assert.equal(book.pages[4].x,0);assert.equal(book.pages[4].y,1);assert.equal(book.marks,'none');
 assert.equal(book.pages[1].title,'月亮 <i>001</i>');
 assert(!f.buffer.includes('四方色块'),'不保存原照片文件名');
 await loc(p,'new').click();await named(p,'新建空白书').click();
 await read(p,f);await p.waitForFunction(()=>document.getElementById('name').value==='测试/小册?');
 await named(p,'选择第 5 页').click();assert((await cover(p))===shot,'保存重开后应保留裁图和颜色');
 for(const buffer of [Buffer.from('not json'),Buffer.from(JSON.stringify({...book,pages:book.pages.slice(0,7)})),
 Buffer.from(JSON.stringify({...book,pages:book.pages.map((q,i)=>i===4?{...q,photo:'data:image/png;base64,YQ=='}:q)}))]){
   await read(p,{name:'broken.json',buffer});await p.getByText('没有完成',{exact:true}).waitFor();
   await loc(p,'close').click();assert((await cover(p))===shot,'损坏书稿不应清空当前页');
 }
 await loc(p,'center').click();
 await loc(p,'new').click();await named(p,'新建空白书').click();await named(p,'取消').click();
 assert.equal(await loc(p,'zoom').inputValue(),'100');
 await loc(p,'undo').click();assert((await cover(p))===shot);
 await loc(p,'export').click();assert.match(await p.locator('dialog').innerText(),/150 ppi/);
 const photoPDF=await download(p,named(p,'下载 PDF'));
 assert(photoPDF.buffer.includes('/DCTDecode'));
 await loc(p,'open').click();
 await read(p,{name:'样书.json',buffer:readFileSync(join(__dirname,'star-post.foldlet.json'))});
 await p.waitForFunction(()=>document.getElementById('name').value==='星星邮局');
 assert((await cover(p))===original);
 await p.close();console.log('单页、换序、排版、翻书、溢出、图片裁切、书稿往返与错误恢复通过');
}
async function testExport(b){
 const p=await open(b,1440,900,true);
 assert(await loc(p,'impose').isVisible());
 const expected=await p.evaluate(()=>{
   const sample=Book.create(true);
   return sample.pages.map((q,i)=>{
     const c=document.createElement('canvas');c.width=877;c.height=1240;FoldPage.draw(c,q,i+1,null);
     const ctx=c.getContext('2d',{willReadFrequently:true});
     return Array.from({length:137},(_,j)=>Array.from(ctx.getImageData(23+(j*163)%826,39+(j*277)%1153,1,1).data));
   });
 });
 await loc(p,'export').click();const png=await download(p,named(p,'下载 PNG'));
 assert.equal(png.buffer.readUInt32BE(16),3508);assert.equal(png.buffer.readUInt32BE(20),2480);
 assert.equal(png.buffer.readUInt32BE(png.buffer.indexOf('pHYs')+4),11811);
 const matches=await p.evaluate(async([src,colors])=>{
   const im=new Image();im.src=src;await im.decode();
   const cv=document.createElement('canvas');cv.width=3508;cv.height=2480;
   const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
   let good=0;
   for(const [slot,n] of [5,4,3,2,6,7,8,1].entries())for(let j=0;j<137;j++){
     const x=23+(j*163)%826,y=39+(j*277)%1153;
     const pixel=g.getImageData((slot%4)*877+(slot<4?876-x:x),slot<4?1239-y:1240+y,1,1).data;
     if(pixel.every((v,k)=>v===colors[n-1][j][k]))good++;
   }
   return good;
 },['data:image/png;base64,'+png.buffer.toString('base64'),expected]);
 assert.equal(matches,8*137);
 await loc(p,'export').click();const pdf=await download(p,named(p,'下载 PDF'));
 assert.equal(pdf.buffer.toString('ascii',0,5),'%PDF-');
 assert(pdf.buffer.includes('/Width 3508'));assert(pdf.buffer.includes('/Height 2480'));
 assert(pdf.buffer.includes('/Count 1'));
 if(await p.evaluate(()=>typeof CompressionStream==='function'))assert(pdf.buffer.includes('/FlateDecode'));
 await loc(p,'export').click();await loc(p,'readExport').click();
 const reader=await download(p,loc(p,'getReader'));
 assert.equal(reader.name,'星星邮局-阅读版.pdf');
 assert(reader.buffer.includes('/Count 8 '));
 assert.equal((reader.buffer.toString('latin1').match(/\/Width 877 \/Height 1240 /g)||[]).length,8);
 await p.close();console.log('样书 PNG 逐页抽测 1096 个像素相符，PDF 为单页横向，图像 3508 × 2480');
}
async function responsive(b,w,h){
 const p=await open(b,w,h);
 for(const mode of ['page','sheet','read']){
   await p.locator('[data-mode='+mode+']').click();
   if(mode==='read')await loc(p,'next').click();
   assert(await p.evaluate(()=>{
     const bounds=el=>el.getBoundingClientRect(),viewport=document.documentElement;
     const stage=bounds(document.getElementById('stage'));
     const cv=[...document.querySelectorAll('#stage canvas')].filter(c=>c.getClientRects().length);
     return viewport.scrollWidth<=viewport.clientWidth+1&&cv.length>0&&cv.every(c=>{
       const r=bounds(c);return r.top>=stage.top-1&&r.bottom<=stage.bottom+1&&r.left>=stage.left-1&&r.right<=stage.right+1;
     });
   }),w+' '+mode+' 预览越界');
 }
 await loc(p,'learn').click();await named(p,'查看拼版').click();
 await p.emulateMedia({reducedMotion:'reduce'});
 await loc(p,'learn').click();
 for(let n=1;n<=5;n++){
   assert.equal(await p.locator('.fs-tabs button[aria-current] span').innerText(),String(n));
   assert.equal(await p.locator('.fs-controls input').inputValue(),'1000');
   await p.locator('.fs-foot .primary').click();
 }
 assert.match(await loc(p,'hint').innerText(),/2.+3/);
 await p.locator('button[data-mode=sheet]').click();
 await p.locator('#cells button').last().click();
 assert.equal(await loc(p,'title').inputValue(),'星星邮局');
 await loc(p,'enlarge').click();
 const pane=loc(p,'previewPan');
 assert(await pane.evaluate(el=>el.scrollWidth===el.clientWidth&&el.scrollHeight===el.clientHeight));
 await p.locator('dialog').getByText('拼版',{exact:true}).click();await named(p,'1:1').click();
 assert.equal(await pane.locator('canvas').evaluate(c=>c.clientWidth),3508);
 await loc(p,'close').click();
 await p.close();
 console.log(w+' × '+h+' 模式切换、预览边界与折叠说明通过');
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
   await testWorkflow(b);await testExport(b);
   for(const [w,h] of [[1280,720],[920,768],[768,960],[390,844],[320,568]])await responsive(b,w,h);
   assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);console.error(errors);process.exitCode=1});
