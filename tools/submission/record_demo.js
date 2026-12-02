// 시연 영상 녹화: 웹으로 띄운 앱을 헤드리스 Chrome으로 직접 조작하면서 1920x1080 화면을 녹화한다.
//
// 사용법 (emg-assist/tools/submission 에서):
//   set WEBDIST=<npx expo export --platform web 로 만든 폴더>
//   set VENV_PY=<서버용 가상환경의 python.exe>
//   node record_demo.js <출력.mp4>
//
// 화면의 앱은 웹 미리보기이고, 신호는 서버의 simulate(가상 센서) 모드나 앱의 데모 모드입니다.
// 실제 Raspberry Pi·센서·서보를 연결한 영상이 아닙니다. 화면 아래에 그 사실을 적어 둡니다.
const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const QRCode = require('qrcode');

const WEBDIST = process.env.WEBDIST;
const VENV_PY = process.env.VENV_PY;
const OUT = process.argv[2];
if (!WEBDIST || !VENV_PY || !OUT) {
  console.error('WEBDIST, VENV_PY 환경 변수와 출력 파일 경로가 필요합니다.');
  process.exit(1);
}
const HERE = __dirname;
const SERVER_DIR = path.resolve(HERE, '..', '..', 'server');
const DATA = path.join(path.dirname(OUT), '_demo_server_data');
const PORT = 8101;
const GITHUB = 'https://github.com/sangtae03/tendra';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.otf': 'font/otf', '.ttf': 'font/ttf', '.css': 'text/css', '.wasm': 'application/wasm' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      let file;
      if (p === '/stage.html') file = path.join(HERE, 'demo', 'stage.html');
      else if (p.startsWith('/demo/')) file = path.join(HERE, p);
      else file = path.join(WEBDIST, p === '/' ? 'index.html' : p);
      fs.readFile(file, (err, buf) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(buf);
      });
    });
    srv.listen(PORT, () => resolve(srv));
  });
}

function startServer() {
  const child = spawn(VENV_PY, ['-m', 'emg_server', '--mode', 'simulate', '--port', '8765', '--data-dir', DATA, '--log-level', 'warning'], { cwd: SERVER_DIR });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  return child;
}

(async () => {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.rmSync(DATA, { recursive: true, force: true });
  await QRCode.toFile(path.join(HERE, 'demo', 'qr.png'), GITHUB, { margin: 1, width: 600, color: { dark: '#0B0B0C', light: '#FFFFFF' } });

  const srv = await serve();
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--font-render-hinting=none', '--window-size=1920,1080'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message.slice(0, 200)));
  await page.goto(`http://localhost:${PORT}/stage.html`, { waitUntil: 'networkidle0' });
  await sleep(2500);

  const app = () => page.frames().find((f) => f !== page.mainFrame());
  const clickIn = async (label) => {
    for (const h of await app().$$(`[aria-label="${label}"]`)) {
      const b = await h.boundingBox();
      if (b && b.width > 0 && b.height > 0) { await h.click(); return; }
    }
    throw new Error('보이는 요소 없음: ' + label);
  };
  const textIn = () => app().evaluate(() => document.body.innerText);
  const total = 9;
  const scene = async (n, title, body, tags) => {
    await page.evaluate((s) => window.setScene(s), { step: `STEP ${n} / ${total}`, count: `${n} / ${total}`, title, body, tags });
    await sleep(750);
  };
  const heroBox = async () => {
    const h = await app().$('[aria-label^="Sang"]');
    return h.boundingBox();
  };

  const recorder = await page.screencast({ path: OUT, format: 'mp4', fps: 30, overwrite: true });
  const t0 = Date.now();
  const mark = (name) => console.log(String(((Date.now() - t0) / 1000).toFixed(1)).padStart(6), name);

  // ── 0. 시작 화면
  await sleep(4200);
  await page.evaluate(() => window.setIntro(false));
  await sleep(900);

  // ── 1. 홈
  mark('1 홈');
  await scene(1, '홈 화면', '앱을 열면 <em>데모 모드</em>로 시작합니다.<br>센서가 없어도 가상 신호로 모든 기능을 써 볼 수 있어요.', ['데모 모드', '실시간 EMG 그래프', '근육 활성도 · 모터 상태']);
  await sleep(5500);

  // ── 2. 3D 기기: 누르기
  mark('2 3D 누르기');
  await scene(2, '3D 기기를 눌러 보기', '기기를 누르면 서보가 <em>0°에서 30°</em>까지 움직이는 모습을 보여 줍니다.<br>그림만 움직이고, 장치에는 아무 명령도 보내지 않아요.', ['누르기 → 동작 미리보기', '평소엔 실제 서보 각도를 따라 움직임']);
  await sleep(500);
  let b = await heroBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await sleep(2600);

  // ── 3. 3D 기기: 끌어서 돌리기
  mark('3 3D 끌기');
  await scene(3, '끌어서 돌려 보기', '가로로 끌면 <em>360°</em> 돌려서 볼 수 있어요.<br>손을 놓으면 조금 더 돌다가 멈춥니다.', ['끌기 → 회전', '서보 · U자 클램프 · 아대 · 손']);
  await sleep(300);
  b = await heroBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  await page.mouse.move(cx - 120, cy);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.mouse.move(cx - 120 + i * 8, cy); await sleep(18); }
  await page.mouse.up();
  await sleep(1600);
  await page.mouse.move(cx + 120, cy);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.mouse.move(cx + 120 - i * 8, cy); await sleep(18); }
  await page.mouse.up();
  await sleep(3500); // 모터가 움직이지 않으면 그대로 있고, 눌러서 동작을 보면 정면으로 돌아옴

  // ── 4. 설정: 예시 기록, 보정
  mark('4 보정');
  await scene(4, 'EMG 보정', '<em>휴식</em>과 <em>수축</em>을 3초씩 측정해서<br>사람마다 다른 기준을 저장합니다.', ['설정 → EMG 보정', '개인별 활성도 기준']);
  await clickIn('설정'); await sleep(1200);
  await clickIn('예시 기록 채우기'); await sleep(1500);
  await clickIn('휴식 상태 측정'); await sleep(4700);
  await clickIn('근육 수축 측정'); await sleep(5200);

  // ── 5. 훈련
  mark('5 훈련');
  await clickIn('홈'); await sleep(900);
  await scene(5, '훈련 시작', '근육 활성도를 <em>휴식 · 약한 수축 · 강한 수축</em>으로 나누고<br>수축할 때 보조 모터(서보)가 움직입니다.', ['실시간 근육 활동 그래프', '모터 상태 · 보조 각도', '오늘 동작 횟수 · 훈련 시간']);
  await clickIn('훈련 시작'); await sleep(15000);
  await clickIn('훈련 종료'); await sleep(2200);

  // ── 6. 기록
  mark('6 기록');
  await scene(6, '훈련 기록', '끝난 훈련은 <em>SQLite</em>에 저장되고<br>주간 요약과 날짜별 기록으로 다시 볼 수 있어요.', ['주간 막대그래프', '일별 기록', '데모 기록과 실측 기록 분리 저장']);
  await clickIn('기록'); await sleep(3500);
  await app().evaluate(() => { const t = [...document.querySelectorAll('[role="tab"]')].find((e) => e.textContent.includes('일별 기록')); t && t.click(); });
  await sleep(2600);
  const first = await app().$('[aria-label$="기록 열기"]');
  if (first) { await first.click(); await sleep(3500); }

  // ── 7. 실제 서버에 연결
  mark('7 서버 연결');
  const server = startServer();
  await scene(7, 'Raspberry Pi 서버에 연결', 'Python 서버(FastAPI)에 <em>WebSocket</em>으로 연결합니다.<br>여기서는 PC에서 가상 센서 모드로 서버를 켰어요.', ['WebSocket 실시간 상태 20Hz', 'REST 기록 조회', '가상 센서 (simulate)']);
  await sleep(2500);
  await clickIn('설정'); await sleep(1000);
  await app().evaluate(() => [...document.querySelectorAll('[role="button"]')].find((e) => e.textContent === '장치 연결').click());
  await sleep(600);
  await app().type('[aria-label="Raspberry Pi IP 주소"]', '127.0.0.1', { delay: 60 });
  await app().focus('[aria-label="포트"]');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
  await page.keyboard.type('8765', { delay: 60 });
  await sleep(500);
  await clickIn('연결'); await sleep(3500);
  if (!(await textIn()).includes('연결됨')) throw new Error('서버에 연결하지 못했습니다');
  await clickIn('휴식 상태 측정'); await sleep(4600);
  await clickIn('근육 수축 측정'); await sleep(5000);
  await clickIn('홈'); await sleep(1000);
  await clickIn('훈련 시작'); await sleep(9000);

  // ── 8. 연결이 끊기면 모터를 멈춘다
  mark('8 안전 정지');
  await scene(8, '연결이 끊기면 스스로 정지', '앱이 꺼지거나 연결이 끊기면 <em>장치(서버)가 스스로 모터를 정지</em>합니다.<br>서버를 다시 켜면 앱이 자동으로 다시 연결해요.', ['끊김 → 모터 정지', '센서 신호가 없어도 정지', '자동 재연결']);
  await sleep(1500);
  server.kill();
  await sleep(7500);
  const server2 = startServer();
  await sleep(14000);
  const txt = await textIn();
  console.log('reconnected:', txt.includes('연결됨'));
  if (!txt.includes('연결됨')) throw new Error('자동 재연결이 확인되지 않았습니다');

  // ── 9. 끝
  mark('9 끝');
  await scene(9, '정리', '앱, 서버, 문서를 모두 <em>GitHub</em>에 올렸습니다.<br>다음 단계는 실제 하드웨어 연결 시험이에요.', ['React Native · Expo · TypeScript', 'Python · FastAPI · SQLite', 'APK 빌드']);
  await sleep(3500);
  await page.evaluate(() => window.setOutro(true));
  await sleep(7500);
  server2.kill();

  await recorder.stop();
  mark('끝');
  console.log('logs:', logs.slice(0, 5));
  await browser.close();
  srv.close();
  fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
