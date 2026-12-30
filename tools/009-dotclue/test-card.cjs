'use strict';
// node --test test-card.cjs。只需本机 Chrome 和 playwright-core，图片由浏览器解码。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {buffer} = require('node:stream/consumers');
const {chromium} = require('playwright-core');

const source = pathToFileURL(path.join(__dirname, 'index.html')).href;
const stars = ['.#....','###...','.#....','....#.','...###','....#.'].join('');
const ink = '#007f69', white = '#ffffff', emptyLock = '#f1effa';

// 读取下载的字节，不从界面预览或编辑器数据推断 PNG 内容。
async function pixels(page, download) {
  const png = await buffer(await download.createReadStream());
  assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  return page.evaluate(async encoded => {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], {type:'image/png'}));
    const {width,height} = image;
    const ctx = new OffscreenCanvas(width,height).getContext('2d', {willReadFrequently:true});
    ctx.drawImage(image,0,0);
    image.close();
    const sample = (x,y) => {
      const rgba = ctx.getImageData(x,y,1,1).data;
      return '#' + Array.from(rgba, v => v.toString(16).padStart(2,'0')).join('');
    };
    // 双生星的 6×6 网格从 (552,848) 开始，每格 178 像素。分别检查格底与中央锁形。
    const cells = Array.from({length:36}, (_,i) => {
      const x = 552 + (i%6)*178, y = 848 + Math.floor(i/6)*178;
      return [sample(x+27,y+27), sample(x+89,y+89)];
    });
    return {width,height,cells};
  }, png.toString('base64'));
}

for (const mobile of [false,true]) {
  test((mobile ? '模拟触屏' : '桌面') + '：双生星题面与答案 PNG 逐格校验', async t => {
    const browser = await chromium.launch({channel:'chrome', headless:true});
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport:mobile ? {width:375,height:812} : {width:1366,height:820},
      hasTouch:mobile, isMobile:mobile, offline:true, serviceWorkers:'block', acceptDownloads:true
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (/^https?:/i.test(req.url())) errors.push('页面试图联网'); });
    page.setDefaultTimeout(8000);
    await page.goto(source);
    const by = selector => page.locator(selector);
    const press = selector => mobile ? by(selector).tap() : by(selector).click();

    await press('#library [data-pattern="twins"]');
    await press('#cards');
    assert.ok(await by('#sheetPreview').isHidden(), '多解题不应生成题卡');
    await press('#dismiss');
    await press('#suggest'); // 自动锁住第 1 行第 2 列的色块。
    await press('#pin');
    await by('#board').scrollIntoViewIfNeeded();
    const box = await by('#board > rect[stroke][fill="none"]').first().boundingBox();
    const x = box.x + box.width/12, y = box.y + box.height/12;
    if (mobile) await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    assert.match(await by('#counts').innerText(), /10 个色块.*2 个锁格/);

    await press('#cards');
    await by('#sheetPreview').waitFor();
    for (const kind of ['题面','答案']) {
      if (kind === '答案') await press('#sheetSolution');
      const [file] = await Promise.all([page.waitForEvent('download'), press('#saveSheet')]);
      assert.ok(file.suggestedFilename().includes(kind));
      assert.match(file.suggestedFilename(), /\.png$/i);
      const {width,height,cells} = await pixels(page,file);
      assert.deepEqual([width,height], [1754,2480]);
      const preview = await by('#sheetPreview').evaluate(async img => {
        await img.decode();
        return [img.naturalWidth,img.naturalHeight];
      });
      assert.deepEqual(preview, [width,height]);
      for (const [i,cell] of cells.entries()) {
        const filled = i===1 || (kind==='答案' && stars[i]==='#');
        const color = i===0 ? emptyLock : filled ? ink : white;
        const label = kind + ' 第' + (Math.floor(i/6)+1) + '行第' + (i%6+1) + '列';
        const center = i===0 ? '#46405f' : i===1 ? white : color;
        assert.deepEqual(cell, [color+'ff',center+'ff'], label);
      }
    }
    assert.deepEqual(errors, []);
  });
}
