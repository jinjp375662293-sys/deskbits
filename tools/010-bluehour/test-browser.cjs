'use strict';
// Node.js 20+，安装 Chrome 和 playwright-core 后运行 node --test test-browser.cjs
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
const url=pathToFileURL(path.join(__dirname,'index.html')).href;
let browser;
before(async()=>{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
});
after(async()=>{await browser?.close()});

async function openEditor(t,touch=false) {
  const context=await browser.newContext({
    offline:true,serviceWorkers:'block',acceptDownloads:true,locale:'zh-CN',
    viewport:touch?{width:375,height:812}:{width:1440,height:940},
    hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1
  });
  const errors=[];
  context.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push(r.url())});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{
    await context.close();
    assert.deepEqual(errors,[],'页面异常或尝试联网');
  });
  page.setDefaultTimeout(10000);
  await page.goto(url);
  await page.locator('#export:enabled').waitFor();
  await page.locator('#canvas').waitFor();
  assert.match(await page.locator('#size').textContent(),/1536\D+1024/);
  assert.match(await page.locator('#looks [aria-pressed=true]').textContent(),/暮蓝/);
  assert.equal(await page.inputValue('#strength'),'78');
  assert.equal(await page.inputValue('#warmth'),'90');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  return page;
}

// 对比缩略图即可确认预览刷新，导出检查使用原始分辨率。
function preview({previous,equal}) {
  const canvas=document.createElement('canvas');
  canvas.width=48;canvas.height=32;
  canvas.getContext('2d').drawImage(document.querySelector('#canvas'),0,0,48,32);
  const value=canvas.toDataURL();
  return previous===undefined || (value===previous)===equal ? value : false;
}
async function frame(page,previous,equal=false) {
  const result=await page.waitForFunction(preview,{previous,equal});
  return result.jsonValue();
}

test('桌面调色、撤销重做、重置与原图对比，损坏文件保留旧画面',async t=>{
  const page=await openEditor(t);
  const initial=await frame(page);
  await page.setInputFiles('#file',{name:'broken.png',mimeType:'image/png',buffer:Buffer.from('broken')});
  await page.locator('#notice').waitFor();
  assert.equal(await frame(page),initial);
  assert.equal(await page.isEnabled('#export'),true);
  await page.press('#strength','End');
  const strong=await frame(page,initial);
  await page.press('#warmth','Home');
  const cold=await frame(page,strong);
  await page.click('#undo');
  await frame(page,strong,true);
  assert.equal(await page.inputValue('#warmth'),'90');
  await page.click('#redo');
  await frame(page,cold,true);
  await page.click('#reset');
  await frame(page,cold);
  assert.equal(await page.inputValue('#strength'),'0');
  await page.click('#undo');
  await frame(page,cold,true);
  await page.hover('#original');
  await page.mouse.down();
  await page.locator('#before').waitFor();
  await page.mouse.up();
  await page.locator('#before').waitFor({state:'hidden'});
  assert.equal(await frame(page),cold);
  await page.click('#split');
  await page.locator('#divider').waitFor();
  const stage=await page.locator('#stage').boundingBox();
  await page.mouse.move(stage.x+stage.width/2,stage.y+stage.height/2);
  await page.mouse.down();
  await page.mouse.move(stage.x+stage.width/4,stage.y+stage.height/2,{steps:5});
  await page.mouse.up();
  const divider=await page.locator('#divider').boundingBox();
  assert.ok(Math.abs(divider.x-stage.x-stage.width/4)<4);
  await page.click('#split');
  await page.locator('#before').waitFor({state:'hidden'});
  await page.click('#mask');
  await page.locator('#maskLabel').waitFor();
  await frame(page,cold);
  await page.click('#mask');
  await frame(page,cold,true);
});

test('375 像素手机触摸调色、暖灯保护和左右对比',async t=>{
  const page=await openEditor(t,true);
  const initial=await frame(page);
  await page.tap('#strength');
  const strong=await frame(page,initial);
  await page.tap('#warmth');
  const adjusted=await frame(page,strong);
  await page.tap('#mask');
  await page.locator('#maskLabel').waitFor();
  await frame(page,adjusted);
  await page.tap('#mask');
  await frame(page,adjusted,true);
  await page.tap('#split');
  await page.locator('#divider').waitFor();
  await page.tap('#split');
  await page.locator('#divider').waitFor({state:'hidden'});
  await page.tap('#export');
  await page.locator('#save').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=375));
  await page.tap('#close');
});

// 色块按 JPEG 的 16 像素边界排列。右下角透明，检查 PNG 透明通道及 JPEG 白底。
async function fixture(page,width,height) {
  const src=await page.evaluate(([w,h])=>{
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');
    ['#ffad31','#539bc3','#777777'].forEach((fill,i)=>{
      ctx.fillStyle=fill;
      ctx.fillRect(i%2*w/2,Math.floor(i/2)*h/2,w/2,h/2);
    });
    return canvas.toDataURL();
  },[width,height]);
  const name='sample-'+width+'x'+height+'.png';
  await page.setInputFiles('#file',{name,mimeType:'image/png',buffer:Buffer.from(src.split(',')[1],'base64')});
  await page.waitForFunction(([w,h])=>{
    const size=document.querySelector('#size').textContent.match(/\d+/g);
    return Number(size?.[0])===w && Number(size?.[1])===h;
  },[width,height]);
  return src;
}

async function checkDownload(page,format,width,height,src) {
  const params=await page.evaluate(()=>Object.fromEntries(
    ['strength','warmth','lift','tone'].map(id=>[id,Number(document.getElementById(id).value)])
  ));
  assert.ok(params.strength>0);
  await page.click('#export');
  await page.selectOption('#format',format);
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
  assert.match(download.suggestedFilename(),format==='png'?/\.png$/i:/\.jpe?g$/i);
  const chunks=[];
  for await (const chunk of await download.createReadStream())chunks.push(chunk);
  const bytes=Buffer.concat(chunks);
  assert.equal(bytes.subarray(0,3).toString('hex'),format==='png'?'89504e':'ffd8ff');
  const output='data:image/'+format+';base64,'+bytes.toString('base64');
  const result=await page.evaluate(async({src,output,params,format})=>{
    async function decode(uri) {
      // 与导入照片走同一路径，避免 JPEG 通过 <img> 解码时色度插值差异。
      const bytes=Uint8Array.from(atob(uri.split(',')[1]),c=>c.charCodeAt(0));
      const image=await createImageBitmap(new Blob([bytes]),{imageOrientation:'from-image'});
      const canvas=document.createElement('canvas');
      const width=canvas.width=image.width,height=canvas.height=image.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0);
      image.close();
      return {width,height,rgba:ctx.getImageData(0,0,width,height).data};
    }
    const input=await decode(src||'data:image/jpeg;base64,'+document.querySelector('#sample').textContent.trim());
    const image=await decode(output);
    let target=BlueHour.apply(input.rgba,new Uint8ClampedArray(input.rgba.length),params);
    if(format==='jpeg') {
      // 独立合成白底，再按相同质量压缩一次。这样连色块边缘也能逐像素比较。
      const canvas=document.createElement('canvas');
      canvas.width=input.width;canvas.height=input.height;
      for(let i=0;i<target.length;i+=4) {
        const alpha=target[i+3]/255;
        for(let j=i;j<i+3;j++)target[j]=target[j]*alpha+255*(1-alpha);
        target[i+3]=255;
      }
      canvas.getContext('2d').putImageData(new ImageData(target,input.width,input.height),0,0);
      target=(await decode(canvas.toDataURL('image/jpeg',.95))).rgba;
    }
    let maxError=0,total=0;
    for(let i=0;i<target.length;i++) {
      const delta=Math.abs(image.rgba[i]-target[i]);
      maxError=Math.max(maxError,delta);
      total+=delta;
    }
    return {size:[image.width,image.height],maxError,meanError:total/target.length};
  },{src,output,params,format});
  assert.deepEqual(result.size,[width,height]);
  assert.equal(result.maxError,0,JSON.stringify(result));
}

test('样片默认暮蓝，下载 1536 × 1024 PNG 逐像素核对',async t=>{
  const page=await openEditor(t);
  await checkDownload(page,'png',1536,1024);
});

for(const [width,height,format,overlay] of [[192,128,'png','mask'],[128,192,'jpeg','split']]) {
  test('导入 '+width+' × '+height+' 透明图，开启 '+overlay+' 后下载复核 '+format,async t=>{
    const page=await openEditor(t);
    const src=await fixture(page,width,height);
    await page.press('#strength','End');
    await page.press('#warmth','Home');
    await page.click('#'+overlay);
    await page.locator(overlay==='mask'?'#maskLabel':'#divider').waitFor();
    await checkDownload(page,format,width,height,src);
  });
}
