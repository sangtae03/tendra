"""발표 자료(PPT, 포스터)에 쓸 이미지를 submission/assets 에서 잘라 만든다.

먼저 `node shoot_screens.js ../../submission/assets` 로 앱 화면을 찍어 두고 실행한다:
    python tools/submission/prepare_assets.py
필요: Pillow
"""
import glob
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
A = os.path.join(ROOT, "submission", "assets")
HERO = os.path.join(ROOT, "app", "assets", "hero")


def crop(name, box, out):
    Image.open(os.path.join(A, name)).convert("RGB").crop(box).save(os.path.join(A, out))


def sheet(files, cols, cw, ch, out):
    rows = (len(files) + cols - 1) // cols
    s = Image.new("RGB", (cw * cols, ch * rows), (11, 11, 12))
    for i, f in enumerate(files):
        s.paste(Image.open(f).convert("RGB").resize((cw, ch), Image.LANCZOS), ((i % cols) * cw, (i // cols) * ch))
    s.save(out)


# 슬라이드용 화면 조각
crop("home_full.png", (0, 980, 780, 2960), "home_cards.png")
crop("history_week.png", (0, 0, 780, 1500), "c_history_week.png")
crop("history_days.png", (0, 0, 780, 1500), "c_history_days.png")
crop("history_detail.png", (0, 0, 780, 1500), "c_history_detail.png")
crop("settings.png", (0, 0, 780, 1560), "c_settings.png")
# 포스터용 화면 조각(더 짧게)
crop("home_training.png", (0, 0, 1170, 1720), "p_home.png")
crop("history_week.png", (0, 0, 780, 1160), "p_week.png")
crop("settings.png", (0, 0, 780, 1160), "p_settings.png")

# 3D 사진
turn = sorted(glob.glob(os.path.join(HERO, "turn", "turn-*.jpg")))
move = sorted(glob.glob(os.path.join(HERO, "move", "move-*.jpg")))
sheet(move, 4, 400, 245, os.path.join(A, "move_sheet.png"))
sheet(turn[::2], 4, 400, 245, os.path.join(A, "turn_sheet.png"))
Image.open(turn[0]).save(os.path.join(A, "hero_front.png"))
Image.open(move[-1]).save(os.path.join(A, "hero_30.png"))
# 로고
Image.open(os.path.join(ROOT, "app", "assets", "splash-icon.png")).save(os.path.join(A, "logo_transparent.png"))
print("assets ready:", A)
