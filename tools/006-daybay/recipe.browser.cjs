'use strict';
// 用虚构灰板检查跨图复用，所有文件均通过无痕浏览器的下载事件回读。
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');

async function download(p,button,name){
  const [d]=await Promise.all([p.waitForEvent('download'),p.click(button)]);
  assert.equal(d.suggestedFilename(),name);
  return readFileSync(await d.path());
}
async function readRecipe(p,buffer,message){
  const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.click('#readRecipe')]);
  await picker.setFiles({name:'test.json',mimeType:'application/json',buffer});
  await p.locator('#recipeStatus').filter({hasText:message}).waitFor({state:'visible'});
}
async function pixels(p,png){
  const raw=await p.evaluate(async encoded=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))));
    let c=document.querySelector('#after');
    if(encoded){
      const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
      c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      c.getContext('2d').drawImage(img,0,0);
    }
    if(c.width!==96||c.height!==96)throw Error('裁剪尺寸改变');
    const data=c.getContext('2d').getImageData(0,0,96,96).data;
    return btoa(String.fromCharCode(...data));
  },png?.toString('base64'));
  return Buffer.from(raw,'base64');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const p=await browser.newPage({offline:true,serviceWorkers:'block',locale:'zh-CN'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('意外外部请求')});
    p.setDefaultTimeout(7000);
    await p.goto(pathToFileURL(join(__dirname,'index.html')).href);
    await p.waitForSelector('#export:enabled');
    await p.locator('.look').nth(4).click();await p.fill('#mix','67');await p.fill('#exposure','0.25');
    await p.click('button[data-view=local]');await p.click('#addLine');await p.click('button[data-view=adjust]');
    await p.click('#recipes');await p.click('#remember');
    assert(!await p.isEnabled('#applyRecipe'));
    const stored=await p.innerText('#storedStyle');
    const file=await download(p,'#saveRecipe','daybay-recipe.json');
    assert.deepEqual(JSON.parse(file.toString('utf8')),{
      format:'daybay-recipe',version:1,style:4,mix:67,
      p:{exposure:.25,contrast:0,highlights:0,shadows:0,whites:0,blacks:0,temp:0,tint:0,
        vibrance:0,saturation:0,fade:0,vignette:0,grain:0}
    });
    await p.click('#cookbook [data-close]');
    const gray=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=160;c.height=96;
      const g=c.getContext('2d');g.fillStyle='#707070';g.fillRect(0,0,160,96);
      return c.toDataURL().split(',')[1];
    });
    await p.setInputFiles('#file',{name:'gray.png',mimeType:'image/png',buffer:Buffer.from(gray,'base64')});
    await p.click('#confirm [value=yes]');await p.getByText('160 × 96',{exact:true}).waitFor();
    await p.click('button[data-view=crop]');await p.locator('#ratios').getByText('1:1',{exact:true}).click();
    await p.click('#applyCrop');await p.click('button[data-view=local]');await p.click('#addSpot');
    await p.click('button[data-view=adjust]');
    const before=await pixels(p);
    await p.click('#recipes');assert.equal(await p.innerText('#storedStyle'),stored);
    await readRecipe(p,Buffer.from('{bad'),/JSON 格式错误/);
    await readRecipe(p,Buffer.alloc(4097),/4 KiB/);
    assert.equal(await p.innerText('#storedStyle'),stored);
    assert(before.equals(await pixels(p)),'读取失败改变了当前照片');
    await p.click('#applyRecipe');
    const after=await pixels(p);
    assert(!before.equals(after));assert.equal(await p.inputValue('#exposure'),'0.25');
    assert.equal(await p.inputValue('#mix'),'67');
    assert(after[(48*96+48)*4]>after[0],'圆形提亮丢失');
    assert.equal(await p.locator('#localSelect option').count(),1);
    assert.match(await p.locator('#localSelect option').innerText(),/圆形/);
    await p.click('#undo');assert(before.equals(await pixels(p)));
    await p.click('#redo');assert(after.equals(await pixels(p)));
    await p.click('#undo');await p.click('#recipes');await p.click('#remember');
    assert(!await p.isEnabled('#applyRecipe'));
    await readRecipe(p,file,/已读入配方/);assert.equal(await p.innerText('#storedStyle'),stored);
    assert(before.equals(await pixels(p)),'确认应用前不应改变照片');
    await p.click('#applyRecipe');assert(after.equals(await pixels(p)));
    await p.click('#export');await p.selectOption('#format','image/png');
    const png=await download(p,'#save','daybay-96x96.png');
    assert(after.equals(await pixels(p,png)),'导出图应与跨图复用后的预览逐像素一致');
    assert.deepEqual(errors,[]);
    console.log('JSON 白名单、跨图暂存、错误恢复、应用、保留裁剪和蒙版、撤销重做、重新导入和 PNG 逐像素回读通过');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
