const { chromium } = require('playwright-core');
const path = require('path'), fs = require('fs');
(async () => {
  const fps = 30, out = path.join(__dirname, 'mframes');
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--allow-file-access-from-files'] });
  const pg = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await pg.goto('file://' + path.join(__dirname, 'motion.html'));
  await pg.evaluate(() => document.fonts.ready);
  const total = await pg.evaluate(() => window.TOTAL);
  const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null;
  const ts = only || [...Array(Math.round(total * fps)).keys()].map(i => i / fps);
  for (let i = 0; i < ts.length; i++) {
    await pg.evaluate((t) => window.render(t), ts[i]);
    await pg.screenshot({ path: path.join(out, (only ? 'chk_' : 'f_') + String(i).padStart(4, '0') + (only ? '.png' : '.jpg')), type: only ? 'png' : 'jpeg', quality: only ? undefined : 95 });
  }
  await b.close();
  console.log('frames', ts.length);
})();
