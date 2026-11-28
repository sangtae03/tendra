/**
 * 화면 문구 모음(UX 라이팅 용어집). 같은 뜻은 항상 같은 말로 쓰기 위해 한곳에 모았다.
 * 규칙: 짧은 문장, 쉬운 낱말, 'EMG' 같은 기술 용어는 한글 설명과 함께.
 * '정상측', '환측' 대신 '측정 팔'(EMG 센서를 붙인 팔)과 '보조 손목'(모터가 돕는 손목)을 쓴다.
 * 의료 효과가 검증된 제품처럼 보이는 표현은 쓰지 않는다.
 */
import type { ConnectionStatus, Level, MotorState, StopReason } from './types';

export const levelLabel: Record<Level, string> = {
  rest: '휴식',
  weak: '약한 수축',
  strong: '강한 수축',
};

export const motorLabel: Record<MotorState, string> = {
  standby: '대기',
  assisting: '보조 동작 중',
  stopped: '정지',
  error: '연결 오류',
};

export const stopReasonLabel: Record<Exclude<StopReason, null>, string> = {
  user: '직접 정지했습니다',
  signal_invalid: '센서 신호가 없습니다',
  comm_lost: '앱 연결이 끊겨 정지했습니다',
  motor_fault: '모터 오류로 정지했습니다',
  internal_error: '장치 오류로 정지했습니다',
};

export const connectionLabel: Record<ConnectionStatus, string> = {
  disconnected: '연결 안 됨',
  connecting: '연결 중',
  connected: '연결됨',
  lost: '연결 끊김',
};

export const text = {
  appName: 'Tendra',
  /** 홈 맨 위에 크게 쓰는 기기 이름. 바꾸려면 여기 한 곳만 고치면 된다. */
  deviceName: "Sang's Tendra",
  demoMode: '데모 모드',
  demoCaption: '가상 신호로 시험 중입니다',
  deviceCaption: 'Raspberry Pi',
  trainingStart: '훈련 시작',
  trainingEnd: '훈련 종료',
  motorStop: '모터 정지',
  assistTitle: '보조 강도',
  assistHint: '허용된 안전 범위 안에서만 적용됩니다',
  assistApplying: '장치에 적용 중…',
  emgTitle: '최근 근육 활동',
  emgCaption: '최근 8초 · 실시간 근전도(EMG)',
  calibrationTitle: '보정',
  calibrationDone: '보정됨',
  calibrationDoneHint: '휴식과 수축 기준이 저장되어 있습니다',
  calibrationBusy: '보정 중',
  calibrationBusyHint: '안내에 따라 팔 힘을 빼거나 주세요',
  calibrationOffline: '장치에 연결되면 확인할 수 있습니다',
  previewTitle: '동작 미리보기',
  previewHint: '위의 그림만 움직입니다. 장치에는 아무 명령도 보내지 않습니다.',
  previewRest: '휴식',
  previewAssist: '보조',
  activityTitle: '근육 활성도',
  motorTitle: '모터 상태',
  todayCount: '오늘 동작',
  trainingTime: '훈련 시간',
  notCalibrated: '보정이 필요합니다',
  noSignal: '센서 신호가 없습니다',
  emptyHistory: '아직 기록이 없습니다',
  emptyHistoryHint: '홈에서 훈련을 시작하면 여기에 쌓입니다.',
  emptyWeek: '이 기간에는 훈련 기록이 없습니다',
  sampleNotice: '예시 기록이 섞여 있을 수 있어요',
} as const;

export const errorText = {
  notConnected: '장치에 연결되어 있지 않습니다.',
  timeout: '장치가 응답하지 않습니다.',
  badHost: 'IP 주소를 확인해 주세요. 예: 192.168.0.10',
  network: '장치에 연결하지 못했습니다. 같은 Wi-Fi인지 확인해 주세요.',
} as const;
