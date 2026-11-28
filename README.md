# Tendra

<p>
  <img src="docs/screenshots/홈_상단.png" width="260" alt="홈 화면 위쪽">
  <img src="docs/screenshots/홈_훈련중.png" width="260" alt="훈련 중인 홈 화면">
</p>

홈 위쪽의 3D 기기는 **끌면 360° 돌고, 누르면 서보가 움직이는 모습**을 보여 주며, 평소에는 실제 서보 각도를 따라갑니다. 자세한 내용은 [3D 기기 그림 만드는 법](docs/3D_기기_그림_만드는_법.md)을 보세요.

## 들어 있는 것

| 폴더/파일 | 내용 |
|---|---|
| `app/` | 앱 소스 (React Native + Expo + TypeScript) |
| `server/` | Raspberry Pi 서버 (Python FastAPI + SQLite) |
| `docs/실행_및_하드웨어_연결_안내서.md` | **먼저 읽을 문서.** 설치, 배선, 보정, 안전, 자주 겪는 문제 |
| `docs/통신_사양.md` | WebSocket·REST 형식, DB 구조 |
| `docs/디자인_토큰_요약.md` | 디자인 원칙, 색·글꼴·크기·아이콘과 쓰인 곳, 홈의 3D 기기 |
| `docs/3D_기기_그림_만드는_법.md` | 홈의 3D 그림(사진 24장)을 만든 방법과 번호 규칙 |
| `docs/AI_프롬프트_기록_DRAFT.md` | AI 활용 시 사용한 프롬프트 **전문** (수업 보고서용 초안): A. 개발 사양서, B. 다크 테마 개발 프롬프트, C. 적용 프롬프트 19개, 부록 짧은 지시 |
| `docs/EMG_Assist_프롬프트_DARK_DRAFT.md` | 위 B의 초안 파일 그대로 (개발을 시작할 때 쓴 EMG Assist 프롬프트) |
| `docs/screenshots/` | 현재 앱 화면과 3D 사진 모음 |
| `docs/design-before-after/` | v0.1.0 디자인 정리 전·후 화면 비교 이미지(홈 3D 그림이 들어가기 전 모습)와 3D 모형 시안 |
| `tools/crop_frames.ps1` | Spline 캡처를 3D 사진으로 자르는 스크립트 |
| `Tendra-v0.2.0.apk` | 폰에 바로 설치하는 안드로이드 앱 (저장소에는 들어 있지 않음. 아래 "APK" 참고) |

## 가장 빠른 시작

1. APK를 폰에 설치하고 엽니다. **데모 모드**로 시작해서 가상 신호로 모든 기능을 쓸 수 있습니다.
2. 서버까지 시험하려면 PC에서:
   ```bash
   cd server
   python -m venv .venv && .venv\Scripts\activate      # Linux/Pi: source .venv/bin/activate
   pip install -r requirements.txt
   python -m emg_server --mode simulate
   ```
   앱 → 설정 → 장치 연결 → PC의 IP(포트 8000) → 연결
3. 실제 Raspberry Pi와 센서·모터는 안내서의 4~5번을 따르세요.

앱 소스만 실행해 보려면 `cd app && npm install && npx expo start`(웹 미리보기는 `npx expo start --web`)입니다.

### APK

APK(약 28MB)는 용량 때문에 git에 넣지 않았습니다. 직접 만드는 방법은 안내서 9번에 있습니다. 이 저장소의 **Releases**에 올려 두었다면 거기서 받으세요.

## 구조

```
 휴대폰 앱                                   Raspberry Pi
┌────────────────────────┐   WebSocket    ┌─────────────────────────────┐
│ 화면(홈·기록·설정)       │ ◀── 상태 20Hz ──│ ADC 읽기 → 신호 처리 → 활성도 │
│   ↕ store               │ ── 명령/ping ─▶│ → 3단계 판정 → 모터 제어      │
│ DeviceClient            │   REST         │ 안전 감시, 보정, 기록          │
│  ├ RemoteDevice ────────┼── 기록 조회 ──▶│ SQLite (emg_real.db)         │
│  └ DemoDevice (가상 신호)│                └─────────────────────────────┘
│     SQLite (emg_demo.db)│
└────────────────────────┘
```

- 앱의 `DeviceClient` 규칙 하나로 **데모 장치**와 **실제 장치**를 바꿔 끼웁니다. 화면 코드는 둘을 구분하지 않습니다.
- 데모 장치와 서버는 **같은 규칙**(신호 처리, 3단계 판정, 모터 제어, 보정)을 각각 TypeScript와 Python으로 구현했고, 같은 기준으로 시험합니다.
- 모터 제어는 **Raspberry Pi에서 독립적으로** 합니다. 앱이 죽거나 연결이 끊기면 장치가 스스로 모터를 정지합니다.
- 홈의 3D 기기 그림은 **그림만 움직입니다.** 미리보기를 눌러도 장치에는 아무 명령도 가지 않습니다.



## 쓴 것과 출처

- 글꼴 [Pretendard](https://github.com/orioncactus/pretendard) (SIL Open Font License), 아이콘 [Phosphor Icons](https://phosphoricons.com/) (MIT). 파일과 라이선스는 `app/assets/fonts/`, `app/src/components/iconPaths.ts`에 있습니다.
- 3D 기기 모형과 사진은 Spline으로 만들었습니다.
- 화면 디자인의 방향은 Behance의 「Bionic Nova Prosthesis Management」를 참고했으나, 그 작품의 이미지·이름·로고는 쓰지 않았습니다. 참고 캡처도 이 저장소에 넣지 않았습니다.
- 코드·문서·시험·APK 빌드는 AI(Claude Code)와 함께 작업했고, 사용한 프롬프트는 [AI 프롬프트 기록](docs/AI_프롬프트_기록_DRAFT.md)에 있습니다.
