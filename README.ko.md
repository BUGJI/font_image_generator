# 폰트 생성 도구 (Font Image Generator)

**Languages:** [简体中文](README.md) · [English](README.en.md) · [한국어](README.ko.md)

**Electron + Vue 3 + Vite + TypeScript** 기반의 데스크톱 앱으로, 텍스트를 글꼴 이미지로 일괄 렌더링합니다. 문자 / 단어 / 줄 단위 분할, 시스템 글꼴 로드, 사용자 정의 CSS 스타일, 다양한 내보내기 형식을 지원합니다. UI는 **한국어, 영어, 중국어 간체**를 지원합니다.

## 기능

- **일괄 텍스트 렌더링**: 텍스트를 입력하고 "문자 / 단어 / 줄" 단위로 한 번에 분할하거나 하나씩 추가하면 각 항목에 해당하는 이미지가 자동 생성됩니다
- **시스템 글꼴 지원**: 로컬 TTF / OTF 글꼴(Windows / macOS / Linux)을 스캔하여 미리보기와 내보내기에 임베드합니다
- **다양한 스타일 옵션**:
  - 캔버스 너비 / 높이, 텍스트 색상, 배경 색상(RGBA 투명도 지원)
  - 글꼴 크기, 자간, 줄 높이, X / Y 오프셋
  - 굵게 / 기울임 / 밑줄 / 취소선
  - 사용자 정의 CSS 스타일, 내장 프리셋: 글꼴 외곽선, 애너글리프, 3D 회전, 블러, 발광
- **실시간 미리보기**: 1초마다 각 텍스트를 자동으로 순환 미리보기하며, 캔버스 범위를 벗어난 텍스트는 경고 후 한 번에 이동 가능
- **다양한 내보내기 방식**: 폴더에 저장 또는 ZIP으로 묶기; PNG / JPG / WEBP 형식 지원
- **사용자 정의 파일 이름**: `{timestamp}` `{text}` `{number}` `{ext}` 자리표시자 템플릿
- **편리한 조작**: 클릭 선택(Ctrl 다중 선택 / Shift 연속 선택), 선택 항목 클릭 편집, Delete 삭제, 드래그 정렬, F2 이름 변경
- **데스크톱 경험**: 프레임리스 창, 밝은/어두운 테마, 창 크기 기억, 설정 패널

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />

## 기술 스택

| 계층 | 기술 |
| --- | --- |
| 데스크톱 프레임워크 | Electron 43 |
| 프론트엔드 프레임워크 | Vue 3 (Composition API) + Vue Router |
| 빌드 도구 | Vite 8 + vue-tsc |
| 언어 | TypeScript |
| 렌더링 / 내보내기 | html-to-image (Canvas) |
| 압축 | JSZip |
| 앱 패키징 | electron-builder (NSIS / AppImage / dmg) |

## 개발

```bash
# 의존성 설치
npm install

# 개발 모드 실행 (Vite + Electron 핫 리로드)
npm run dev

# 타입 검사 + 빌드 + 데스크톱 설치 패키지 생성
npm run build

# 빌드 결과물만 미리보기
npm run preview
```

빌드 산출물은 `release/` 디렉터리에 생성됩니다 (예: `Font Generate Setup 1.0.0.exe`).

## 사용 방법

1. **텍스트 입력**: 왼쪽 텍스트 상자에 내용을 입력합니다
   - **추가** 클릭 또는 `Ctrl+Enter`로 하나씩 추가
   - **문자 / 단어 / 줄 단위 분할** 클릭 또는 `Alt+1 / Alt+2 / Alt+3`로 일괄 분할
2. **글꼴 선택**: 시스템 글꼴 목록에서 글꼴 파일을 선택(자동 임베드)하거나 기본 `sans-serif` 사용
3. **스타일 조정**: 캔버스 크기, 색상, 글꼴 크기, 간격 등을 설정; 더 복잡한 효과가 필요하면 **사용자 정의 CSS** 상자에 직접 CSS를 작성하거나 프리셋 버튼 사용
4. **미리보기**: 중앙 영역에서 1초마다 각 텍스트를 순환 미리보기하며, 빨간색 경고는 캔버스를 벗어난 텍스트가 있음을 의미
5. **이미지 내보내기**: 오른쪽 하단의 **폴더에 저장**으로 일괄 저장하거나, 메뉴를 펼쳐 **ZIP으로 저장** 선택

### 언어 설정

**설정 → 일반 → 언어**에서 한국어 / English / 简体中文을 전환할 수 있습니다. 선택한 언어는 로컬에 저장됩니다.

### 단축키

| 단축키 | 기능 |
| --- | --- |
| `Ctrl+Enter` | 현재 텍스트 추가 |
| `Alt+1` | 문자 단위 분할 |
| `Alt+2` | 단어 단위 분할 |
| `Alt+3` | 줄 단위 분할 |
| `Delete` | 선택한 텍스트 삭제 |
| `F2` | 선택한 텍스트 이름 변경 |
| `Ctrl+클릭` | 다중 선택 |
| `Shift+클릭` | 연속 선택 |

### 파일 이름 자리표시자

| 자리표시자 | 설명 |
| --- | --- |
| `{timestamp}` | 타임스탬프 (`yyyyMMdd-HHmmss`) |
| `{text}` | 텍스트 내용 |
| `{number}` | 텍스트 번호 (8자리 0 패딩) |
| `{ext}` | 확장자 (점 제외) |

기본 형식: `{timestamp}.{text}.{ext}`, **설정 → 파일 이름 설정**에서 변경 가능합니다.

## 프로젝트 구조

```
font_generate/
├── electron/            # Electron 메인 프로세스 및 프리로드 스크립트
│   ├── main/            # 메인 프로세스 (창, 시스템 글꼴 스캔, 파일 저장 IPC)
│   └── preload/         # contextBridge 프리로드
├── src/                 # 렌더러 프로세스
│   ├── components/      # 설정 패널, RGBA 색상 선택기 등
│   ├── composables/     # 설정 영속화 (테마, 파일 이름 형식, 창 크기 기억)
│   ├── i18n/            # 로케일 메시지 (zh-CN / en / ko)
│   ├── router/          # 라우터 (해시 모드)
│   ├── views/           # 메인 Splitter 뷰
│   └── main.ts          # 앱 진입점
├── index.html
├── package.json
└── vite.config.ts
```

## 라이선스

[MIT](LICENSE) © 2026 BUGJI
