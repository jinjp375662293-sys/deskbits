'use strict';
// node --test test-browser.cjs。需要本机已安装 Chrome 与 playwright-core。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

const source = path.join(__dirname, 'index.html');
const stars = ['.#....','###...','.#....','....#.','...###','....#.'].join('');

for (const mobile of [false, true]) {
  test((mobile ? '模拟触屏' : '桌面') + '：补锁格、试玩、下载并在新窗口解开双生星', async () => {
    const browser = await chromium.launch({channel:'chrome', headless:true});
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dotclue-'));
    const file = path.join(dir, 'challenge.html');
    const errors = [];
    async function open(filename) {
      const context = await browser.newContext({
        viewport:mobile ? {width:375, height:812} : {width:1366, height:820},
        isMobile:mobile, hasTouch:mobile, offline:true, acceptDownloads:true, serviceWorkers:'block'
      });
      context.on('request', req => {
        if (/^https?:/i.test(req.url())) errors.push('页面试图联网');
      });
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(8000);
      await page.goto(pathToFileURL(filename).href);
      const by = selector => page.locator(selector);
      const press = locator => mobile ? locator.tap() : locator.click();
      const click = selector => press(by(selector));
      const action = name => press(by('#buttons').getByRole('button',{name, exact:true}));
      const text = selector => by(selector).innerText();
      // 用实际渲染的棋盘外框换算格心，不直接写入游戏状态。
      async function cell(i) {
        await by('#board').scrollIntoViewIfNeeded();
        const box = await by('#board > rect[stroke][fill="none"]').first().boundingBox();
        const x = box.x + box.width * (i % 6 + 0.5) / 6;
        const y = box.y + box.height * (Math.floor(i / 6) + 0.5) / 6;
        if (mobile) await page.touchscreen.tap(x,y);
        else await page.mouse.click(x,y);
      }
      await by('#board').waitFor();
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
      return {page,by,press,click,action,text,cell};
    }

    try {
      const edit = await open(source);
      if (mobile) {
        await edit.click('#jumpLibrary');
        await edit.click('#newBtn');
        assert.equal(await edit.by('#newSize').inputValue(), '5');
        await edit.click('#dismiss');
      }
      await edit.click('#library [data-pattern="twins"]');
      assert.match(await edit.text('#statusText'), /不止一种/);
      assert.ok(await edit.by('#playNow').isDisabled());
      const numbers = () => edit.by('#board text').allTextContents();
      const before = await numbers();
      await edit.click('#compare');
      assert.equal(await edit.by('.miniBoards figure').count(), 2);
      await edit.click('#nextCell');
      assert.match(await edit.text('#chosenCell'), /1 行第 5 列.*留空/);
      await edit.action('补一个锁格');
      await edit.click('#playNow');
      assert.equal(await edit.text('#progressLabel'), '0 / 10');
      await edit.click('#editAgain');
      await edit.click('#undo');
      await edit.click('#compare');
      assert.match(await edit.text('#chosenCell'), /1 行第 2 列.*涂色/);
      await edit.action('补一个锁格');
      assert.deepEqual(await numbers(), before);
      assert.match(await edit.text('#counts'), /10 个色块.*1 个锁格/);
      assert.ok(await edit.by('#playNow').isEnabled());
      await edit.click('#undo');
      assert.ok(await edit.by('#playNow').isDisabled());
      await edit.click('#redo');
      await edit.click('#playNow');
      assert.equal(await edit.text('#progressLabel'), '1 / 10');

      // 故意错填一格。换色应保留本机试玩进度，但对方只能看到出题时的已知条件。
      await edit.cell(0);
      assert.equal(await edit.text('#progressLabel'), '2 / 10');
      await edit.click('#editAgain');
      await edit.press(edit.by('#swatches [aria-pressed="false"]').first());
      await edit.click('#playNow');
      assert.equal(await edit.text('#progressLabel'), '2 / 10');
      await edit.click('#shareBtn');
      const link = await edit.by('#shareText').inputValue();
      assert.match(link, /#p=[\w-]+$/);
      const pending = edit.page.waitForEvent('download');
      await edit.action('下载可玩网页');
      const download = await pending;
      assert.match(download.suggestedFilename(), /\.html$/);
      await download.saveAs(file);
      await edit.page.context().close();

      const guest = await open(file);
      assert.ok(await guest.by('#modes').isHidden());
      assert.equal(await guest.text('#title'), '双生星');
      assert.equal(await guest.text('#progressLabel'), '1 / 10');
      assert.equal(JSON.parse(await guest.by('#packet').textContent()), link.split('#p=')[1]);
      await guest.cell(0);
      await guest.click('#verify');
      assert.equal(await guest.text('#actHint'), '擦掉这格');
      await guest.click('#actHint');
      assert.equal(await guest.text('#progressLabel'), '1 / 10');
      await guest.click('#hint');
      assert.match(await guest.text('#actHint'), /填上这格|标记为空/);
      await guest.click('#whyHint');
      assert.equal(await guest.by('.options .strip').count(), 1);
      assert.equal(await guest.by('.options .target:not(.paint)').count(), 1);
      await guest.action('标记为空');
      await guest.click('#undo');
      assert.ok(await guest.by('#redo').isEnabled());
      assert.equal(await guest.text('#progressLabel'), '1 / 10');

      // 只填有色格，无需逐个标空。遇到已锁定的格子时，点击不能擦除它。
      for (let i = 0; i < stars.length; i++) {
        if (await guest.by('#modal').isVisible()) break;
        if (stars[i] === '#') await guest.cell(i);
      }
      await guest.by('#modal').waitFor();
      assert.match(await guest.text('#modalTitle'), /解开/);
      assert.equal(await guest.text('#progressLabel'), '10 / 10');

      // 和发给玩家的网页分开，画到一半的草稿也可以存盘、重开和撤销。
      const creator = await open(source);
      await creator.click('#library [data-pattern="twins"]');
      await creator.click('#pin');
      await creator.cell(0);
      await creator.cell(1);
      await creator.click('#draft');
      const saving = creator.page.waitForEvent('download');
      await creator.action('保存草稿');
      const draft = await saving;
      const buffer = fs.readFileSync(await draft.path());
      const data = JSON.parse(buffer);
      assert.equal(data.rows[0], '-@....');
      await creator.click('#dismiss');
      await creator.click('#library [data-pattern="heart"]');
      await creator.click('#draft');
      const load = bytes => creator.by('#draftFile').setInputFiles({
        name:'example.json', mimeType:'application/json', buffer:bytes
      });
      await load(Buffer.from('{"format":"dotclue-draft-1","rows":[]}'));
      await creator.by('#modalNote').waitFor();
      assert.equal(await creator.text('#title'), '心跳');
      await load(buffer);
      await creator.by('#modal').waitFor({state:'hidden'});
      assert.equal(await creator.text('#title'), '双生星');
      assert.match(await creator.text('#counts'), /10 个色块.*2 个锁格/);
      await creator.click('#undo');
      assert.equal(await creator.text('#title'), '心跳');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      fs.rmSync(file, {force:true});
      fs.rmdirSync(dir);
    }
  });
}

test('横屏键盘出题、平移、通关后标空和最长提示行', async t => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:640,height:360},offline:true,serviceWorkers:'block'});
  page.setDefaultTimeout(6000);
  const by = selector => page.locator(selector);
  const enter = selector => by(selector).press('Enter');
  const key = name => page.keyboard.press(name);
  const focused = () => page.evaluate(() => document.activeElement.id);
  await page.goto(pathToFileURL(source).href);
  await enter('#jumpLibrary');
  await key('Enter');
  await enter('#buttons .purple');
  assert.equal(await focused(),'board');
  await key('Space');
  assert.match(await by('#counts').innerText(),/^1 个色块/);
  await enter('#playNow');
  assert.equal(await focused(),'board');
  await enter('#focusView');
  await enter('#scale2');
  await enter('#pan');
  await by('#board').focus();
  await key('ArrowDown');
  await key('Space');
  assert.equal(await by('#progressLabel').innerText(),'0 / 1');
  await key('1');
  await key('Space');
  assert.match(await by('#modalTitle').innerText(),/解开/);
  await enter('#buttons button:first-child');
  await key('Escape');
  await by('#board').focus();
  await key('ArrowRight');
  await key('x');
  assert.ok(await by('#modal').isHidden());
  assert.equal(await by('#progressLabel').innerText(),'1 / 1');
  await enter('#editAgain');
  await enter('#draft');
  const draft = {format:'dotclue-draft-1',title:'第十五格',color:'#007f69',
    rows:['--------------#',...Array(14).fill('#'.repeat(15))]};
  await by('#draftFile').setInputFiles({
    name:'wide.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(draft))
  });
  await by('#modal').waitFor({state:'hidden'});
  await enter('#playNow');
  await enter('#hint');
  await enter('#whyHint');
  assert.match(await by('.proof').innerText(),/第 15 格/);
  assert.equal(await by('.patterns .target:last-child').count(),2);
  for (const row of await by('.patterns').all()) {
    assert.ok(await row.evaluate(el => {
      const last = el.querySelector('.target').getBoundingClientRect();
      return last.right + 2 <= el.getBoundingClientRect().left + el.clientWidth
        && el.scrollWidth <= el.clientWidth + 1;
    }));
  }
});
