'use strict';
// 用 Chrome 独立解码实际下载的 GIF。测试数据来自 HTML 内嵌的《月夜速递》。
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const pagePath=path.join(__dirname,'index.html');
const sample=Buffer.from(fs.readFileSync(pagePath,'utf8').match(/id="demo">([^<]+)<\/script>/)[1],'base64');
async function verify(browser,width){
  const phone=width<500;
  const ctx=await browser.newContext({
    offline:true,acceptDownloads:true,hasTouch:phone,isMobile:phone,viewport:{width,height:phone?812:820}
  });
  const page=await ctx.newPage(),issues=[];
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>issues.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('意外网络请求')});
  const el=id=>page.locator('#'+id);
  const pick=(group,v)=>page.locator('[data-group="'+group+'"] [data-value="'+v+'"]').click();
  const number=async(id,v)=>{await el(id).fill(String(v));await el(id).press('Tab')};
  async function save(checkEnds=false){
    await el('produce').click();
    await page.locator('#done[open], #banner:visible').waitFor();
    assert.ok(await el('done').isVisible(),await el('problem').innerText());
    const pending=page.waitForEvent('download');
    await el('download').click();
    const file=await pending;
    const bytes=fs.readFileSync(await file.path());
    assert.equal(bytes.subarray(0,6).toString(),'GIF89a');
    assert.equal(bytes.at(-1),59);
    assert.equal(await el('bytes').getAttribute('title'),bytes.length+' 字节');
    const data=bytes.toString('base64');
    if(checkEnds){
      await el('ends').click();
      await el('endpoints').waitFor();
      // 预览中的首、末帧必须与下载 GIF 的首、末帧相符。
      const mismatch=await page.evaluate(async encoded=>{
        const d=new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))});
        await d.completed;await d.tracks.ready;
        const count=d.tracks.selectedTrack.frameCount;
        let bad=0;
        for(const [id,i] of [['first',0],['last',count-1]]){
          const {image}=await d.decode({frameIndex:i});
          const w=image.displayWidth,h=image.displayHeight;
          const ctx=new OffscreenCanvas(w,h).getContext('2d');
          ctx.drawImage(image,0,0);image.close();
          const shown=document.getElementById(id);
          if(shown.width!==w||shown.height!==h)bad++;
          const a=shown.getContext('2d').getImageData(0,0,w,h).data;
          const b=ctx.getImageData(0,0,w,h).data;
          for(let j=0;j<a.length;j++)if(a[j]!==b[j])bad++;
        }
        d.close();
        return bad;
      },data);
      assert.equal(mismatch,0);
      await el('ends').click();
      await el('gif').waitFor();
    }
    await page.locator('#done .ghost').click();
    await page.waitForFunction(()=>document.activeElement?.id==='produce');
    return {data,size:bytes.length};
  }
  try{
    await page.goto(pathToFileURL(pagePath).href);
    await el('sampleTag').waitFor();
    await el('clear').click();
    await el('empty').waitFor();
    await el('file').setInputFiles({name:'小猫 & 夜车.webm',mimeType:'video/webm',buffer:sample});
    await el('workspace').waitFor();
    assert.equal(await el('fileName').textContent(),'小猫 & 夜车.webm');
    await el('nextFrame').click();await el('nextFrame').click();
    const ts=Number(await el('now').textContent());
    await el('prev').click();
    assert.ok(Number(await el('now').textContent())<ts);
    await el('prev').click();
    assert.equal(await el('now').textContent(),'0.00');
    await number('end',0);
    assert.ok(await el('produce').isDisabled());
    await number('end',2);
    assert.ok(await el('produce').isEnabled());
    await el('file').setInputFiles({name:'损坏.mp4',mimeType:'video/mp4',buffer:Buffer.from('broken')});
    await el('banner').waitFor();
    assert.equal(await el('fileName').textContent(),'小猫 & 夜车.webm');
    assert.equal(await el('end').inputValue(),'2.00');
    await el('hideProblem').click();
    await pick('aspect','1');
    await pick('mode','bounce');
    await el('target').selectOption('custom');
    for(const value of ['','-1','1.5','9','50001']){
      await number('customKB',value);
      assert.ok(await el('produce').isDisabled());
    }
    await number('customKB',500);
    assert.ok(await el('produce').isEnabled());
    if(!phone)await el('target').selectOption('500000');
    await el('produce').click();
    if(phone)await el('cancel').click();
    else await page.keyboard.press('Escape');
    await el('working').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.id==='produce');
    const gif=await save(true);
    assert.ok(gif.size<=500000);
    const dims=await page.evaluate(async data=>{
      const decoder=new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob(data),c=>c.charCodeAt(0))});
      await decoder.tracks.ready;
      const track=decoder.tracks.selectedTrack;
      let total=0,w,h;
      for(let i=0;i<track.frameCount;i++){
        const {image}=await decoder.decode({frameIndex:i});
        total+=image.duration;
        w=image.displayWidth;h=image.displayHeight;
        image.close();
      }
      const info={w,h,frames:track.frameCount,total,loop:track.repetitionCount===Infinity};
      decoder.close();
      return info;
    },gif.data);
    assert.equal(dims.w,dims.h);assert.ok(dims.w>=64 && dims.w<360);
    assert.equal(dims.frames,46);assert.equal(dims.total,3830000);assert.ok(dims.loop);
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    console.log(width+' px 视口，方形往返 GIF',dims,gif.size,'字节');
    if(!phone){
      await number('width',960);
      assert.ok(await el('produce').isDisabled());
      await el('repair').click();
      assert.ok(await el('produce').isEnabled());
      await el('reset').click();
      await pick('fps','24');
      await number('width',320);
      const all=await save();
      // 取各个原视频帧中点作参照。解码后逐像素核对，检查跳帧和色差。
      const scores=await page.evaluate(async data=>{
        const decoder=new ImageDecoder({type:'image/gif',data:Uint8Array.from(atob(data),c=>c.charCodeAt(0))});
        await decoder.tracks.ready;
        const video=document.querySelector('video');
        const ctx=new OffscreenCanvas(320,180).getContext('2d',{willReadFrequently:true,alpha:false});
        ctx.imageSmoothingQuality='high';
        const read=img=>{ctx.drawImage(img,0,0,320,180);return ctx.getImageData(0,0,320,180).data};
        const count=decoder.tracks.selectedTrack.frameCount, errors=[];
        let total=0;
        for(let i=0;i<count;i++){
          const {image}=await decoder.decode({frameIndex:i});
          total+=image.duration;
          const actual=read(image);image.close();
          await new Promise((resolve,reject)=>{
            video.onseeked=resolve;video.onerror=reject;
            video.currentTime=(i+.5)/24;
          });
          const expected=read(video);
          let sum=0;
          for(let j=0;j<actual.length;j+=4){
            for(let c=0;c<3;c++)sum+=Math.abs(actual[j+c]-expected[j+c]);
          }
          errors.push(sum/(320*180*3));
        }
        decoder.close();
        const outliers=errors.map((e,i)=>e>=4.5?[i,Number(e.toFixed(3))]:null).filter(Boolean);
        return {count,total,worst:Math.max(...errors),avg:errors.reduce((s,n)=>s+n,0)/count,outliers};
      },all.data);
      console.log('24 fps，原片与下载文件每帧的 RGB 平均绝对误差',scores);
      assert.equal(scores.count,96);assert.equal(scores.total,4000000);
      assert.ok(scores.worst<4.5);
      await number('start',.5);await number('end',1.5);
      await pick('mode','reverse');await number('width',128);
      const normal=await save(true);
      await el('target').selectOption('2000000');
      const roomy=await save(true);
      assert.equal(normal.data===roomy.data,true,'目标充裕时原样保留文件');
      await el('target').selectOption('custom');await number('customKB',10);
      await el('produce').click();await el('done').waitFor();
      assert.match(await el('verdict').innerText(),/仍超过/);
      await el('reduce').click();await el('working').waitFor({state:'hidden'});
      await el('done').waitFor();
      assert.match(await el('duration').innerText(),/^6 帧/);
      await page.locator('#done .ghost').click();
    }
    assert.deepEqual(issues,[]);
  }finally{await ctx.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true});
  try{for(const width of [1366,375])await verify(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
