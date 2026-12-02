# 발표 자료 만들기 (PPT · 포스터 · 시연 영상)

이 폴더의 스크립트로 제출용 자료를 다시 만들 수 있습니다. 결과물은 `emg-assist/submission/`에 생기고 git에는 올리지 않습니다.

준비: `npm install` (이 폴더), Chrome, ffmpeg, Python(Pillow), 앱을 웹으로 내보낸 폴더, 서버용 가상환경

```bash
# 1) 앱을 웹으로 내보내기
cd app && npx expo export --platform web --output-dir <WEBDIST>

# 2) 앱 화면 캡처와 이미지 조각
cd tools/submission
WEBDIST=<WEBDIST> node shoot_screens.js ../../submission/assets
python prepare_assets.py

# 3) 시연 영상 (웹 미리보기 + 가상 센서 서버를 직접 조작하며 녹화)
WEBDIST=<WEBDIST> VENV_PY=<서버 가상환경의 python> node record_demo.js ../../submission/raw/demo_raw.mp4
ffmpeg -i ../../submission/raw/demo_raw.mp4 -c:v libx264 -crf 22 -pix_fmt yuv420p -movflags +faststart ../../submission/Tendra_시연영상.mp4
ffmpeg -i ../../submission/raw/demo_raw.mp4 -vf scale=1280:720 -c:v libx264 -crf 27 -pix_fmt yuv420p -movflags +faststart ../../submission/raw/demo_ppt.mp4   # PPT에 넣는 가벼운 판
ffmpeg -ss 41 -i ../../submission/Tendra_시연영상.mp4 -frames:v 1 -vf scale=1280:720 ../../submission/raw/poster_frame.png          # PPT 영상 표지

# 4) PPT와 포스터
PPTX_SKILL_DIR=<pptx 스킬 폴더(선택)> NODE_PATH=$PWD/node_modules node build_deck.js ../../submission/Tendra_프로젝트_발표.pptx
node render_poster.js ../../submission
```

영상은 **웹 미리보기 화면과 가상 센서(simulate)** 로 녹화합니다. 실제 Raspberry Pi·센서·서보를 연결한 영상이 아니며, 화면 아래에 그 사실을 적어 둡니다.
