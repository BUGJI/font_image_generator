<p align="center">
  <img src="design/logo/icon.svg" width="96" height="96" alt="Font Generate 아이콘" />
</p>

# 폰트 생성 도구 (Font Image Generator)

**Languages:** [简体中文](README.md) · [English](README.en.md) · [한국어](README.ko.md)

**Electron + Vue 3 + Vite + TypeScript** 기반의 데스크톱 앱으로, 텍스트를 글꼴 이미지로 일괄 렌더링합니다. 문자 / 단어 / 줄 단위 분할, 시스템 글꼴 로드, 사용자 정의 CSS 스타일, 다양한 내보내기 형식을 지원합니다. UI는 **한국어, 영어, 중국어 간체**를 지원합니다.

## 기능

- **일괄 텍스트 렌더링**: "문자 / 단어 / 줄" 단위로 분할하며(문자는 자소 단위, 단어는 언어별 분절), 추가/건너뛸 개수를 실시간으로 표시합니다; 엄격 / 대소문자 무시 / 중복 허용 중복 제거 모드를 지원합니다
- **시스템 글꼴 지원**: 로컬 TTF / OTF 글꼴(Windows / macOS / Linux)을 스캔해 임베드하며, 글꼴 목록은 검색·가상 스크롤·최근 사용을 지원합니다
- **실행 취소 / 다시 실행**: 추가, 분할, 삭제, 비우기, 이름 변경, 드래그 정렬을 `Ctrl+Z` / `Ctrl+Shift+Z`로 되돌릴 수 있습니다
- **다양한 스타일 옵션**:
  - 캔버스 너비 / 높이, 텍스트 색상, 배경 색상(RGBA 투명도 지원)
  - 글꼴 크기, 자간, 줄 높이, X / Y 오프셋
  - 굵게 / 기울임 / 밑줄 / 취소선
  - 구조화된 텍스트 효과: 그림자, 윤곽 그림자, 외곽선, 다중 외곽선, 발광, 네온, 블러, 3D 변형, 그라데이션 채우기, 패턴 채우기, 3D 돌출, 엠보스, 색수차 분리, 혼합 모드, 색상 보정을 드래그로 겹칠 수 있으며, 사용자 정의 CSS를 최종 대체 수단으로 유지
  - 글자별 효과: 글자소 단위로 물결, 아치, 튀어오름, 무작위 흔들림/회전, 글자별 크기와 색상을 적용합니다. 줄을 넘는 연속 그라데이션과 미리보기 전용 위상 애니메이션을 지원하며, 랜덤 시드를 고정하면 미리보기와 내보내기 결과가 같습니다
- **실시간 미리보기**: 자동 순환 간격(기본 1초)과 기본 재생 상태를 설정할 수 있으며 재생/일시정지 가능; 캔버스 범위를 벗어난 텍스트는 경고 후 한 번에 이동 가능
- **다양한 내보내기 방식**: 폴더에 저장 또는 ZIP으로 묶기; PNG / JPG / WEBP 형식 지원; 같은 이름 파일은 자동 번호 / 덮어쓰기 / 건너뛰기 가능
- **사용자 정의 파일 이름**: `{timestamp}` `{text}` `{number}` `{ext}` 자리표시자 템플릿; 텍스트 최대 길이와 번호 자릿수 설정 가능
- **편리한 조작**: 클릭 선택(Ctrl 다중 선택 / Shift 연속 선택), 다시 클릭하여 편집, Delete 삭제, 드래그 정렬, F2 이름 변경; 방향키로 텍스트 간 이동 지원
- **데스크톱 경험**: 프레임리스 창, 밝은/어두운 테마, 창 크기 기억, 설정 패널

<img width="800" height="600" alt="image" src="https://github.com/user-attachments/assets/e3e15abd-b415-4e9d-8535-26e6ffeba2f7" />

## 기술 스택

| 계층 | 기술 |
| --- | --- |
| 데스크톱 프레임워크 | Electron 43 |
| 프론트엔드 프레임워크 | Vue 3 (Composition API) |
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

# 단위 테스트 실행 (분할, 파일 이름, CSS 파싱, 값 제한)
npm test

# 타입 검사만 실행
npm run typecheck

# design/logo/icon.svg 수정 후 아이콘 PNG 다시 생성 (로컬 Chrome / Edge 사용)
npm run icons
```

빌드 산출물은 `release/` 디렉터리에 생성됩니다 (예: `Font Generate Setup 1.0.0.exe`).

## 릴리스 (CI/CD)

GitHub Actions 워크플로가 설정되어 있습니다:

- **CI** (`.github/workflows/ci.yml`): PR 및 `main` 푸시 시 단위 테스트, 타입 검사, 번들 빌드를 실행
- **Release** (`.github/workflows/release.yml`): `v*` 태그를 푸시하면 Windows NSIS 설치 파일을 빌드하고 GitHub Release를 생성한 뒤 `release/`의 설치 파일, blockmap, `latest.yml`을 업로드

새 버전 배포:

```bash
npm version patch --no-git-tag-version   # minor / major 또는 package.json 직접 수정
git commit -am "Bump to v1.0.7"
git tag v1.0.7
git push origin main --tags
```

`package.json`의 `version`이 태그와 일치해야 하며, 그렇지 않으면 Release 워크플로가 실패합니다. Actions 페이지에서 Release 워크플로를 수동으로 실행할 수도 있으며, 이 경우 Release를 만들지 않고 artifact만 업로드합니다. 설치 파일에 아직 코드 서명이 없어 Windows에서 첫 실행 시 SmartScreen 경고가 표시될 수 있습니다.

## 사용 방법

1. **텍스트 입력**: 왼쪽 텍스트 상자에 내용을 입력합니다
   - **추가** 클릭 또는 `Ctrl+Enter`로 하나씩 추가
   - **문자 / 단어 / 줄**을 선택하고 **분할** 클릭(또는 `Alt+1 / Alt+2 / Alt+3`)하면 추가/건너뛸 개수가 실시간으로 표시됩니다
   - **문장 부호 제외**와 중복 제거 모드(엄격 / 대소문자 무시 / 중복 허용)를 선택할 수 있으며, 실행 취소 버튼이나 `Ctrl+Z`로 되돌릴 수 있습니다
2. **글꼴 선택**: 글꼴 선택기에서 시스템 글꼴을 검색(자동 임베드)하거나 기본 `sans-serif` 사용
3. **스타일 조정**: 캔버스 크기, 색상, 글꼴 크기, 간격 등을 설정; **효과** 목록에서 그림자 / 외곽선 / 발광 / 블러 / 3D / 그라데이션 / 패턴 / 돌출 / 엠보스 / 색수차 / 혼합 모드 효과를 추가하거나 드래그로 겹치고, 추가 스타일은 **사용자 정의 CSS**로 보완
4. **미리보기**: 중앙 영역에서 각 텍스트를 순환 미리보기하며 재생/일시정지, 이전/다음, 맞춤 또는 퍼센트 클릭 확대를 지원합니다. 빨간색 경고는 캔버스를 벗어난 텍스트가 있음을 의미
5. **이미지 내보내기**: 하단에서 **전체** 또는 **선택** 범위를 고른 뒤 **폴더에 저장**을 누르거나, 복사 버튼으로 현재 이미지를 복사하고, 메뉴를 펼쳐 **ZIP으로 저장**을 선택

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
| `Ctrl+Z` | 실행 취소 |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 다시 실행 |
| `Space` | 포커스된 텍스트 선택 / 해제 |
| `Enter` | 포커스된 텍스트 편집 |
| `↑ / ↓ / ← / →` | 텍스트 사이에서 포커스 이동 |
| `Home` / `End` | 첫 번째 / 마지막 텍스트로 이동 |
| `Ctrl+휠` | 미리보기 확대 / 축소 |

### 파일 이름 자리표시자

| 자리표시자 | 설명 |
| --- | --- |
| `{timestamp}` | 타임스탬프 (`yyyyMMdd-HHmmss`) |
| `{text}` | 텍스트 내용 |
| `{number}` | 텍스트 번호 (기본 8자리 0 패딩, 1–8자리 설정 가능) |
| `{ext}` | 확장자 (점 제외) |

기본 형식: `{timestamp}.{text}.{ext}`, **설정 → 파일 이름 설정**에서 변경 가능합니다.

> 텍스트의 Windows 금지 문자는 `_`로 바뀌며, 같은 이름 파일은 기본적으로 `-2`, `-3` 번호가 붙습니다. **설정 → 저장**에서 덮어쓰기/건너뛰기로 변경할 수 있습니다.

## 프로젝트 구조

```
font_generate/
├── electron/            # Electron 메인 프로세스 및 프리로드 스크립트
│   ├── main/            # 메인 프로세스 (창, 시스템 글꼴 스캔, 파일 저장 IPC)
│   ├── preload/         # contextBridge 프리로드
│   └── shared/          # 메인/렌더러가 공유하는 IPC 타입
├── shared/              # 두 프로세스가 공유하는 파일 이름 정리 로직
├── design/logo/         # 아이콘 원본 (SVG)
├── build/               # 패키징용 아이콘 (npm run icons로 생성)
├── scripts/             # 아이콘 렌더링 스크립트
├── public/              # 정적 자산 (첫 화면 테마 복원 스크립트, 앱 아이콘)
├── src/                 # 렌더러 프로세스
│   ├── components/      # 설정, 색상 선택기, 내보내기 바; splitter/는 텍스트·태그·글꼴·검사기·미리보기, fields/는 폼 컨트롤
│   ├── composables/     # 설정 영속화, 작업 공간, 태그, 글꼴, 미리보기, 내보내기, 스플리터 컨텍스트
│   ├── i18n/            # 로케일 메시지 (zh-CN / en / ko)
│   ├── lib/             # 파일 이름, CSS 파싱 등 순수 함수
│   ├── views/           # 메인 Splitter 뷰
│   └── main.ts          # 앱 진입점
├── index.html
├── package.json
└── vite.config.ts
```

## 라이선스

[MIT](LICENSE) © 2026 BUGJI
