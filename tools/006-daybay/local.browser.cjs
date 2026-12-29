'use strict';
// 仅使用离线 Chrome。用纯灰输入独立检验蒙版编辑、历史记录以及裁剪后导出的空间对齐。
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(join(__dirname,'index.html')).href;
const gray=Buffer.alloc(400*300,128);

async function setup(browser,width,height,errors){
  const page=await browser.newPage({offline:true,serviceWorkers:'block',viewport:{width,height},locale:'zh-CN'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('出现外部请求')});
  page.setDefaultTimeout(6500);
  await page.goto(url);
  await page.waitForSelector('#export:enabled');
  const data=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=400;c.height=300;
    const g=c.getContext('2d');g.fillStyle='#808080';g.fillRect(0,0,400,300);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.setInputFiles('#file',{name:'灰板.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await page.waitForFunction(()=>document.querySelector('#size').textContent==='400 × 300');
  await page.click('button[data-view=local]');
  return page;
}

// 回读预览或下载的 PNG，逐像素检查颜色与透明度，再提取单通道进行空间比对。
async function pixels(page,width=400,height=300,png=null){
  const result=await page.evaluate(async({width,height,png})=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    let c=document.querySelector('#after');
    if(png){
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
      c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
      c.getContext('2d').drawImage(img,0,0);
    }
    if(c.width!==width||c.height!==height)throw Error('尺寸不符 '+c.width+' × '+c.height);
    const {data}=c.getContext('2d').getImageData(0,0,width,height);
    let values='';
    for(let i=0;i<data.length;i+=4){
      if(data[i]!==data[i+1]||data[i]!==data[i+2]||data[i+3]!==255)throw Error('照片出现偏色、透明或辅助标线');
      values+=String.fromCharCode(data[i]);
    }
    return btoa(values);
  },{width,height,png});
  return Buffer.from(result,'base64');
}

async function verifySaved(page,width,height,expected){
  const preview=await pixels(page,width,height);
  // 任意几何变化都只能重排已有灰度。浮点计算刚好落到半整数时允许相邻一级。
  const bad=preview.findIndex((v,i)=>Math.abs(v-expected[i])>1);
  assert.equal(bad,-1,'蒙版偏移，首个不同像素序号 '+bad);
  await page.click('#export');await page.selectOption('#format','image/png');
  await page.selectOption('#scale','0');
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
  const png=readFileSync(await download.path()).toString('base64');
  assert(preview.equals(await pixels(page,width,height,png)),'下载的 PNG 与预览不一致');
}

async function spotlight(p){
  await p.click('#addSpot');
  const center=p.locator('#lightCenter');
  await center.waitFor({state:'visible'});
  const handle=await center.boundingBox(),frame=await p.locator('#after').boundingBox();
  const origin=await pixels(p);
  await p.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
  await p.mouse.down();
  await p.mouse.move(frame.x+.70*frame.width,frame.y+.50*frame.height,{steps:8});
  await p.mouse.up();
  const moved=await pixels(p);
  assert(!moved.equals(origin),'拖动没有改变局部亮度');
  await p.click('#undo');assert(origin.equals(await pixels(p)),'一次拖动应只需一次撤销');
  await p.click('#redo');assert(moved.equals(await pixels(p)));
  await p.fill('#localEv','1');
  const lit=await pixels(p);
  const target=150*400+280;
  assert(lit[target]>140&&lit[0]===128,'提亮应集中在右侧选区');
  await p.click('#localShow');assert(lit.equals(await pixels(p)),'遮罩显示不应改变画面');
  await verifySaved(p,400,300,lit);
  await p.click('#localShow');await p.click('#localInvert');
  const inverted=await pixels(p);
  assert(inverted[target]<=129&&inverted[0]>140,'反选未交换中心和外围');
  await p.click('#undo');assert(lit.equals(await pixels(p)));
  await p.click('#localToggle');assert(gray.equals(await pixels(p)));
  await p.click('#localToggle');assert(lit.equals(await pixels(p)));
  await p.click('#localRemove');assert(gray.equals(await pixels(p)));
  await p.click('#undo');assert(lit.equals(await pixels(p)));
  await p.click('button[data-view=adjust]');assert(lit.equals(await pixels(p)));
  console.log('软圆拖动、反选、辅助遮罩、停用、删除、撤销与重做通过');
  return lit;
}

async function geometry(p,lit){
  // 对原始 400×300 的已调结果直接切片和重排，不使用应用的坐标换算代码。
  const square=Buffer.alloc(300*300),mirror=Buffer.alloc(300*300),right=Buffer.alloc(300*300);
  for(let y=0;y<300;y++)for(let x=0;x<300;x++){
    const value=lit[y*400+50+x];
    square[y*300+x]=value;
    mirror[y*300+299-x]=value;
    right[x*300+299-y]=value;
  }
  await p.click('button[data-view=crop]');
  await p.locator('#ratios').getByText('1:1',{exact:true}).click();
  await p.click('#applyCrop');
  await verifySaved(p,300,300,square);
  for(const [action,expected] of [['mirror',mirror],['right',right]]){
    await p.click('button[data-view=crop]');await p.click('[data-act='+action+']');await p.click('#applyCrop');
    await verifySaved(p,300,300,expected);
    await p.click('#undo');assert(square.equals(await pixels(p,300,300)));
  }
  await p.click('#undo');assert(lit.equals(await pixels(p)));
  console.log('居中裁剪、镜像、顺时针旋转后蒙版仍对齐，下载的 PNG 与预览逐像素一致');
}

async function gradient(p){
  await p.click('#addLine');await p.fill('#localEv','-1');
  const image=await pixels(p);
  const values=new Set(image);
  assert(values.size>12&&Math.min(...values)<120&&Math.max(...values)<=128,'渐变应平滑压暗部分画面');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'窄屏出现横向溢出');
  await p.click('button[data-view=adjust]');
  await verifySaved(p,400,300,image);
  console.log('窄屏渐变压暗和 PNG 回读通过');
}

async function layers(p){
  await p.click('button[data-view=local]');
  await p.click('#reset');assert(gray.equals(await pixels(p)));
  await p.click('#addLine');
  await p.fill('#localAngle','0');await p.fill('#localRadius','25');
  const line=await pixels(p);
  assert(line[0]===128&&line[399]<120&&line[399]===line.at(-1));
  await p.click('#addSpot');await p.fill('#localFeather','0');await p.fill('#localRadius','15');
  const pair=await pixels(p);
  assert(pair[150*400+200]>line[150*400+200]&&pair[150*400+255]===line[150*400+255]);
  await p.focus('#lightCenter');await p.keyboard.press('Shift+ArrowRight');
  assert((await pixels(p))[150*400+254]>line[150*400+254]);
  await p.click('#localHome');assert(pair.equals(await pixels(p)));
  await p.selectOption('#localSelect',{index:0});
  assert.equal(await p.inputValue('#localAngle'),'0');
  await p.click('#localRemove');await p.click('#undo');
  assert(await p.isVisible('#localAngle'),'撤销删除后应选中刚恢复的渐变');
  assert(pair.equals(await pixels(p)));
  await p.click('#localHide');assert(!(await p.isVisible('#lightOverlay')));
  await verifySaved(p,400,300,pair);
  await p.click('#localShow');assert(await p.isVisible('#lightWash'));
  await p.click('#compare');assert(!(await p.isVisible('#lightOverlay')));
  await p.click('#compare');assert(await p.isVisible('#lightWash'));
  for(let i=0;i<4;i++)await p.click('#addSpot');
  assert(!await p.isEnabled('#addLine')&&!await p.isEnabled('#addSpot'));
  await p.click('#undo');assert(await p.isEnabled('#addLine'));
  await p.click('#reset');assert(gray.equals(await pixels(p)));
  assert.equal(await p.locator('#localSelect option').count(),0);
  console.log('叠加、横向渐变、羽化、半径、键盘移动、重置位置、上限和范围显隐通过');
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true}),errors=[];
  try{
    const desktop=await setup(browser,1280,820,errors);
    await geometry(desktop,await spotlight(desktop));
    await layers(desktop);
    await desktop.close();
    const phone=await setup(browser,320,580,errors);
    await gradient(phone);await phone.close();
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
