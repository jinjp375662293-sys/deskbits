'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const file=path.join(__dirname,'index.html');
const pageSource=fs.readFileSync(file,'utf8');
const engine=pageSource.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const compare=Function(engine+'\nreturn compare')();
const r=compare(' 01 \r\n1\n\nA\rA\r a \r__proto__','01\n 2 \n2\na\n__proto__\n');
assert.deepEqual(r.onlyA,['1','A']);
assert.deepEqual(r.onlyB,['2']);
assert.deepEqual(r.both,['01','a','__proto__']);
assert.deepEqual(r.repeat,['A','2']);
assert.equal(r.A.total,6);
assert.equal(r.A.counts.size,5);
assert.deepEqual(compare('x\nx','x\nx').repeat,['x']);
assert.deepEqual(compare('  \n','\n').both,[]);
assert.deepEqual(compare('a b\na  b','a b').onlyA,['a  b']);
assert.equal(compare(Array.from({length:10000},(_,i)=>i).join('\n'),'0').onlyA.length,9999);
console.log('Core checks passed');
async function browserTest(){
  const browser=await require('playwright-core').chromium.launch({channel:'chrome',headless:true});
  try{
    for(const width of [1280,390,320]){
      const page=await browser.newPage({viewport:{width,height:860},offline:true,locale:'zh-CN'});
      page.setDefaultTimeout(2300);
      const issues=[];
      page.on('pageerror',e=>issues.push(e.message));
      page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())});
      await page.goto(pathToFileURL(file).href+(width===390?'#sample':''));
      if(width!==390){
        assert(await page.isDisabled('#download'));
        await page.click('#demo');
      }
      assert.deepEqual(await page.locator('.tabset b').allTextContents(),['3','2','5','2']);
      assert.deepEqual(await page.locator('#items li').allTextContents(),['003','008','012']);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
      if(process.argv.includes('--preview'))await page.screenshot({path:path.join(__dirname,'preview-'+width+'.png'),fullPage:true});
      await page.click('#onlyB');
      assert.deepEqual(await page.locator('#items li').allTextContents(),['009','12']);
      const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#download')]);
      assert.equal(fs.readFileSync(await dl.path(),'utf8'),'009\r\n12');
      await page.click('#both');
      assert.deepEqual(await page.locator('#items li').allTextContents(),['001','002','006','010','015']);
      await page.click('#repeat');
      assert.equal(await page.locator('#items small').count(),2);
      await page.click('#swap');
      await page.click('#onlyA');
      assert.deepEqual(await page.locator('#items li').allTextContents(),['009','12']);
      await page.click('#clear');
      assert(await page.isDisabled('#copy'));
      await page.click('#undo');
      assert.deepEqual(await page.locator('#items li').allTextContents(),['009','12']);
      await page.fill('#a','<img src=x>\n002');
      assert.equal(await page.locator('#items li').first().textContent(),'<img src=x>');
      assert.equal(await page.locator('#items img').count(),0);
      await page.fill('#a',Array.from({length:250},(_,i)=>'ID-'+i).join('\n'));
      assert.equal(await page.locator('#items li').count(),200);
      const [all]=await Promise.all([page.waitForEvent('download'),page.click('#download')]);
      assert.equal(fs.readFileSync(await all.path(),'utf8').split('\r\n').length,250);
      assert.deepEqual(issues,[]);
      await page.close();
      console.log('Offline browser checks passed at '+width+'px');
    }
  }finally{await browser.close()}
}
if(process.argv.includes('--browser'))browserTest().catch(e=>{console.error(e);process.exitCode=1});
