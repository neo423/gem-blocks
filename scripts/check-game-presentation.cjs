// Dev-server integration check. Configure Playwright as in check-mobile-layout.cjs.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const output = process.env.PLAYTEST_OUTPUT || 'tmp/game-presentation';

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 792 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/src/main.ts*', async route => {
      const response = await route.fetch();
      const body = await response.text();
      const probe = `const originalCreate = MATCH3_GAME_CONFIG.scene[0].prototype.create;
        MATCH3_GAME_CONFIG.scene[0].prototype.create = function () { window.__scene = this; return originalCreate.call(this); };\n`;
      await route.fulfill({ response, body: body.replace('new Phaser.Game(', probe + 'new Phaser.Game(') });
    });
    await page.goto(process.env.PLAYTEST_URL || 'http://127.0.0.1:5173/');
    await page.waitForFunction(() => window.__scene?.gems.size === 80);
    const mode = () => page.locator('#overlay').getAttribute('data-mode');
    const act = (action, level) => page.evaluate(([action, level]) => window.__scene.handleUiAction(action, level), [action, level]);

    // A new player goes from the menu to the first goal card, then straight into the level.
    await page.locator('#overlay-button').click();
    assert.equal(await mode(), 'goal');
    assert.equal(await page.locator('.goal-tile').count(), 1);
    await page.locator('#overlay-button').click();
    assert.equal(await page.locator('#ui-moves').innerText(), '20');
    assert.equal(await page.locator('#ui-goals li').count(), 1);
    await page.screenshot({ path: path.join(output, 'hud.png') });

    await page.locator('#pause-btn').click();
    assert.ok((await page.locator('#overlay-text').innerText()).includes('還有 20 步'));
    await page.locator('#overlay-button').click();

    // Actual four-run resolution produces the instructional notice.
    await page.evaluate(() => {
      const s = window.__scene;
      s.board = Array.from({ length: 10 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 6));
      s.board[0].fill(5, 0, 4);
      s.renderBoard();
      s.state = 'busy';
      s.resolveBoard(1);
    });
    await page.waitForFunction(() => document.querySelector('#buddy-text').textContent.includes('橫排'));
    await page.waitForFunction(() => window.__scene.state !== 'busy');

    // Winning shows stars and leads to the next goal; the map shows both levels.
    await page.evaluate(() => {
      const s = window.__scene;
      s.handleUiAction('pause');
      s.handleUiAction('play', 1);
      s.score = 1700;
      s.movesLeft = 5;
      s.completeLevel();
    });
    await page.waitForFunction(() => document.querySelector('#result-score').textContent === '2,200');
    assert.equal(await page.locator('#overlay-stars .is-on').count(), 2);
    await page.screenshot({ path: path.join(output, 'win.png') });
    await page.locator('#overlay-button').click();
    assert.equal(await page.locator('#overlay-title').innerText(), '第 2 關');
    await page.locator('#map-button').click();
    assert.equal(await page.locator('.map-node:enabled').count(), 2);
    assert.equal(await page.locator('#map-star-total').innerText(), '2 / 60');
    await page.screenshot({ path: path.join(output, 'map.png') });

    // Every result action must fit a small phone, with reduced motion settling at once.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => { window.__scene.adventure.unlocked = 20; });
    await act('play', 20);
    await page.evaluate(() => window.__scene.gameOver());
    assert.equal(await page.locator('.goal-row').count(), 2);
    const button = await page.locator('#map-button').boundingBox();
    assert.ok(button.y >= 0 && button.y + button.height <= 568, 'Result actions must fit small phones');
    await page.screenshot({ path: path.join(output, 'loss-small.png') });
    await page.evaluate(() => window.__scene.updateUi({ swapNotice: '十字閃電！' }));
    await page.waitForTimeout(100);
    assert.ok(await page.locator('#combo-toast').evaluate(e => Number(getComputedStyle(e).opacity) > 0.9),
      'Reduced-motion users must still be able to read the notice');
    assert.deepEqual(errors, []);
    console.log('PASS: goal card, HUD, pause, special notice, win, map, loss on a small phone and reduced motion.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
