/**
 * 디자인 토큰. 색, 글꼴, 크기, 여백은 모두 여기서만 정하고 화면 코드는 이름으로 가져다 쓴다.
 * 배경을 완전한 검정으로 바꾸려면 background 하나만 '#000000'으로 바꾸면 된다.
 *
 * 디자인 원칙: 효과로 꾸미지 않고 절제한다. 그림자·빛 번짐·그라데이션 면을 쓰지 않고,
 * 얇은 경계선과 글자의 크기·굵기 차이로 위계를 만든다. 색은 상태와 데이터를 말할 때만 쓴다.
 */
export const colors = {
  background: '#0B0B0C', // 모든 화면 배경
  card: '#151517', // 카드 배경
  cardBorder: '#27272C', // 카드 테두리 1px
  cardInner: '#1D1D21', // 카드 안쪽 작은 박스
  textPrimary: '#F4F4F6', // 제목, 핵심 수치 (순백 대신 아주 약간 낮춰 눈부심을 줄인다)
  textSecondary: '#8F99AB', // 보조 글씨, 라벨, 비활성
  // 그래프 선, 활성 탭, 선택된 아이콘. 색상각을 보라 쪽(OKLCH 278°)에서 파랑 쪽(267°)으로 옮겨
  // 기본 버튼의 파랑(264°)과 한 계열로 맞췄다. 이전 값: #8B93FF
  accent: '#7B9AF8',
  primaryButton: '#2F66F8', // 기본 버튼 배경(흰 글씨)
  connected: '#0D9F91', // 정상 연결
  strong: '#F2545B', // 그래프의 강한 수축 구간
  danger: '#EF4444', // 경고, 오류, 정지
  grid: '#222226', // 그래프 눈금선(아주 옅게)
  overlay: 'rgba(0,0,0,0.65)',
} as const;

/** 모서리는 한 가족으로 작게. 크게 둥근 모서리는 쓰지 않는다. */
export const radius = {
  card: 14,
  inner: 10,
  button: 10,
  pill: 999,
} as const;

/** 간격은 4의 배수 눈금만 쓴다. */
export const space = {
  screen: 20, // 화면 좌우 여백
  gap: 12, // 카드 사이 간격
  card: 16, // 카드 안쪽 여백
} as const;

export const sizes = {
  touch: 48, // 터치 영역 최소 크기
  button: 52, // 버튼 높이
  tabBar: 64,
} as const;

/** Pretendard 한 가지로 통일. 굵기마다 따로 불러오므로 fontWeight는 쓰지 않는다. */
export const fonts = {
  regular: 'Pretendard-Regular',
  medium: 'Pretendard-Medium',
  semibold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
} as const;

export type TextVariant =
  | 'heroTitle'
  | 'title'
  | 'screenTitle'
  | 'cardTitle'
  | 'value'
  | 'valueSmall'
  | 'status'
  | 'body'
  | 'label'
  | 'tab'
  | 'button'
  | 'axis';

interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  /** 숫자 폭을 같게 해서, 값이 바뀌어도 자리가 흔들리지 않게 한다 */
  fontVariant?: Array<'tabular-nums'>;
}

const tabular: Array<'tabular-nums'> = ['tabular-nums'];

/**
 * 글자 위계. 큰 글씨는 굵기를 한 단계 낮추고 자간을 살짝 좁혀서(‑) 묵직하지 않고 단정하게 보이게 한다.
 * 수치는 모두 같은 폭의 숫자(tabular)를 쓴다.
 */
export const typeScale: Record<TextVariant, TypeStyle> = {
  heroTitle: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.8 },
  title: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  screenTitle: { fontFamily: fonts.semibold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  cardTitle: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, letterSpacing: -0.1 },
  value: { fontFamily: fonts.semibold, fontSize: 26, lineHeight: 32, letterSpacing: -0.6, fontVariant: tabular },
  valueSmall: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 25, letterSpacing: -0.3, fontVariant: tabular },
  status: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, letterSpacing: -0.15 },
  label: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, letterSpacing: -0.1 },
  tab: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  button: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, letterSpacing: -0.2 },
  axis: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, fontVariant: tabular },
};
