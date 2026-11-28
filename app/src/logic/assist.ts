/**
 * 보조 모터 제어 상태 기계. 서버(server/emg_server/controller.py)와 같은 규칙이다.
 *
 * - 모터는 훈련 중이고, 정지 래치가 없고, 신호가 유효할 때만 움직인다.
 * - 약한 수축: 최대 각도 × 보조 강도 × weakFraction / 강한 수축: 최대 각도 × 보조 강도.
 * - 각도 변화는 초당 maxSlewDegPerS 이하로 제한한다.
 * - 정지는 래치된다. 새로 훈련을 시작해야 풀린다. 센서 신호가 무효면 '오류'이고 신호가 돌아오면 자동으로 풀린다.
 */
import type { Level, MotorState, StopReason } from './types';

export interface AssistConfig {
  maxAssistAngleDeg: number;
  maxSlewDegPerS: number;
  weakFraction: number;
  maxAssistLevel: number;
  defaultAssistLevel: number;
  minMovementGapS: number;
}

export const DEFAULT_ASSIST_CONFIG: AssistConfig = {
  maxAssistAngleDeg: 30,
  maxSlewDegPerS: 90,
  weakFraction: 0.5,
  maxAssistLevel: 100,
  defaultAssistLevel: 50,
  minMovementGapS: 0.8,
};

export interface AssistOutput {
  motorState: MotorState;
  stopReason: StopReason;
  angle: number;
  targetAngle: number;
  countedMovement: boolean;
}

export class AssistController {
  assistLevel: number;
  trainingActive = false;
  latchedStop = false;
  latchedReason: StopReason = null;
  movementCount = 0;
  angle = 0;
  motorState: MotorState = 'standby';
  private prevLevel: Level | null = null;
  private lastCountT = Number.NEGATIVE_INFINITY;
  private lastT: number | null = null;

  constructor(private readonly cfg: AssistConfig = DEFAULT_ASSIST_CONFIG) {
    this.assistLevel = this.clampLevel(cfg.defaultAssistLevel);
  }

  private clampLevel(value: number): number {
    return Math.max(0, Math.min(this.cfg.maxAssistLevel, Math.round(value)));
  }

  setAssistLevel(value: number): number {
    this.assistLevel = this.clampLevel(value);
    return this.assistLevel;
  }

  startTraining(): void {
    this.trainingActive = true;
    this.latchedStop = false;
    this.latchedReason = null;
    this.movementCount = 0;
    this.prevLevel = null; // 시작 순간에 이미 힘을 주고 있어도 횟수로 세지 않는다
    this.lastCountT = Number.NEGATIVE_INFINITY;
  }

  endTraining(): void {
    this.trainingActive = false;
    this.prevLevel = null;
  }

  /** 모터를 멈추고 래치한다. 훈련도 끝난다. */
  emergencyStop(reason: StopReason = 'user'): void {
    this.latchedStop = true;
    this.latchedReason = reason;
    this.trainingActive = false;
    this.motorState = 'stopped';
    this.prevLevel = null;
  }

  step(now: number, level: Level, signalValid: boolean, calibrating = false): AssistOutput {
    const dt = this.lastT === null ? 0 : Math.max(0, now - this.lastT);
    this.lastT = now;
    let counted = false;
    let reason: StopReason = null;
    let target = 0;

    if (!signalValid) {
      this.motorState = 'error';
      reason = 'signal_invalid';
      this.prevLevel = null;
    } else if (this.latchedStop) {
      this.motorState = 'stopped';
      reason = this.latchedReason;
    } else if (calibrating || !this.trainingActive) {
      this.motorState = 'standby';
    } else {
      const assist = this.assistLevel;
      if (level === 'rest' || assist <= 0) {
        this.motorState = 'standby';
      } else {
        const fraction = level === 'weak' ? this.cfg.weakFraction : 1;
        target = this.cfg.maxAssistAngleDeg * (assist / 100) * fraction;
        this.motorState = 'assisting';
        if (this.prevLevel === 'rest' && now - this.lastCountT >= this.cfg.minMovementGapS) {
          this.movementCount += 1;
          this.lastCountT = now;
          counted = true;
        }
      }
      this.prevLevel = level;
    }

    const maxStep = this.cfg.maxSlewDegPerS * dt;
    const delta = target - this.angle;
    if (Math.abs(delta) <= maxStep) this.angle = target;
    else this.angle += delta > 0 ? maxStep : -maxStep;
    this.angle = Math.max(0, Math.min(this.cfg.maxAssistAngleDeg, this.angle));

    return {
      motorState: this.motorState,
      stopReason: reason,
      angle: this.angle,
      targetAngle: target,
      countedMovement: counted,
    };
  }
}
