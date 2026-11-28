/** 장치 상태와 연결 상태를 합쳐 화면에 보여 줄 내용을 정한다. (화면 코드에서 분기를 줄이기 위한 곳) */
import type { IconName } from '../components/iconPaths';
import { colors } from '../theme/tokens';
import { connectionLabel, stopReasonLabel, text } from './messages';
import type { ConnectionInfo, DeviceState, Level, MotorState } from './types';

export interface MotorView {
  state: MotorState;
  /** 상태 아래에 붙는 이유 설명. 없으면 null */
  reason: string | null;
}

export function motorView(kind: 'demo' | 'remote' | null, conn: ConnectionInfo, d: DeviceState | null): MotorView {
  if (kind === 'remote' && conn.status !== 'connected') {
    return {
      state: 'error',
      reason: conn.status === 'disconnected' ? '장치에 연결되어 있지 않습니다' : '장치 연결이 끊겼습니다',
    };
  }
  if (!d) return { state: 'standby', reason: null };
  if (d.motorState === 'error') {
    return { state: 'error', reason: d.signal === 'invalid' ? text.noSignal : '장치 오류' };
  }
  if (d.motorState === 'stopped') {
    return { state: 'stopped', reason: d.stopReason ? stopReasonLabel[d.stopReason] : null };
  }
  return { state: d.motorState, reason: null };
}

export const motorStyle: Record<MotorState, { color: string; icon: IconName }> = {
  standby: { color: colors.textSecondary, icon: 'pause-circle' },
  assisting: { color: colors.accent, icon: 'play-circle' },
  stopped: { color: colors.danger, icon: 'stop-circle' },
  error: { color: colors.danger, icon: 'warning' },
};

export const levelColor = (level: Level): string =>
  level === 'strong' ? colors.strong : level === 'weak' ? colors.accent : colors.textSecondary;

export interface ConnectionView {
  label: string;
  color: string;
  caption: string;
}

/** 홈 위쪽의 "연결됨 / Raspberry Pi" 같은 상태 표시 */
export function connectionView(kind: 'demo' | 'remote' | null, conn: ConnectionInfo): ConnectionView {
  if (kind === 'demo') return { label: text.demoMode, color: colors.connected, caption: text.demoCaption };
  const label = connectionLabel[conn.status];
  const color =
    conn.status === 'connected'
      ? colors.connected
      : conn.status === 'connecting'
        ? colors.accent
        : colors.danger;
  return { label, color, caption: text.deviceCaption };
}

/** 지연 시간(ms)을 짧은 글자로. 아직 못 쟀으면 '—' */
export const latencyLabel = (ms: number | null): string => (ms === null ? '—' : `${Math.round(ms)}ms`);
