// 발표용 PPT 만들기:  node build_deck.js <출력.pptx>
// 입력 자료는 emg-assist/submission/assets (앱 화면, 3D 사진, QR)와 raw (시연 영상) 에 있어야 한다.
const pptxgen = require('pptxgenjs');
const path = require('path');
const fs = require('fs');

const SKILL = process.env.PPTX_SKILL_DIR; // 있으면 theme 적용(applyTheme)에 쓴다
const OUT = process.argv[2];
const ROOT = path.resolve(__dirname, '..', '..', 'submission');
const A = (f) => path.join(ROOT, 'assets', f);
const R = (f) => path.join(ROOT, 'raw', f);

const THEME = {
  name: 'Tendra Dark',
  headFontFace: 'Malgun Gothic',
  bodyFontFace: 'Malgun Gothic',
  colors: {
    dk1: '0B0B0C', lt1: 'F4F4F6', dk2: '151517', lt2: '8F99AB',
    accent1: '7B9AF8', accent2: '0D9F91', accent3: 'F2545B', accent4: '2F66F8', accent5: 'C9D0DC', accent6: 'E5B567',
    hlink: '7B9AF8', folHlink: '8F99AB',
  },
};

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = 'Tendra 프로젝트 발표';
pres.subject = '근전도 기반 손목 보조 앱';
pres.company = 'Tendra';
const C = pres.SchemeColor;
const BORDER = '27272C';
const W = 13.333;
const MX = 0.6; // 좌우 여백

// ── 레이아웃(슬라이드 틀) ─────────────────────────────────────────────
pres.defineSlideMaster({
  title: 'TITLE',
  background: { color: C.text1 },
  objects: [],
});
pres.defineSlideMaster({
  title: 'CONTENT',
  background: { color: C.text1 },
  objects: [
    { text: { text: "Tendra · Sang's Tendra", options: { x: MX, y: 7.02, w: 5, h: 0.3, fontSize: 10, color: C.background2, margin: 0, isTextBox: true } } },
    {
      placeholder: {
        options: { name: 'title', type: 'title', x: MX, y: 0.38, w: W - 2 * MX, h: 0.85, fontSize: 34, bold: true, color: C.background1, align: 'left', valign: 'middle', margin: 0 },
        text: '',
      },
    },
  ],
  slideNumber: { x: W - MX - 0.6, y: 7.02, w: 0.6, h: 0.3, fontSize: 10, color: C.background2, align: 'right' },
});

// ── 도우미 ──────────────────────────────────────────────────────────
const T = (slide, text, o) => slide.addText(text, { isTextBox: true, margin: 0, color: C.background1, valign: 'top', ...o });

function card(slide, x, y, w, h, name, fill) {
  slide.addShape(pres.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.14, fill: { color: fill || C.text2 }, line: { color: BORDER, width: 1 }, objectName: name,
  });
}

function numCircle(slide, n, x, y, d, name) {
  slide.addShape(pres.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: C.accent1 }, line: { color: C.accent1, width: 0 }, objectName: name });
  slide.addText(String(n), { isTextBox: true, x, y, w: d, h: d, align: 'center', valign: 'middle', fontSize: d > 0.45 ? 18 : 14, bold: true, color: C.text1, margin: 0 });
}

function phone(slide, img, x, y, h, aspect, name) {
  // 휴대폰 틀: 둥근 사각형 안에 화면 캡처를 넣는다
  const w = h * aspect;
  slide.addShape(pres.ShapeType.roundRect, { x: x - 0.07, y: y - 0.07, w: w + 0.14, h: h + 0.14, rectRadius: 0.18, fill: { color: C.text2 }, line: { color: BORDER, width: 1.25 }, objectName: name + ' 틀' });
  slide.addImage({ path: img, x, y, w, h, objectName: name, altText: name });
  return w;
}

function bullets(slide, items, x, y, w, h, o = {}) {
  const runs = items.map((t, i) => ({ text: t, options: { bullet: { indent: 16 }, breakLine: i < items.length - 1, paraSpaceAfter: o.gap ?? 8 } }));
  T(slide, runs, { x, y, w, h, fontSize: o.size ?? 15, color: o.color ?? C.background1 });
}

let slideNo = 0;
function content(title, section, notes) {
  slideNo += 1;
  const s = pres.addSlide({ masterName: 'CONTENT', sectionTitle: section });
  s.addText(title, { placeholder: 'title' });
  if (notes) s.addNotes(notes);
  return s;
}

// ══ 1. 표지 ═══════════════════════════════════════════════════════════
pres.addSection({ title: '소개' });
{
  const s = pres.addSlide({ masterName: 'TITLE', sectionTitle: '소개' });
  s.addImage({ path: A('logo_transparent.png'), x: 0.9, y: 1.55, w: 2.2, h: 2.2, altText: 'Tendra 로고' });
  T(s, 'Tendra', { x: 3.3, y: 1.45, w: 6, h: 1.4, fontSize: 80, bold: true, valign: 'middle' });
  T(s, '근전도로 움직이는 손목 보조 앱', { x: 3.35, y: 2.95, w: 6.2, h: 0.6, fontSize: 26, color: C.accent5 });
  T(s, "Sang's Tendra · 대학 플랫폼 수업 최종 프로젝트", { x: 3.35, y: 3.65, w: 6.2, h: 0.4, fontSize: 16, color: C.background2 });
  const chips = ['React Native · Expo', 'Raspberry Pi · FastAPI', 'SQLite · WebSocket'];
  chips.forEach((c, i) => {
    const cx = 0.9 + i * 2.75;
    card(s, cx, 5.35, 2.55, 0.62, 'chip ' + (i + 1));
    T(s, c, { x: cx, y: 5.35, w: 2.55, h: 0.62, fontSize: 14, align: 'center', valign: 'middle', color: C.accent5 });
  });
  T(s, '의료 효과가 검증된 제품이 아닌 수업용 프로토타입입니다.', { x: 0.9, y: 6.55, w: 8, h: 0.35, fontSize: 12, color: C.background2 });
  phone(s, A('home_top.png'), 10.1, 0.9, 5.75, 1170 / 2532, '홈 화면');
  s.addNotes('안녕하세요. 근전도 신호로 한쪽 손목의 보조 모터를 움직이고, 그 기록을 안드로이드 앱에서 보는 프로젝트 Tendra를 소개합니다. 수업 주제 세 가지(생체신호, 모바일 플랫폼, DB)를 한 시스템으로 묶었습니다.');
}

// ══ 2. 문제와 목표 ═════════════════════════════════════════════════════
{
  const s = content('한쪽 손목을 다른 쪽 근육으로 돕습니다', '소개',
    '대상은 한쪽 손목 보조가 필요한 편마비 재활 사용자를 가정했습니다. 움직일 수 있는 쪽 팔의 근전도를 읽어 반대쪽 손목의 서보모터를 움직입니다. 수업용 프로토타입이라 의료 효과는 주장하지 않고, 시연은 모형 손목으로 합니다.');
  const rows = [
    ['문제', '한쪽 손목을 스스로 움직이기 어려운 편마비 재활 사용자를 가정했습니다. 반복 훈련과 기록이 필요합니다.'],
    ['아이디어', '움직일 수 있는 쪽 팔(측정 팔)의 근전도를 읽어, 반대쪽 보조 손목의 서보모터를 움직입니다.'],
    ['목표', '센서 신호, 모터 제어, 모바일 모니터링, 기록 저장·조회를 하나의 시스템으로 시연합니다.'],
  ];
  rows.forEach((r, i) => {
    const y = 1.55 + i * 1.62;
    card(s, MX, y, 6.9, 1.45, '카드 ' + r[0]);
    numCircle(s, i + 1, MX + 0.28, y + 0.33, 0.52, '번호 ' + (i + 1));
    T(s, r[0], { x: MX + 1.05, y: y + 0.2, w: 5.6, h: 0.4, fontSize: 18, bold: true, color: C.accent1 });
    T(s, r[1], { x: MX + 1.05, y: y + 0.62, w: 5.65, h: 0.75, fontSize: 15 });
  });
  card(s, 7.85, 1.55, 4.88, 4.7, '카드 3D 기기');
  s.addImage({ path: A('hero_front.png'), x: 7.95, y: 1.7, w: 4.68, h: 4.68 * 380 / 620, altText: '보조 손목 기기의 3D 모형' });
  T(s, '보조 손목 기기 (3D 모형)', { x: 8.1, y: 4.85, w: 4.4, h: 0.35, fontSize: 16, bold: true });
  T(s, '서보모터가 U자 클램프를 돌려 손목을 움직입니다.\n아대에 손을 끼워 고정합니다.', { x: 8.1, y: 5.25, w: 4.4, h: 0.85, fontSize: 14, color: C.accent5 });
  T(s, '수업용 프로토타입입니다. 시연은 사람에게 힘을 가하지 않는 모형 손목으로만 합니다.', { x: MX, y: 6.5, w: 12, h: 0.35, fontSize: 12, color: C.background2 });
}

// ══ 3. 시스템 구성 ═════════════════════════════════════════════════════
pres.addSection({ title: '시스템' });
{
  const s = content('센서에서 앱까지, 한 줄로 이어집니다', '시스템',
    '근전도 센서가 읽은 전압을 MCP3008이 디지털로 바꾸고, Raspberry Pi의 Python 프로그램이 활성도를 계산해 서보를 움직입니다. 같은 Pi가 Wi-Fi로 앱에 실시간 상태를 보내고 기록을 저장합니다. 센서와 ADC, 서보 모델은 정해지지 않아 가정한 값입니다.');
  const boxes = [
    ['표면 EMG 센서', '근육의 전기 신호를\n전압으로 출력'],
    ['ADC (MCP3008)', '아날로그를 디지털로\n바꿔 초당 200회 읽기'],
    ['Raspberry Pi', 'Python · FastAPI · SQLite\n신호 처리 · 모터 제어\n기록 저장'],
    ['서보모터', 'GPIO18로 제어, 0~30°\n보조 손목을 움직임'],
  ];
  const bw = 2.6, gap = 0.58;
  boxes.forEach((b, i) => {
    const x = MX + i * (bw + gap);
    const hl = i === 2;
    card(s, x, 1.55, bw, 1.75, '상자 ' + b[0], hl ? '1B1F2E' : undefined);
    T(s, b[0], { x: x + 0.2, y: 1.7, w: bw - 0.4, h: 0.4, fontSize: 18, bold: true, color: hl ? C.accent1 : C.background1 });
    T(s, b[1], { x: x + 0.2, y: 2.15, w: bw - 0.4, h: 1.05, fontSize: 14, color: C.accent5 });
    if (i < boxes.length - 1) {
      s.addShape(pres.ShapeType.rightArrow, { x: x + bw + 0.08, y: 2.25, w: gap - 0.16, h: 0.35, fill: { color: C.accent1 }, line: { color: C.accent1, width: 0 }, objectName: '화살표 ' + (i + 1) });
    }
  });
  // Pi ↔ 앱
  const piX = MX + 2 * (bw + gap);
  s.addShape(pres.ShapeType.upDownArrow, { x: piX + bw / 2 - 0.2, y: 3.4, w: 0.4, h: 0.85, fill: { color: C.accent2 }, line: { color: C.accent2, width: 0 }, objectName: '위아래 화살표' });
  T(s, 'Wi-Fi · WebSocket (상태 20Hz, 명령)\nREST (기록 조회)', { x: piX + bw / 2 + 0.35, y: 3.45, w: 5.2, h: 0.75, fontSize: 14, color: C.accent2, valign: 'middle' });
  card(s, 5.9, 4.35, 6.83, 2.2, '상자 스마트폰 앱');
  T(s, '스마트폰 앱', { x: 6.15, y: 4.5, w: 3, h: 0.4, fontSize: 18, bold: true, color: C.accent1 });
  T(s, 'React Native · Expo · TypeScript', { x: 8.55, y: 4.53, w: 4, h: 0.35, fontSize: 14, color: C.background2, align: 'right' });
  bullets(s, ['홈: 실시간 그래프, 활성도, 모터 상태, 3D 기기', '기록: 주간 요약과 일별 기록 (SQLite)', '설정: 장치 연결, EMG 보정, 데모 모드', '데모 장치: 하드웨어 없이 가상 신호로 동작'], 6.15, 5.0, 6.4, 1.5, { size: 14, gap: 4 });
  // 왼쪽 숫자
  const stats = [['20Hz', '상태 전송'], ['5초', '무응답이면 모터 정지'], ['0~30°', '서보 각도 범위']];
  stats.forEach((st, i) => {
    const y = 3.55 + i * 1.02;
    T(s, st[0], { x: MX, y, w: 2.3, h: 0.55, fontSize: 30, bold: true, color: C.accent1, valign: 'middle' });
    T(s, st[1], { x: MX + 2.35, y, w: 2.8, h: 0.55, fontSize: 14, color: C.accent5, valign: 'middle' });
  });
}

// ══ 4. 수업 주제 연결 ══════════════════════════════════════════════════
{
  const s = content('수업 주제 세 가지를 모두 담았습니다', '시스템',
    '과제 주제는 생체신호 활용, 모바일 플랫폼, 데이터베이스 구성과 활용입니다. 각각 센서와 신호 처리, 안드로이드 앱, SQLite 기록으로 구현했습니다.');
  const cols = [
    ['1', '생체신호 활용', ['표면 EMG 센서 → ADC → 신호 처리', '활성도(0~100%)와 3단계 판정', '개인별 보정: 휴식과 수축을 3초씩 측정', '서보모터로 보조 동작 제어'], 'server/emg_server/processing.py'],
    ['2', '모바일 플랫폼', ['React Native(Expo) · TypeScript 안드로이드 앱', 'WebSocket 실시간 그래프와 3D 기기', '하드웨어 없이 쓰는 데모 모드', 'APK 빌드 (arm64, 약 28MB)'], 'app/src/'],
    ['3', 'DB 구성과 활용', ['SQLite: TrainingSessions, EMGSamples', '날짜별 조회와 최근 7일 막대그래프', '데모 기록과 실측 기록을 파일로 분리', 'REST API로 기록 조회'], 'server/emg_server/db.py'],
  ];
  const cw = 3.95, g = 0.14;
  cols.forEach((c, i) => {
    const x = MX + i * (cw + g);
    card(s, x, 1.5, cw, 5.05, '카드 ' + c[1]);
    numCircle(s, c[0], x + 0.3, 1.78, 0.62, '번호 ' + c[0]);
    T(s, c[1], { x: x + 1.1, y: 1.78, w: cw - 1.3, h: 0.62, fontSize: 20, bold: true, valign: 'middle' });
    bullets(s, c[2], x + 0.3, 2.75, cw - 0.55, 3, { size: 15, gap: 10 });
    T(s, c[3], { x: x + 0.3, y: 6.05, w: cw - 0.55, h: 0.3, fontSize: 11, color: C.background2 });
  });
}

// ══ 5. 신호 처리와 제어 ═════════════════════════════════════════════════
{
  const s = content('신호가 모터 움직임이 되기까지', '시스템',
    '신호는 초당 200번 읽고, 부드럽게 만든 뒤 보정값으로 0에서 100퍼센트 활성도로 바꿉니다. 25퍼센트와 60퍼센트를 넘으면 약한 수축, 강한 수축으로 판정하고, 내려올 때는 15와 50 아래에서 바뀌게 해서 경계에서 떨리지 않게 합니다. 서보 각도는 최대 30도에 보조 강도를 곱하고, 약한 수축은 절반입니다. 변화 속도는 초당 90도 이하로 제한합니다.');
  const steps = [['읽기', 'ADC 200회/초'], ['포락선', '신호를 부드럽게'], ['활성도', '보정으로 0~100%'], ['3단계 판정', '히스테리시스'], ['서보 각도', '속도 제한 90°/s']];
  const sw = 2.3, sg = 0.155;
  steps.forEach((st, i) => {
    const x = MX + i * (sw + sg);
    card(s, x, 1.5, sw, 1.35, '단계 ' + st[0], i === 3 ? '1B1F2E' : undefined);
    T(s, st[0], { x: x + 0.15, y: 1.7, w: sw - 0.3, h: 0.4, fontSize: 18, bold: true, align: 'center', color: i === 3 ? C.accent1 : C.background1 });
    T(s, st[1], { x: x + 0.15, y: 2.22, w: sw - 0.3, h: 0.45, fontSize: 14, align: 'center', color: C.accent5 });
  });
  // 활성도 막대(구간)
  T(s, '활성도 3단계 판정 (기본값)', { x: MX, y: 3.3, w: 6, h: 0.4, fontSize: 18, bold: true });
  const bx = MX, by = 4.2, bwid = 7.3, bh = 0.75;
  const zones = [[0, 25, '휴식', C.background2, '2A2D36'], [25, 60, '약한 수축', C.accent1, '2B3A66'], [60, 100, '강한 수축', C.accent3, '5A2327']];
  zones.forEach((z, i) => {
    const x0 = bx + (bwid * z[0]) / 100, w0 = (bwid * (z[1] - z[0])) / 100;
    s.addShape(pres.ShapeType.rect, { x: x0, y: by, w: w0, h: bh, fill: { color: z[4] }, line: { color: BORDER, width: 1 }, objectName: '구간 ' + z[2] });
    T(s, z[2], { x: x0, y: by, w: w0, h: bh, fontSize: 15, bold: true, align: 'center', valign: 'middle', color: z[3] });
  });
  ['0', '25', '60', '100'].forEach((v, i) => {
    const pos = [0, 25, 60, 100][i];
    T(s, v + (i === 3 ? '%' : ''), { x: bx + (bwid * pos) / 100 - 0.4, y: by + bh + 0.08, w: 0.8, h: 0.3, fontSize: 12, align: 'center', color: C.background2 });
  });
  T(s, '올라갈 때: 25% 이상 → 약한 수축, 60% 이상 → 강한 수축', { x: MX, y: 5.5, w: 7.3, h: 0.35, fontSize: 15, color: C.accent5 });
  T(s, '내려올 때: 50% 미만 → 약한 수축, 15% 미만 → 휴식', { x: MX, y: 5.95, w: 7.3, h: 0.35, fontSize: 15, color: C.accent5 });
  T(s, '경계에서 값이 떨려도 상태가 계속 바뀌지 않게 하는 히스테리시스입니다.', { x: MX, y: 6.4, w: 7.3, h: 0.3, fontSize: 12, color: C.background2 });
  // 오른쪽 규칙
  card(s, 8.3, 3.3, 4.43, 3.4, '카드 서보 규칙');
  T(s, '서보 각도 규칙', { x: 8.55, y: 3.45, w: 4, h: 0.4, fontSize: 18, bold: true, color: C.accent1 });
  const rules = [['휴식', '0°'], ['약한 수축', '30° × 보조강도 × 0.5'], ['강한 수축', '30° × 보조강도']];
  rules.forEach((r, i) => {
    const y = 4.0 + i * 0.6;
    T(s, r[0], { x: 8.55, y, w: 1.55, h: 0.45, fontSize: 15, color: C.accent5, valign: 'middle' });
    T(s, r[1], { x: 10.1, y, w: 2.5, h: 0.45, fontSize: 15, bold: true, valign: 'middle' });
  });
  T(s, '보조강도는 앱 슬라이더(0~100%)입니다. 변화 속도는 초당 90° 이하로 제한합니다.', { x: 8.55, y: 5.85, w: 3.95, h: 0.75, fontSize: 13, color: C.background2 });
}

// ══ 6. 앱 홈 ═══════════════════════════════════════════════════════════
pres.addSection({ title: '앱' });
{
  const s = content('홈: 한 화면에서 모두 봅니다', '앱',
    '홈 화면입니다. 위에서부터 기기 이름과 연결 상태, 3D 기기, 최근 근육 활동 그래프, 근육 활성도와 모터 상태, 보정, 동작 미리보기, 보조 강도 슬라이더가 있고, 아래에 훈련 시작과 종료 버튼이 있습니다.');
  const w1 = phone(s, A('home_training.png'), MX + 0.1, 1.5, 5.4, 1170 / 2532, '훈련 중인 홈 화면');
  const w2 = phone(s, A('home_cards.png'), MX + 0.1 + w1 + 0.45, 1.5, 5.4, 780 / 1980, '홈 아래쪽 카드');
  const tx = MX + 0.1 + w1 + w2 + 1.05;
  const items = [
    ['기기 이름과 연결 상태', '데모 모드, 또는 Raspberry Pi 연결 상태와 응답 속도'],
    ['3D 기기', '실제 서보 각도를 따라 움직이고, 끌고 누를 수 있음'],
    ['최근 근육 활동', '최근 8초의 EMG 그래프, 강한 수축은 붉은색'],
    ['활성도와 모터 상태', '휴식·약한·강한 수축, 대기·보조 동작 중·정지·연결 오류'],
    ['보정, 동작 미리보기, 보조 강도', '슬라이더는 손을 뗄 때 한 번만 전송'],
  ];
  items.forEach((it, i) => {
    const y = 1.5 + i * 1.1;
    numCircle(s, i + 1, tx, y + 0.04, 0.46, '번호 ' + (i + 1));
    T(s, it[0], { x: tx + 0.65, y, w: W - MX - tx - 0.65, h: 0.4, fontSize: 16, bold: true });
    T(s, it[1], { x: tx + 0.65, y: y + 0.4, w: W - MX - tx - 0.65, h: 0.6, fontSize: 13, color: C.accent5 });
  });
}

// ══ 7. 3D 기기 ═════════════════════════════════════════════════════════
{
  const s = content('3D 기기: 끌어서 돌리고 눌러서 움직입니다', '앱',
    '홈 위쪽의 3D 기기입니다. 3D 라이브러리를 앱에 넣지 않고, Spline에서 미리 뽑은 사진 24장을 겹쳐 놓고 보이는 것만 바꿉니다. 평소에는 장치의 실제 서보 각도를 따라 움직입니다. 누르면 0도에서 30도까지 움직이는 모습을 보여 주지만 그림만 움직이고 장치에는 아무 명령도 보내지 않습니다.');
  card(s, MX, 1.5, 6.55, 5.1, '카드 사진');
  s.addImage({ path: A('turn_sheet.png'), x: MX + 0.12, y: 1.62, w: 6.31, h: 6.31 * 490 / 1600, altText: '돌리기 사진 8장' });
  T(s, '돌리기 사진 (16장 중 8장)', { x: MX + 0.2, y: 3.75, w: 6, h: 0.3, fontSize: 12, color: C.background2 });
  s.addImage({ path: A('move_sheet.png'), x: MX + 0.12, y: 4.15, w: 6.31, h: 6.31 * 490 / 1600, altText: '움직임 사진 8장' });
  T(s, '움직임 사진 (서보 0°에서 30°, 8장)', { x: MX + 0.2, y: 6.3, w: 6, h: 0.3, fontSize: 12, color: C.background2 });
  const items = [
    ['평소', '장치의 서보 각도(0~30°)를 따라 손목이 움직입니다.'],
    ['끌기', '가로로 끌면 360° 돌려 봅니다. 놓으면 조금 더 돌다 멈춥니다.'],
    ['누르기', '서보가 0°에서 30°까지 갔다 오는 모습을 보여 줍니다. 그림만 움직이고 장치에는 아무 명령도 보내지 않습니다.'],
  ];
  items.forEach((it, i) => {
    const y = 1.5 + i * 1.55;
    card(s, 7.4, y, 5.33, 1.4, '카드 ' + it[0]);
    numCircle(s, i + 1, 7.65, y + 0.45, 0.5, '번호 ' + (i + 1));
    T(s, it[0], { x: 8.4, y: y + 0.15, w: 4.2, h: 0.4, fontSize: 17, bold: true, color: C.accent1 });
    T(s, it[1], { x: 8.4, y: y + 0.55, w: 4.2, h: 0.8, fontSize: 13 });
  });
  T(s, '모형: Spline에서 직접 제작 · 사진 24장(약 350KB) · 앱에 3D 라이브러리 없음', { x: 7.4, y: 6.2, w: 5.33, h: 0.45, fontSize: 12, color: C.background2 });
}

// ══ 8. 기록과 설정 ═════════════════════════════════════════════════════
{
  const s = content('기록과 설정: 저장하고 다시 봅니다', '앱',
    '기록 화면은 주간 요약과 일별 기록, 그리고 그날 훈련의 상세 그래프를 보여 줍니다. 설정 화면에서는 데모 모드와 장치 연결을 바꾸고, 휴식과 수축을 3초씩 측정하는 EMG 보정을 합니다. 모터 정지 버튼과 데이터 초기화도 여기 있습니다.');
  const sh = 4.75, aspect = 780 / 1500;
  const caps = [['c_history_week.png', '주간 요약', '최근 7일의 동작 횟수와 평균 활성도'], ['c_history_days.png', '일별 기록', '날짜별 시간, 동작 횟수, 활성도, 보조 강도'], ['c_settings.png', '설정', '모드 선택, EMG 보정, 모터 정지']];
  caps.forEach((c, i) => {
    const colW = (W - 2 * MX) / 3;
    const imgW = sh * aspect;
    const x = MX + i * colW + (colW - imgW) / 2;
    phone(s, A(c[0]), x, 1.55, sh, aspect, c[1] + ' 화면');
    T(s, c[1], { x: MX + i * colW, y: 6.4, w: colW, h: 0.3, fontSize: 15, bold: true, align: 'center' });
    T(s, c[2], { x: MX + i * colW + 0.2, y: 6.68, w: colW - 0.4, h: 0.3, fontSize: 12, align: 'center', color: C.accent5 });
  });
}

// ══ 9. 데이터베이스 ═════════════════════════════════════════════════════
pres.addSection({ title: '데이터·통신' });
{
  const s = content('SQLite 두 테이블에 기록합니다', '데이터·통신',
    'Raspberry Pi의 SQLite에 훈련 한 번당 한 행을 TrainingSessions에 저장하고, 훈련 중 0.2초마다 EMGSamples에 샘플을 저장합니다. 샘플은 무제한으로 쌓이지 않게 주기를 정했습니다. 데모 기록과 실측 기록은 파일을 나눠서 평균과 최대값이 섞이지 않게 했습니다.');
  const head = (t) => ({ text: t, options: { bold: true, color: C.text1, fill: { color: C.accent1 }, fontSize: 13 } });
  const cell = (t, o = {}) => ({ text: t, options: { color: C.background1, fontSize: 13, ...o } });
  s.addTable(
    [
      [head('TrainingSessions'), head('내용')],
      [cell('id'), cell('훈련 고유 번호')], [cell('date, start_time'), cell('훈련 날짜와 시작 시간')], [cell('duration'), cell('훈련 시간(초)')],
      [cell('movement_count'), cell('보조 동작 횟수')], [cell('avg_emg, max_emg'), cell('평균·최대 근육 활성도(%)')], [cell('assist_level'), cell('보조 강도')],
    ],
    { x: MX, y: 1.5, w: 5.9, colW: [2.5, 3.4], rowH: 0.36, border: { type: 'solid', color: BORDER, pt: 1 }, fill: { color: C.text2 }, margin: [0, 0.12, 0, 0.12], valign: 'middle', objectName: '표 TrainingSessions' }
  );
  s.addTable(
    [
      [head('EMGSamples'), head('내용')],
      [cell('id, session_id'), cell('샘플 번호, 훈련 번호')], [cell('timestamp'), cell('측정 시간')], [cell('emg_value'), cell('측정 EMG 값')],
      [cell('activity'), cell('계산된 근육 활성도')], [cell('motor_state'), cell('모터 상태')],
    ],
    { x: MX, y: 4.5, w: 5.9, colW: [2.5, 3.4], rowH: 0.36, border: { type: 'solid', color: BORDER, pt: 1 }, fill: { color: C.text2 }, margin: [0, 0.12, 0, 0.12], valign: 'middle', objectName: '표 EMGSamples' }
  );
  const facts = [
    ['파일 분리', '실측 emg_real.db, 데모 emg_demo.db. 평균과 최대값이 섞이지 않습니다.'],
    ['샘플 저장', '훈련 중 0.2초마다 하나씩만 저장해서 무제한으로 쌓이지 않게 했습니다.'],
    ['조회', 'REST: 훈련 목록, 훈련 상세(샘플), 7일 요약. 앱은 현재 모드의 기록만 봅니다.'],
    ['삭제', '현재 모드의 기록만 지우고, 지우기 전에 확인 창을 띄웁니다.'],
  ];
  facts.forEach((f, i) => {
    const y = 1.5 + i * 1.3;
    card(s, 6.85, y, 5.88, 1.15, '카드 ' + f[0]);
    T(s, f[0], { x: 7.1, y: y + 0.14, w: 5.4, h: 0.35, fontSize: 16, bold: true, color: C.accent1 });
    T(s, f[1], { x: 7.1, y: y + 0.52, w: 5.4, h: 0.6, fontSize: 13, color: C.accent5 });
  });
  T(s, 'GET /api/sessions · /api/sessions/{id} · /api/summary/week · DELETE /api/data', { x: 6.85, y: 6.75, w: 5.88, h: 0.25, fontSize: 10, color: C.background2 });
}

// ══ 10. 통신과 안전 ════════════════════════════════════════════════════
{
  const s = content('연결이 끊겨도 모터는 안전하게 멈춥니다', '데이터·통신',
    '모터 제어는 앱이 아니라 Raspberry Pi가 독립적으로 합니다. 앱이 꺼지거나 연결이 끊기면 훈련 중 5초 안에 모터를 정지하고, 센서 신호가 유효하지 않아도 정지합니다. 앱의 보조 강도 슬라이더는 손을 뗄 때 한 번만 전송해서, 움직이는 중간 값이 모터 명령이 되지 않게 했습니다.');
  card(s, MX, 1.5, 5.4, 5.1, '카드 통신');
  T(s, '통신', { x: MX + 0.3, y: 1.7, w: 4.8, h: 0.4, fontSize: 20, bold: true, color: C.accent1 });
  const comm = [['서버 → 앱', 'state (초당 약 20회): EMG 값, 활성도, 3단계, 모터 상태, 훈련 시간'], ['앱 → 서버', 'ping 1초마다, 명령: 보조 강도, 훈련 시작·종료, 보정, 정지'], ['응답', '명령마다 ack. 서버가 실제 적용한 값을 알려 줌'], ['형식', 'WebSocket JSON, 같은 Wi-Fi 안에서만 사용 (로그인 없음)']];
  comm.forEach((c, i) => {
    const y = 2.25 + i * 1.05;
    T(s, c[0], { x: MX + 0.3, y, w: 1.35, h: 0.9, fontSize: 14, bold: true, color: C.accent5 });
    T(s, c[1], { x: MX + 1.7, y, w: 3.5, h: 0.95, fontSize: 13 });
  });
  const safety = [
    ['연결 끊김', '훈련 중 5초 넘게 앱 신호가 없으면 서버가 모터를 정지'],
    ['센서 이상', '센서 분리·포화·읽기 실패면 모터를 휴식 위치로 돌리고 정지'],
    ['보조 강도', '손을 뗄 때 한 번만 전송. 서버가 범위를 자르고 적용값을 응답'],
    ['각도 제한', '서보 0~30°, 변화 속도 초당 90° 이하'],
    ['모터 정지', '버튼 한 번으로 즉시 정지, 훈련 종료·저장. 새로 시작해야 해제'],
  ];
  T(s, '안전 규칙', { x: 6.3, y: 1.5, w: 5, h: 0.4, fontSize: 20, bold: true, color: C.accent2 });
  safety.forEach((sf, i) => {
    const y = 2.05 + i * 0.9;
    card(s, 6.3, y, 6.43, 0.78, '카드 ' + sf[0]);
    T(s, sf[0], { x: 6.5, y, w: 1.45, h: 0.78, fontSize: 14, bold: true, valign: 'middle', color: C.accent2 });
    T(s, sf[1], { x: 8.0, y, w: 4.6, h: 0.78, fontSize: 13, valign: 'middle' });
  });
}

// ══ 11. 시연 영상 ══════════════════════════════════════════════════════
pres.addSection({ title: '시연·검증' });
{
  const s = content('시연 영상 (2분 12초)', '시연·검증',
    '영상은 웹으로 띄운 앱과 가상 센서 모드의 Python 서버로 녹화했습니다. 홈 화면, 3D 기기, 보정, 훈련, 기록, 서버 연결, 연결 끊김과 자동 재연결 순서입니다. 실제 라즈베리 파이와 센서, 서보를 연결한 영상은 아닙니다.');
  s.addMedia({ type: 'video', path: R('demo_ppt.mp4'), cover: 'data:image/png;base64,' + fs.readFileSync(R('poster_frame.png')).toString('base64'), x: MX, y: 1.5, w: 8.2, h: 8.2 * 9 / 16, objectName: '시연 영상' });
  const steps = ['홈 화면과 데모 모드', '3D 기기: 누르기, 끌기', 'EMG 보정', '훈련: 활성도와 모터', '기록: 주간, 일별', 'Raspberry Pi 서버 연결', '연결 끊김, 자동 재연결', '소스코드와 정리'];
  T(s, '영상 순서', { x: 9.1, y: 1.5, w: 3.6, h: 0.4, fontSize: 18, bold: true, color: C.accent1 });
  bullets(s, steps, 9.1, 2.0, 3.65, 3.7, { size: 14, gap: 6 });
  card(s, MX, 6.35, W - 2 * MX, 0.55, '카드 안내');
  T(s, '웹 미리보기 화면과 가상 센서(simulate)로 녹화한 영상입니다. 실제 하드웨어와 폰 설치 실행은 아직 시험하지 못했습니다.', { x: MX + 0.25, y: 6.35, w: W - 2 * MX - 0.5, h: 0.55, fontSize: 13, color: C.accent6, valign: 'middle' });
}

// ══ 12. 검증 ═══════════════════════════════════════════════════════════
{
  const s = content('직접 확인한 것과 못 한 것', '시연·검증',
    '서버는 pytest 94개, 앱은 jest 163개가 통과했고 타입 검사 오류는 없습니다. 서버를 가상 센서 모드로 띄우고 앱을 연결해서 보정, 훈련, 기록 조회, 서버 강제 종료와 자동 재연결을 직접 확인했습니다. 실제 Raspberry Pi와 센서, 서보 연결과 폰에서 APK를 실행해 보는 것은 아직 못 했습니다.');
  const stats = [['94', '서버 자동 시험 통과\n(pytest)'], ['163', '앱 자동 시험 통과\n(jest)'], ['0', '타입 검사 오류\n(tsc)'], ['28MB', 'APK 크기\n(arm64 폰용)']];
  stats.forEach((st, i) => {
    const x = MX + i * 3.07;
    card(s, x, 1.5, 2.93, 1.9, '카드 ' + st[1].split('\n')[0]);
    T(s, st[0], { x, y: 1.62, w: 2.93, h: 0.85, fontSize: 48, bold: true, align: 'center', color: C.accent1, valign: 'middle' });
    T(s, st[1], { x: x + 0.1, y: 2.5, w: 2.73, h: 0.8, fontSize: 13, align: 'center', color: C.accent5 });
  });
  card(s, MX, 3.65, 6.0, 2.95, '카드 확인한 것');
  T(s, '확인한 것', { x: MX + 0.3, y: 3.8, w: 5, h: 0.4, fontSize: 18, bold: true, color: C.accent2 });
  bullets(s, ['서버를 가상 센서로 띄우고 앱과 연동: 연결, 보정, 훈련, 기록 조회', '서버 강제 종료 시 "연결 오류", 재시작하면 자동 재연결', '웹 미리보기에서 화면과 3D 조작 확인'], MX + 0.3, 4.3, 5.4, 2.2, { size: 15, gap: 10 });
  card(s, 6.73, 3.65, 6.0, 2.95, '카드 못 한 것');
  T(s, '아직 못 한 것', { x: 7.03, y: 3.8, w: 5, h: 0.4, fontSize: 18, bold: true, color: C.accent6 });
  bullets(s, ['실제 Raspberry Pi, 센서, ADC, 서보 연결 시험', '폰에 APK를 설치해 실행해 보기', '3D 돌리기 사진이 끊겨 보이는 문제의 해결 (재촬영 필요)'], 7.03, 4.3, 5.4, 2.2, { size: 15, gap: 10 });
}

// ══ 13. AI 활용 ════════════════════════════════════════════════════════
pres.addSection({ title: '마무리' });
{
  const s = content('AI와 어떻게 함께 만들었나', '마무리',
    '개발에는 Claude Code를 썼고 3D 모형은 Spline MCP로 만들었습니다. 요구사항 사양서와 디자인 방향, 3D 기기의 구조 설명과 검수, 안전 관련 결정은 제가 했고, 코드와 시험, 문서, 빌드, 3D 제작은 AI가 했습니다. 프롬프트 전문은 저장소의 문서에 있습니다.');
  const cols = [
    ['사람이 한 일', C.accent1, ['개발 사양서 작성 (목표, 기술, 화면, DB, 요구사항)', '디자인 방향 결정: 검정 배경, 전문가가 만든 듯 절제', '3D 기기 구조 설명과 검수 (U자 클램프, 서보, 손 모양)', '화면 확인과 수정 지시, 이름 결정(Tendra)']],
    ['AI(Claude Code)가 한 일', C.accent2, ['앱, 서버, DB, 데모 모드 코드와 자동 시험', '실행·하드웨어 연결 안내서, 통신 사양 문서', 'Spline로 3D 모형 제작과 사진 렌더링', 'APK 빌드, 시연 영상·발표 자료 제작']],
  ];
  cols.forEach((c, i) => {
    const x = MX + i * 4.1;
    card(s, x, 1.5, 3.95, 5.1, '카드 ' + c[0]);
    T(s, c[0], { x: x + 0.3, y: 1.7, w: 3.4, h: 0.4, fontSize: 18, bold: true, color: c[1] });
    bullets(s, c[2], x + 0.3, 2.3, 3.4, 4.2, { size: 15, gap: 14 });
  });
  card(s, 8.9, 1.5, 3.83, 5.1, '카드 프롬프트 기록');
  T(s, '프롬프트 기록', { x: 9.15, y: 1.7, w: 3.4, h: 0.4, fontSize: 18, bold: true, color: C.accent1 });
  T(s, '36건', { x: 9.15, y: 2.2, w: 3.4, h: 0.9, fontSize: 54, bold: true, valign: 'middle' });
  T(s, '사용한 프롬프트 원문을 시간순으로 모았고, 개발 사양서와 개발 프롬프트, 적용 프롬프트 19개를 전문으로 실었습니다.', { x: 9.15, y: 3.25, w: 3.4, h: 1.5, fontSize: 13, color: C.accent5 });
  T(s, 'docs/AI_프롬프트_기록_DRAFT.md', { x: 9.15, y: 5.15, w: 3.4, h: 0.5, fontSize: 12, color: C.accent1 });
  T(s, 'AI가 만든 결과는 자동 시험과 직접 실행으로 확인했습니다.', { x: 9.15, y: 5.7, w: 3.4, h: 0.7, fontSize: 12, color: C.background2 });
}

// ══ 14. 한계와 다음 단계 ═══════════════════════════════════════════════
{
  const s = content('한계와 다음 단계', '마무리',
    '한계는 세 가지입니다. 실제 하드웨어와 폰에서 시험하지 못했고, 3D 돌리기 사진이 끊겨 보이며, 의료 효과가 검증되지 않았습니다. 3D 사진은 카메라 원근 때문에 시점이 맞지 않아 실질적으로 8가지 시점뿐이었고, 같은 시점으로 48장 이상 다시 뽑을 계획입니다.');
  card(s, MX, 1.5, 6.0, 5.1, '카드 한계');
  T(s, '한계', { x: MX + 0.3, y: 1.7, w: 5, h: 0.4, fontSize: 20, bold: true, color: C.accent6 });
  bullets(s, ['실제 Raspberry Pi·센서·서보 연결과 폰 설치 실행을 시험하지 못했습니다.', '3D 돌리기 사진: 사진 카메라의 원근 때문에 칸마다 시점이 달라 실제로는 약 8가지 시점뿐이라 끊겨 보입니다.', '센서, ADC, 서보 모델은 가정한 값입니다(MCP3008 등). 서보의 신호 폭과 방향은 모델마다 다릅니다.', '의료 효과가 검증된 제품이 아닙니다.'], MX + 0.3, 2.3, 5.4, 4.2, { size: 16, gap: 14 });
  card(s, 6.73, 1.5, 6.0, 5.1, '카드 다음 단계');
  T(s, '다음 단계', { x: 7.03, y: 1.7, w: 5, h: 0.4, fontSize: 20, bold: true, color: C.accent2 });
  bullets(s, ['안내서 순서대로 실제 하드웨어를 연결하고 모형 손목에서 각도를 맞추기', '3D 사진을 같은 시점으로 48장 이상 다시 뽑아 매끄럽게 돌리기 (앱은 준비됨)', '폰에 APK를 설치해 화면과 조작 확인', '기록 CSV 내보내기, 훈련 중 화면 꺼짐 방지 (후보 기능)'], 7.03, 2.3, 5.4, 4.2, { size: 16, gap: 14 });
}

// ══ 15. 자료와 참고 ════════════════════════════════════════════════════
{
  const s = content('소스코드와 참고 자료', '마무리',
    '소스코드와 문서는 GitHub에 있습니다. 주소와 QR 코드를 확인해 주세요. 참고한 자료와 도구를 오른쪽에 정리했습니다.');
  card(s, MX, 1.5, 5.6, 5.1, '카드 GitHub');
  T(s, 'GitHub', { x: MX + 0.3, y: 1.7, w: 3, h: 0.4, fontSize: 20, bold: true, color: C.accent1 });
  T(s, 'github.com/sangtae03/tendra', { x: MX + 0.3, y: 2.2, w: 5.0, h: 0.5, fontSize: 20, bold: true, color: C.accent1, hyperlink: { url: 'https://github.com/sangtae03/tendra', tooltip: 'GitHub 저장소' } });
  s.addShape(pres.ShapeType.roundRect, { x: MX + 0.3, y: 2.95, w: 2.35, h: 2.35, rectRadius: 0.1, fill: { color: 'FFFFFF' }, line: { color: 'FFFFFF', width: 0 }, objectName: 'QR 바탕' });
  s.addImage({ path: A('qr_github.png'), x: MX + 0.4, y: 3.05, w: 2.15, h: 2.15, altText: 'GitHub 저장소 QR 코드' });
  T(s, 'app/ 앱 소스\nserver/ 서버\ndocs/ 문서·화면\ntools/ 제작 스크립트', { x: MX + 2.95, y: 3.0, w: 2.5, h: 2.3, fontSize: 13, color: C.accent5 });
  T(s, '실행·하드웨어 연결 안내서, 통신 사양, 3D 기기 제작법, AI 프롬프트 기록이 docs/에 있습니다.', { x: MX + 0.3, y: 5.5, w: 5.0, h: 0.9, fontSize: 13, color: C.background2 });
  card(s, 6.4, 1.5, 6.33, 5.1, '카드 참고 자료');
  T(s, '참고 자료와 도구', { x: 6.7, y: 1.7, w: 5.5, h: 0.4, fontSize: 20, bold: true, color: C.accent1 });
  const refs = [
    'Expo, React Native 공식 문서 (expo.dev, reactnative.dev)',
    'FastAPI, SQLite 공식 문서 (fastapi.tiangolo.com, sqlite.org)',
    'Pretendard 글꼴, SIL Open Font License (github.com/orioncactus/pretendard)',
    'Phosphor Icons, MIT 라이선스 (phosphoricons.com)',
    'Spline 3D 도구 (spline.design)',
    'UI 참고: Behance, Bionic Nova Prosthesis Management (이미지·이름·로고는 쓰지 않음)',
    '프롬프트 라이브러리 (prompt-library.topicnow.kr)',
    'Claude Code (Anthropic)',
  ];
  bullets(s, refs, 6.7, 2.25, 5.8, 4.3, { size: 13, gap: 7 });
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  if (SKILL) {
    const { applyTheme } = require(path.join(SKILL, 'scripts', 'apply_theme.js'));
    await applyTheme(OUT, THEME);
  }
  // 한글이 낱말 중간에서 줄바꿈되지 않도록 모든 문단에 eaLnBrk=0 (공백에서만 줄바꿈)
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT));
  const out = new JSZip(); // 폴더 항목은 일부 클라우드 편집기에서 문제가 되므로 파일만 옮겨 담는다
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name].dir) continue;
    if (/^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(name)) {
      const xml = await zip.file(name).async('string');
      out.file(name, xml.replace(/<a:pPr(?![^>]*eaLnBrk)/g, '<a:pPr eaLnBrk="0"').replace(/lang="en-US"/g, 'lang="ko-KR"'), { createFolders: false });
    } else {
      out.file(name, await zip.file(name).async('nodebuffer'), { createFolders: false });
    }
  }
  fs.writeFileSync(OUT, await out.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log('saved', OUT, 'slides:', slideNo + 1);
})();
