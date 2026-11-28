import React, { memo, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { Image, PanResponder, StyleSheet, View } from 'react-native';

import {
  angleToMoveIndex,
  blendAngle,
  clamp,
  decayVelocity,
  DEG_PER_PX,
  easeInOut,
  isTap,
  MAX_ANGLE,
  motionFraction,
  MOTION_MS,
  moveBlend,
  normalizeYaw,
  shortestYawDelta,
  STOP_VELOCITY,
  TAP_SLOP,
  TURN_STEP_DEG,
  turnBlend,
  turnIndexFromYaw,
  yawFromDrag,
  type Blend,
} from '../logic/hero';
import { colors, space } from '../theme/tokens';
import { AppText } from './AppText';
import { FRAME_ASPECT, MOVE_SOURCES, TURN_SOURCES } from './heroFrames';
import { Icon } from './Icon';

export interface HeroHandle {
  /** 서보가 0°에서 30°까지 갔다가 돌아오는 모습을 보여 준다(그림만 움직이고 장치에는 아무것도 보내지 않는다) */
  playMotion: () => void;
  /** 정해진 각도의 자세까지 움직여 보여 주고 거기서 멈춘다. 0°이면 원래 모습으로 돌아간다. */
  previewAngle: (deg: number) => void;
}

interface Props {
  /** 지금 서보 각도(도). 장치에 연결되어 있지 않으면 0 */
  angle: number;
  /** 그림이 차지할 가로 길이(dp). 세로는 그림 비율에 맞춘다. */
  width: number;
  ref?: React.Ref<HeroHandle>;
}

/** 지금 화면에 보이는 것: 어느 묶음의 어느 사진 두 장을 어떻게 겹쳤는가 */
interface Shown extends Blend {
  kind: 'turn' | 'move';
}

/** 모터가 움직이는 동안 다른 쪽을 보고 있으면 이 시간이 지난 뒤 정면으로 돌아온다(ms) */
const RETURN_MS = 2500;
/** 미리보기 상태에서 실제 각도가 이만큼 달라지면 미리보기를 끝내고 실제 값을 따른다(도) */
const RELEASE_DEG = 3;

/**
 * 그림 보여 주기를 이끄는 작은 상태 기계. 화면을 다시 그리는 일(setShown)만 React에 맡기고
 * 나머지(끌기, 관성, 움직임 재생, 정면으로 돌아오기)는 여기서 다룬다.
 *
 * 규칙: 평소에는 장치의 실제 각도를 따른다. 사용자가 끌거나 눌러서 '미리보기'를 하는 동안에는
 * 실제 값으로 덮어쓰지 않는다. 미리보기는 그림만 바꾸고 장치에는 아무 명령도 보내지 않는다.
 */
function createController(setShown: (s: Shown) => void, setPreview: (p: boolean) => void) {
  let yaw = 0;
  let angle = 0;
  let shownAngle = 0; // 움직임 사진으로 보여 주고 있는 서보 각도(도)
  let current: Shown = { kind: 'turn', a: 0, b: 0, w: 0 };
  let raf: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let holding = false;
  let holdBase = 0;
  let dragging = false;
  let startYaw = 0;

  const show = (kind: Shown['kind'], b: Blend) => {
    if (current.kind === kind && current.a === b.a && current.b === b.b && current.w === b.w) return;
    current = { kind, ...b };
    setShown(current);
  };
  const showTurn = (y: number) => show('turn', turnBlend(y));
  const showMove = (deg: number) => {
    shownAngle = clamp(deg, 0, MAX_ANGLE);
    show('move', moveBlend(shownAngle));
  };

  const stop = () => {
    if (raf !== null) {
      cancelAnimationFrame(raf);
      raf = null;
    }
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const run = (durationMs: number, step: (p: number) => void, done?: () => void) => {
    if (raf !== null) cancelAnimationFrame(raf);
    const t0 = Date.now();
    const loop = () => {
      const p = clamp((Date.now() - t0) / durationMs, 0, 1);
      step(p);
      if (p < 1) {
        raf = requestAnimationFrame(loop);
      } else {
        raf = null;
        done?.();
      }
    };
    raf = requestAnimationFrame(loop);
  };

  /** 정면(보는 각도 0)으로 가까운 쪽으로 돌아간 뒤 then을 부른다 */
  const alignYaw = (then: () => void) => {
    const d = shortestYawDelta(yaw, 0);
    if (Math.abs(d) < TURN_STEP_DEG / 2) {
      yaw = 0;
      then();
      return;
    }
    const from = yaw;
    run(
      clamp(Math.abs(d) * 3, 250, 700),
      (p) => {
        yaw = normalizeYaw(from + d * easeInOut(p));
        showTurn(yaw);
      },
      () => {
        yaw = 0;
        showTurn(0);
        then();
      },
    );
  };

  const atFront = () => turnIndexFromYaw(yaw) === 0;

  /** 모터가 움직이는데 다른 쪽을 보고 있으면, 잠시 뒤 정면으로 돌아와 움직임이 보이게 한다 */
  const scheduleReturn = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (angle < 0.5 || dragging || raf !== null) return;
      holding = false;
      setPreview(false);
      alignYaw(follow);
    }, RETURN_MS);
  };

  /** 실제 장치 값에 맞는 그림을 보여 준다 */
  function follow() {
    if (holding || dragging || raf !== null) return;
    if (angle >= 0.5 && atFront()) {
      showMove(angle);
      return;
    }
    showTurn(yaw);
    if (angle >= 0.5 && timer === null) scheduleReturn();
  }

  const afterTouch = () => {
    dragging = false;
    if (angle >= 0.5 && !atFront()) scheduleReturn();
    follow();
  };

  const takeOver = () => {
    holding = true;
    holdBase = angle;
  };

  const finishPreview = () => {
    holding = false;
    setPreview(false);
    follow();
  };

  return {
    setAngle(a: number) {
      angle = Number.isFinite(a) ? a : 0;
      if (dragging || raf !== null) return;
      if (holding) {
        if (Math.abs(angle - holdBase) < RELEASE_DEG) return;
        holding = false;
        setPreview(false);
      }
      follow();
    },

    grab() {
      stop();
      dragging = true;
      startYaw = yaw;
    },

    drag(dx: number) {
      if (!holding) takeOver();
      setPreview(false);
      yaw = yawFromDrag(startYaw, dx);
      showTurn(yaw);
    },

    /** 손을 뗐다. velocity는 도/ms. 남은 속도만큼 조금 더 돈다. */
    release(velocity: number) {
      dragging = false;
      let v = velocity;
      let last = Date.now();
      if (Math.abs(v) < STOP_VELOCITY) {
        afterTouch();
        return;
      }
      const loop = () => {
        const now = Date.now();
        const dt = Math.min(now - last, 50);
        last = now;
        yaw = normalizeYaw(yaw + v * dt);
        v = decayVelocity(v, dt);
        showTurn(yaw);
        if (Math.abs(v) < STOP_VELOCITY) {
          raf = null;
          afterTouch();
        } else {
          raf = requestAnimationFrame(loop);
        }
      };
      raf = requestAnimationFrame(loop);
    },

    /** 끌지도 누르지도 않고 끝난 접촉(오래 누름, 스크롤로 넘어감) */
    cancelTouch() {
      afterTouch();
    },

    playMotion() {
      stop();
      dragging = false;
      takeOver();
      setPreview(true);
      alignYaw(() =>
        run(
          MOTION_MS,
          (p) => showMove(motionFraction(p * MOTION_MS) * MAX_ANGLE),
          finishPreview,
        ),
      );
    },

    previewAngle(deg: number) {
      stop();
      dragging = false;
      takeOver();
      const to = clamp(deg, 0, MAX_ANGLE);
      setPreview(angleToMoveIndex(to) > 0);
      alignYaw(() => {
        const from = current.kind === 'move' ? shownAngle : 0;
        run(
          450,
          (p) => showMove(from + (to - from) * easeInOut(p)),
          () => {
            if (angleToMoveIndex(to) === 0) finishPreview();
          },
        );
      });
    },

    dispose() {
      stop();
    },
  };
}

const FrameImage = memo(function FrameImage({
  source,
  opacity,
  z,
  width,
  height,
}: {
  source: number | { uri: string };
  opacity: number;
  z: number;
  width: number;
  height: number;
}) {
  return (
    <Image
      source={source}
      fadeDuration={0}
      resizeMode="cover"
      style={[styles.frame, { width, height, opacity, zIndex: z }]}
    />
  );
});

/** 묶음 안의 i번째 사진이 지금 얼마나 진하게 보여야 하는지 */
function frameOpacity(shown: Shown, kind: Shown['kind'], i: number): number {
  if (shown.kind !== kind) return 0;
  if (i === shown.a) return 1;
  if (i === shown.b) return shown.w;
  return 0;
}

/**
 * 홈 위쪽의 3D 기기. 미리 만들어 둔 사진 묶음을 겹쳐 놓고 보이는 것만 바꾼다(새 라이브러리 없음).
 *  - 평소: 장치의 실제 서보 각도(0~30°)를 따라 손목이 움직인다.
 *  - 가로로 끌기: 360° 돌려 본다. 놓으면 조금 더 돌다 멈춘다. 사진 간격이 좁으면 사진 사이를 겹쳐 이어 준다.
 *  - 누르기: 서보가 0°에서 30°까지 움직이는 모습을 한 번 보여 준다(미리보기).
 */
export function HeroDevice({ angle, width, ref }: Props) {
  const height = Math.round(width / FRAME_ASPECT);
  const [shown, setShown] = useState<Shown>({ kind: 'turn', a: 0, b: 0, w: 0 });
  const [preview, setPreview] = useState(false);
  const ctl = useState(() => createController(setShown, setPreview))[0];

  useEffect(() => {
    ctl.setAngle(angle);
  }, [angle, ctl]);
  useEffect(() => () => ctl.dispose(), [ctl]);
  useImperativeHandle(ref, () => ({ playMotion: ctl.playMotion, previewAngle: ctl.previewAngle }), [ctl]);

  const pan = useMemo(() => {
    let t0 = 0;
    let moved = false;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // 가로로 끌기 시작한 뒤에는 위아래 스크롤이 가져가지 못하게 한다. 그 전에는 세로 스크롤에 양보한다.
      onPanResponderTerminationRequest: () => !moved,
      onPanResponderGrant: () => {
        t0 = Date.now();
        moved = false;
        ctl.grab();
      },
      onPanResponderMove: (_e, g) => {
        if (!moved) {
          if (Math.abs(g.dx) < TAP_SLOP || Math.abs(g.dy) > Math.abs(g.dx)) return;
          moved = true;
        }
        ctl.drag(g.dx);
      },
      onPanResponderRelease: (_e, g) => {
        if (moved) ctl.release(-g.vx * DEG_PER_PX);
        else if (isTap(g.dx, g.dy, Date.now() - t0)) ctl.playMotion();
        else ctl.cancelTouch();
      },
      onPanResponderTerminate: () => {
        if (moved) ctl.release(0);
        else ctl.cancelTouch();
      },
    });
  }, [ctl]);

  const shownAngle =
    preview && shown.kind === 'move' ? Math.round(blendAngle(shown)) : Math.round(clamp(angle, 0, MAX_ANGLE));
  const label = preview ? `미리보기 ${shownAngle}°` : `보조 각도 ${shownAngle}°`;

  return (
    <View>
      <View
        {...pan.panHandlers}
        style={{ width, height }}
        accessible
        accessibilityRole="imagebutton"
        accessibilityLabel={`Sang's Tendra 3D 모형. ${label}`}
        accessibilityHint="가로로 끌면 돌려 볼 수 있고, 두 번 누르면 움직임을 보여 줍니다"
        accessibilityActions={[{ name: 'activate', label: '움직임 보기' }]}
        onAccessibilityAction={() => ctl.playMotion()}
      >
        {TURN_SOURCES.map((src, i) => (
          <FrameImage
            key={`t${i}`}
            source={src as number}
            opacity={frameOpacity(shown, 'turn', i)}
            z={i === shown.b && shown.b !== shown.a ? 2 : i === shown.a ? 1 : 0}
            width={width}
            height={height}
          />
        ))}
        {MOVE_SOURCES.map((src, i) => (
          <FrameImage
            key={`m${i}`}
            source={src as number}
            opacity={frameOpacity(shown, 'move', i)}
            z={i === shown.b && shown.b !== shown.a ? 2 : i === shown.a ? 1 : 0}
            width={width}
            height={height}
          />
        ))}
      </View>
      <View style={styles.caption}>
        <AppText variant="label" color={preview ? colors.accent : colors.textSecondary}>
          {label}
        </AppText>
        <View style={styles.hint}>
          <Icon name="arrows-clockwise" size={16} color={colors.textSecondary} />
          <AppText variant="label" color={colors.textSecondary}>
            끌어서 회전
          </AppText>
          <Icon name="play-fill" size={14} color={colors.textSecondary} style={styles.hintIcon} />
          <AppText variant="label" color={colors.textSecondary}>
            눌러서 동작
          </AppText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', left: 0, top: 0 },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.screen,
    marginTop: 4,
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hintIcon: { marginLeft: 8 },
});
