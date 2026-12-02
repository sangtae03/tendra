// 포스터(A1, 594x841mm) HTML을 PDF와 PNG로 저장한다.  node render_poster.js <출력 폴더>
const puppeteer = require('puppeteer-core');
const path = require('path');
const { pathToFileURL } = require('url');
const OUT = process.argv[2];
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 2245, height: 3179, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(__dirname, 'poster', 'poster.html')).href, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 800));
  const m = await page.evaluate(() => {
    const b = document.body;
    const kids = [...b.children].map((c) => [c.className || c.tagName, Math.round(c.getBoundingClientRect().top), Math.round(c.getBoundingClientRect().bottom)]);
    return { scrollH: b.scrollHeight, clientH: b.clientHeight, kids };
  });
  console.log(JSON.stringify(m));
  await page.pdf({ path: path.join(OUT, 'Tendra_포스터_A1.pdf'), width: '594mm', height: '841mm', printBackground: true, preferCSSPageSize: true });
  await page.setViewport({ width: 2245, height: 3179, deviceScaleFactor: 2 });
  await page.screenshot({ path: path.join(OUT, 'Tendra_포스터_A1.png') });
  await browser.close();
})();
