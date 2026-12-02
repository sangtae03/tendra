// 발표 자료에 넣을 앱 화면 캡처. 웹으로 띄운 앱(데모 모드)을 헤드리스 Chrome으로 조작해서 저장한다.
//   set WEBDIST=<npx expo export --platform web 로 만든 폴더>
//   node shoot_screens.js <출력 폴더>
const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const WEBDIST = process.env.WEBDIST;
const OUT = process.argv[2];
const PORT = 8102;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.otf': 'font/otf', '.ttf': 'font/ttf', '.wasm': 'application/wasm' };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = http.createServer((req, res) => {
    if (process.env.DEBUG_REQ) console.log(req.method, req.url);
    const p = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(WEBDIST, p === '/' ? 'index.html' : p);
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  await new Promise((r) => srv.listen(PORT, r));

  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox', '--font-render-hinting=none'] });
  const page = await browser.newPage();
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') });
  const click = async (label) => {
    for (const h of await page.$$(`[aria-label="${label}"]`)) {
      const b = await h.boundingBox();
      if (b && b.width > 0 && b.height > 0) { await h.click(); return; }
    }
    throw new Error('보이는 요소 없음: ' + label);
  };
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3 });
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0' });
  await sleep(3000);
  await shot('home_top');

  // 설정 → 예시 기록 → 보정
  await page.setViewport({ width: 390, height: 1500, deviceScaleFactor: 2 });
  await click('설정'); await sleep(700);
  await click('예시 기록 채우기'); await sleep(900);
  await click('휴식 상태 측정'); await sleep(4500);
  await click('근육 수축 측정'); await sleep(5200);
  await shot('settings');

  // 홈 전체
  await page.setViewport({ width: 390, height: 1480, deviceScaleFactor: 2 });
  await click('홈'); await sleep(6500);
  await shot('home_full');

  // 훈련 중
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3 });
  await sleep(400);
  await click('훈련 시작'); await sleep(10500);
  await shot('home_training');
  await click('훈련 종료'); await sleep(1200);

  // 기록
  await page.setViewport({ width: 390, height: 1100, deviceScaleFactor: 2 });
  await click('기록'); await sleep(1500);
  await shot('history_week');
  await page.evaluate(() => { const t = [...document.querySelectorAll('[role="tab"]')].find((e) => e.textContent.includes('일별 기록')); t && t.click(); });
  await sleep(1200);
  await shot('history_days');
  const first = await page.$('[aria-label$="기록 열기"]');
  if (first) { await first.click(); await sleep(1800); await shot('history_detail'); }

  await browser.close();
  srv.close();
  console.log('saved to', OUT);
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
