"""3D 기기 사진 폴더를 보고 앱이 쓰는 목록을 다시 만든다.

사진을 바꾸거나 장수를 늘린 뒤에 한 번 실행한다:

    python tools/gen_hero_frames.py

하는 일
  1. app/assets/hero/turn/turn-NN.jpg, move/move-NN.jpg 를 세어서 번호가 비지 않았는지 확인한다.
  2. app/src/components/heroFrames.ts 의 require 목록을 다시 쓴다.
     (Metro는 require 경로가 글자 그대로여야 파일을 앱에 넣어 주기 때문에 목록을 손으로 적는다.)
  3. app/src/logic/hero.ts 의 TURN_FRAMES, MOVE_FRAMES 를 사진 장수에 맞춘다.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERO = os.path.join(ROOT, "app", "assets", "hero")
FRAMES_TS = os.path.join(ROOT, "app", "src", "components", "heroFrames.ts")
HERO_TS = os.path.join(ROOT, "app", "src", "logic", "hero.ts")


def count(kind):
    names = sorted(f for f in os.listdir(os.path.join(HERO, kind)) if re.fullmatch(rf"{kind}-\d+\.jpg", f))
    n = len(names)
    expected = ["%s-%02d.jpg" % (kind, i) for i in range(n)]
    if names != expected:
        sys.exit("%s 폴더의 번호가 0부터 빠짐없이 이어지지 않습니다: %s" % (kind, names))
    return n


turn, move = count("turn"), count("move")

lines = [
    "import type { ImageSourcePropType } from 'react-native';",
    "",
    "/**",
    " * 3D 기기 그림 묶음. Metro는 require 경로가 글자 그대로여야 파일을 앱에 넣어 주므로 하나씩 적는다.",
    " * 이 파일은 tools/gen_hero_frames.py 가 만든다. 사진을 바꾸면 그 스크립트를 다시 실행한다.",
    " * 번호의 뜻은 logic/hero.ts 와 docs/3D_기기_그림_만드는_법.md 에 있다.",
    " */",
    "",
    "/** 한 바퀴 돌리기 %d장 */" % turn,
    "export const TURN_SOURCES: ImageSourcePropType[] = [",
]
lines += ["  require('../../assets/hero/turn/turn-%02d.jpg')," % i for i in range(turn)]
lines += ["];", "", "/** 서보가 0°에서 30°까지 움직이는 %d장 */" % move, "export const MOVE_SOURCES: ImageSourcePropType[] = ["]
lines += ["  require('../../assets/hero/move/move-%02d.jpg')," % i for i in range(move)]
lines += ["];", "", "/** 그림 한 장의 가로:세로 비율 */", "export const FRAME_ASPECT = 620 / 380;", ""]
with open(FRAMES_TS, "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(lines))

src = open(HERO_TS, encoding="utf-8").read()
src = re.sub(r"export const TURN_FRAMES = \d+;", "export const TURN_FRAMES = %d;" % turn, src)
src = re.sub(r"export const MOVE_FRAMES = \d+;", "export const MOVE_FRAMES = %d;" % move, src)
with open(HERO_TS, "w", encoding="utf-8", newline="\n") as f:
    f.write(src)

print("돌리기 %d장, 움직임 %d장 (간격 %.2f도). 목록과 상수를 갱신했습니다." % (turn, move, 360 / turn))
if 360 / turn <= 10:
    print("간격이 10도 이하라 사진 사이를 겹쳐서 이어 줍니다(TURN_BLEND_LEVELS).")
else:
    print("간격이 10도보다 넓어서 사진을 겹치지 않고 가장 가까운 한 장만 보여 줍니다.")
