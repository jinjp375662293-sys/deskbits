'use strict';
// 使用新建的离线浏览器生成、输入、重开并核对 8 页个性化照片书。无网络、无用户文件。
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const fs=require('node:fs'),{join}=require('node:path'),{pathToFileURL}=require('node:url');
const url=pathToFileURL(join(__dirname,'index.html')).href;
const errors=[];
const colors=Array.from({length:8},(_,i)=>[18+30*i,241-i*27,40+15*i]);
async function fixtures(p){
 const raw=await p.evaluate(input=>input.map(([r,g,b])=>{
   const c=document.createElement('canvas');c.width=438;c.height=620;
   const d=c.getContext('2d');
   d.fillStyle='rgb('+r+','+g+','+b+')';d.fillRect(0,0,438,620);
   d.fillStyle='#fcfce0';d.fillRect(0,0,219,310);
   return c.toDataURL().split(',')[1];
 }),colors);
 return raw.map((x,i)=>({name:'测试名字 <i> & '+i+'.png',mimeType:'image/png',buffer:Buffer.from(x,'base64')}));
}
async function readDownload(p,b){
 const [d]=await Promise.all([p.waitForEvent('download',{timeout:16000}),b.click()]);
 return fs.readFileSync(await d.path());
}
async function check(b,width,height){
 const p=await b.newPage({offline:true,locale:'zh-CN',viewport:{width,height},hasTouch:width<800,isMobile:width<800});
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')});
 p.setDefaultTimeout(5500);await p.goto(url);
 const get=id=>p.locator('#'+id),click=id=>get(id).click();
 const send=async files=>{
   await get('albumInput').setInputFiles(files);
   await p.waitForFunction(()=>document.querySelector('#dialogContent').getAttribute('aria-busy')!=='true');
 };
 const pics=await fixtures(p);
 const bad={name:'不完整.jpg',mimeType:'image/jpeg',buffer:Buffer.from([0xff,0xd8,0])};
 await click('album');await send([...pics,bad]);
 const cards=p.locator('.albumCard');
 assert.equal(await cards.count(),0);assert(await get('albumErrors').isVisible());
 await send([pics[0],bad,pics[0],pics[1]]);
 assert.equal(await cards.count(),3);assert.equal(await p.locator('.albumCard .dup').count(),1);
 assert.equal(await p.locator('.fileName i').count(),0);
 await cards.nth(1).locator('.batchRemove').click();
 await send(pics.slice(2));assert.equal(await cards.count(),8);
 await click('albumInsert');await get('albumStart').selectOption('2');
 assert(await get('albumApply').isDisabled());await get('albumStart').selectOption('1');
 assert(await get('albumApply').isEnabled());await click('albumFresh');await click('albumPhoto');
 await cards.first().locator('.albumCaption').fill('昨日的颜色');
 await cards.first().locator('.batchLater').click();
 assert.equal(await cards.nth(1).locator('.albumCaption').inputValue(),'昨日的颜色');
 await click('albumBleed');await click('albumApply');
 await click('undo');assert.equal(await get('title').inputValue(),'星星邮局');
 await click('redo');assert.equal(await get('name').inputValue(),'我的相册');
 const json=await readDownload(p,get('save'));
 assert(!json.includes('测试名字'));assert.equal(JSON.parse(json).pages.filter(q=>q.style==='bleed').length,8);
 assert.equal(JSON.parse(json).pages[1].body,'昨日的颜色');
 await click('new');await p.getByText('新建空白书',{exact:true}).click();
 await get('bookFile').setInputFiles({name:'相册.foldlet.json',mimeType:'application/json',buffer:json});
 await p.waitForFunction(()=>document.getElementById('name').value==='我的相册');
 await click('export');
 const png=await readDownload(p,p.getByText('下载 PNG',{exact:true}));
 const pixels=await p.evaluate(async str=>{
   const image=new Image();image.src='data:image/png;base64,'+str;await image.decode();
   const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
   const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);
   const points=[];
   for(let i=0;i<8;i++){
     const x=(i%4)*877,y=i<4?0:1240;
     for(const [a,b] of [[188,246],[694,246],[188,921],[694,921]]){
       points.push([...g.getImageData(x+a,y+b,1,1).data]);
     }
   }
   return points;
 },png.toString('base64'));
 const order=[4,3,2,0,5,6,7,1]; // 上行 5、4、3、2，下行 6、7、8、1，前两张已互换
 for(const [i,n] of order.entries())for(let k=0;k<4;k++){
   assert.deepEqual(pixels[i*4+k],k===(i<4?3:0)?[252,252,224,255]:[...colors[n],255]);
 }
 await click('album');await click('albumInsert');await get('albumStart').selectOption('5');await send([pics[1]]);
 await click('albumCancel');assert.equal(await get('name').inputValue(),'我的相册');
 assert.deepEqual(JSON.parse(await readDownload(p,get('save'))),JSON.parse(json));
 await p.close();console.log(width+' × '+height+' 批量放置、错误恢复和导出重开后八页方向均通过');
}
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
   for(const [w,h] of [[1280,800],[390,844],[320,568]])await check(b,w,h);
   assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
