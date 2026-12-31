# Bottle Universe 🥃🌌

> 라벨을 스캔하면 AI가 술을 식별하고, 시음한 바틀이 **3D 향미 우주**와 **원산지 지구본**으로 시각화되는 주류 탐험 앱.

주류(위스키·와인·맥주·사케)를 카메라로 스캔하면 백엔드의 비전 모델(Claude Vision)이 라벨을 읽어 **17만 종 데이터셋**에서 바틀을 식별합니다. 시음한 바틀은 향미 벡터를 3D로 투영한 **향미 우주**(별자리)와 실제 원산지 좌표에 찍히는 **지구본 도감** 두 방식으로 기록·탐험됩니다. 마신 술은 **우주**와 **기록**에, 마실 술은 **탐색**에 있고, 그 사이에 **스캔**, 끝에 내 취향을 보여 주는 **프로필**을 둔 5탭 모바일 앱입니다.

Expo(React Native) 기반이며 iOS·Android·웹에서 동작합니다.

---

## ✨ 주요 기능

| 기능 | 설명 |
|---|---|
| **라벨 스캐너** | 카메라/사진 → 백엔드 비전 모델이 브랜드·제품명·주종·원산지·도수 추출 → 데이터셋 후보 매칭 → 사용자 확인 후 등록. 도감에 없으면 "웹에서 찾기" 버튼으로 웹에서 찾음. 스캔과 웹 검색은 로그인해야 쓸 수 있고, 계정마다 스캔은 하루, 웹 검색은 한 달 횟수가 정해져 있음 |
| **온보딩** | 새 계정은 닉네임을 정한 바다에서 그대로 이어져 좋아하는 맛 세 가지를 고름(리뷰와 같은 향미 항목이고, 고르면 쉬운 예를 보여 줌). 고른 세 별이 모인 자리에서 바틀 길잡이가 태어나, 바로 내 우주에서 추천을 건넴. 도중에 앱을 끄면 다음에 하던 단계부터 이어짐 |
| **바틀 길잡이** | 살짝 취해 볼이 발그레한 별. 우주에 떠서 그때그때 다른 말을 걸고 이번 주에 마셔 볼 술도 권하며, 잡아서 옮길 수 있음. 별이 없을 때는 한가운데에, 별이 생기면 오른쪽 아래에 작게 떠 있음. 누르면 탐색 탭으로 함께 뛰어가 머리에 앉아서 지금 보는 목록을 소개함 |
| **탐색** | 마실 술을 고르는 탭. **추천**은 좋아요한 술과 향미 점수가 닮은 '내 취향 맞춤 추천'(주종을 가리지 않음)과 고른 맛이 뚜렷한 '좋아하는 맛으로 찾은 술' 두 묶음, **입문**은 맛과 상관없이 처음 마시기 좋은 술. 도감 17만 종을 이름으로 찾기(한국어·라벨 이름, 인터넷 없이) |
| **기록** | 마신 술을 모아 보는 탭. 맨 위의 **달력**에는 기록한 날에 그날의 술 사진이 놓이고(여러 병이면 겹쳐서), 날을 누르면 바로 아래의 **최근 마신 술** 자리에 그날의 술이 나옴. 전체 보기를 누르면 열리는 **마신 술**은 주종별로 골라 보거나 이름순으로 늘어놓고, 이름·주종·나라로 찾을 수 있음. 맨 아래의 **숫자로 본 기록**은 오크통에서 보낸 시간, 서울까지 건너온 거리, 가장 오래된 빈티지, 자주 만난 주종을 그림 카드로 넘겨 봄 |
| **좋아요** | 마신 술에 하트를 누르면(전체 목록의 사진·상세) 그 술을 기반으로 비슷한 술을 추천함. 리뷰에 점수를 매긴 술이면 내 점수로 견줌. 이 기기에만 저장 |
| **향미 우주 (별자리)** | 시음한 바틀을 향미 임베딩 좌표로 3D 투영. 별을 탭해 상세 확인, 가까운 향미 이웃 연결. 별 둘레에는 비슷한 술이 **길잡이 별**(속 빈 별)로 떠오르고, 마셔 봤으면 바로 내 별이 됨 |
| **원산지 지구본** | 4096×2048 지도 텍스처의 3D 구. 국가를 탭하면 그 나라 컬렉션 열람. 시음할수록 국가가 흰색→초록으로. 미시음은 `???` 마스킹 |
| **내 우주 영상** (iOS) | 로고로 열고 닫는 사이에 날짜별로 만난 술, 내 별자리, 원산지, 지금까지의 술, 내 우주의 주인공, 취향, 한 장으로 모은 카드가 끊기지 않고 흐르는 세로 영상 한 편과, 장면마다 대표 이미지 한 장(날짜별로 만난 술은 술마다 한 장)을 만듦. 영상이나 이미지를 저장·공유하고, 주인공으로 나올 술은 만들기 전에 고름. 장면에 맞춘 배경 음악이 담기고, 술마다 이름과 잔에 따라 정해진 자기 음이 울림. 소리를 끄면 소리 없는 영상으로 저장·공유. 전부 기기 안에서 만듦 |
| **프로필** | 이름과 **내 취향** 카드, 목록 하나로 한 화면에 다 들어오는 탭. 카드는 내 술의 맛을 '달콤한 오크파' 같은 이름과 육각 그래프로 보여 주고(좋아요한 술이 셋은 되면 그 술들로, 아니면 마신 술 모두로), 누르면 맛마다 그 맛이 나는 내 술, 주종별 취향, 가장 나다운 술과 의외인 술까지 볼 수 있음. 목록에서는 **좋아요**, **관심**(마셔 보고 싶어 저장한 바틀. 마시면 마신 술로 옮겨 감), 내가 쓴 **리뷰**, 시음 기록에서 저절로 모이는 **배지**를 엶. 설정은 오른쪽 위의 톱니바퀴 |

게스트로 둘러보거나 온보딩을 건너뛰면 시음 기록이 비어 있어 **별자리는 텅 비고, 지구본은 국가별 `???` 상태**에서 시작합니다. 게스트는 이름 검색·도감·추천·우주를 둘러볼 수 있고, 시음 기록·라벨 스캔·리뷰는 로그인해야 합니다. 예전 버전에서 게스트로 남긴 기록은 그 기기에서 계속 보이지만, 로그인해도 계정으로 옮겨지지 않습니다.

---

## 🛠 기술 스택

- **Expo SDK 58** / React Native 0.88 / TypeScript (strict)
- **3D**: `expo-gl` + `expo-three` + `three@0.166` — 소프트웨어 래스터라이저로 DOM 캔버스 없이 지도 텍스처 생성, point-in-polygon 국가 픽킹
- **카메라**: `expo-camera` · **이미지**: `expo-image-picker`
- **AI 인식**: 백엔드 **Claude Vision** (구조화 라벨 추출)
- **지도**: world-atlas `countries-50m` (오프라인 번들) + `topojson-client`
- **저장**: `@react-native-async-storage/async-storage` (추상화 계층으로 백엔드 교체 가능)
- **디자인**: Night Atlas — Space Grotesk · Pretendard, 인디고 바탕과 페리윙클 액션, 골드 강조

---

## 🚀 빠른 시작

라벨 인식은 **`backend/`의 Python 서버**가 수행하고, 프론트(Expo)는 그 API를 호출합니다. **터미널 2개를 동시에** 띄워 둡니다(백엔드가 떠 있어야 앱이 인식 요청을 보냅니다).

### 사전 준비 (한 번만)

- **Node.js LTS** — `node -v`가 안 되면 [nodejs.org](https://nodejs.org)의 LTS 설치(또는 `brew install node`). `npm`이 같이 깔립니다.
- **Python 3.9+** — macOS 기본 `python3` 사용. `python3 --version`으로 확인.

### 터미널 ① — 백엔드 (인식 서버)

```bash
# 최초 1회: 가상환경 생성 + 의존성 설치
cd backend
./setup.sh                    # 권한 오류면: bash setup.sh

# 매번 실행
source .venv/bin/activate                    # 프롬프트에 (.venv) 표시
export ANTHROPIC_API_KEY=sk-ant-...          # 사진 자동 인식용 (없으면 이름검색만)
uvicorn bottleuniverse.api:app --host 0.0.0.0 --port 8001   # 8000 은 인증 백엔드(Bottle_Universe_BE)
#   → http://localhost:8001/health  (인덱스 빌드 ~16초 뒤 "status":"ok")
```

### 터미널 ② — 프론트 (Expo 앱)

```bash
# 최초 1회: 의존성 설치
cd /경로/Bottle_Universe
rm -rf node_modules           # 이전에 꼬인 설치가 있다면 정리
npm install
cp .env.example .env          # 스캔 EXPO_PUBLIC_API_URL=:8001, 인증 EXPO_PUBLIC_AUTH_API_URL=:8000 확인

# 매번 실행
npx expo start --web --clear  # 브라우저 미리보기 (가장 빠름)
npx expo start --clear        # QR을 Expo Go(실기기)로 스캔
```

> **실기기(Expo Go)로 볼 때**는 `.env`의 `EXPO_PUBLIC_API_URL`을 `localhost`가 아니라 개발 PC의 **LAN IP**(예: `http://192.168.0.10:8001`)로 바꿔야 폰이 백엔드에 닿습니다. 웹 미리보기(`--web`)는 `localhost` 그대로면 됩니다.

### 동작 확인 & 폴백

- 백엔드 준비 여부: `curl -s http://localhost:8001/health` → `"extractor":"vision-llm"`이면 사진 인식 준비 완료. `"stub"`이면 `ANTHROPIC_API_KEY`가 안 걸린 것(사진 인식 비활성, 이름 검색만 동작).
- **백엔드가 없어도** 앱은 뜹니다 — 자동 인식 대신 **이름으로 검색해 등록**하는 폴백으로 전환됩니다(사진과 무관하게 아무거나 자동 등록되지 않습니다).
- **데이터셋**: `backend/주류_통합_데이터셋.csv`(113MB)는 용량 때문에 저장소에서 제외됩니다(gitignore). 백엔드를 돌리려면 이 CSV를 `backend/`에 두세요 — 없으면 인덱스가 비어 조회가 MISS만 반환합니다.

> 🔑 **API 키는 절대 채팅·커밋에 노출하지 마세요.** 터미널의 `export`로만 다루고, 노출되면 [console.anthropic.com](https://console.anthropic.com)에서 즉시 폐기(Revoke) 후 재발급하세요.

---

## 🔐 보안 (반드시 확인)

- **API 키는 절대 커밋하지 마세요.** 키는 `.env`(gitignore됨)에만 두며, 저장소에는 값이 비어 있는 `.env.example`만 포함됩니다.
- **인식 키(`ANTHROPIC_API_KEY`)는 `backend/`에만 둡니다.** 프론트는 백엔드 API만 호출하므로 클라이언트 번들에 인식 키가 실리지 않습니다. 프론트의 `EXPO_PUBLIC_API_URL`은 백엔드 주소일 뿐입니다(비밀 아님). 백엔드 교체·프록시화 지점은 `src/scan/recognizer.ts`(클라이언트) ↔ `backend/bottleuniverse/api.py`(서버) 한 쌍입니다.
- 저장소에는 개인키·인증서·토큰이 포함되지 않습니다(`.gitignore`가 `*.key/*.p8/*.p12/*.jks/*.pem/.env`를 차단).

---

## 📁 프로젝트 구조

```
src/                       프론트엔드 (Expo / React Native / TypeScript)
  data/         데이터 계층 — 시드 바틀, 시음 레코드, 도감 로더, 저장 추상화(storage/db), 길잡이 별 고르기(guides), 이름을 아는 술 목록(starter), 도수 보여 주기(abv), 좋아하는 맛(tastes), 향미 점수와 닮은 정도(scores), 술의 스타일(drinkStyle), 좋아요한 술과 닮은 술(alike), 내 취향(myTaste), 기록으로 하는 이야기와 달력(myLog), 탐색 탭의 목록(bottleGuide), 배지(quests), 17만 종 이름 찾기(nameIndex·nameFiles), 큰 파일을 조각으로 읽기(pieces)
  catalog/      상품 — api(서버 요청) · photos(사진 주소) · kept·useAnswer(받은 답을 기기에 적어 두고 다시 쓰기)
  scan/         스캔 인식 클라이언트 — recognizer(백엔드 API 호출 + 응답→내부 타입 매핑)
  three/        3D 엔진 — UniverseEngine(코어) · UniverseView(GL+터치) · textures(지도 래스터라이저) · places(별 자리, 영상과 공용) · sky(배경)
  recap/        내 우주 영상 — film(장면을 고르고 한 편으로 잇기) · scenes(장면마다 무엇을 언제 놓을지) · night·earth(별자리와 지구의 자리) · heroes(주인공 고르기) · covers(술 사진과 그림) · engine·fields(그리기) · score(배경 음악의 악보) · make(처음부터 끝까지 그려 영상과 이미지로 남기기)
  screens/      화면 — 탭: Universe(우주) · Atlas(기록) · Scanner(스캔) · Find(탐색) · Account(프로필) / 그 밖: Welcome(온보딩) · Detail · ScanResult · DogamSheet
  components/   공용 UI · 커스텀 탭바 · 아이콘(SVG) · welcome/(온보딩의 바다·별가루·맛 별자리) · buddy/(바틀 길잡이의 그림·몸짓·말풍선·오가는 길) · find/(탐색 탭의 바틀 한 줄·추천 묶음·이름 찾기) · log/(기록 탭의 첫 화면·달력·숫자 카드, 두 탭이 함께 쓰는 전체 목록) · me/(프로필 탭의 첫 화면·내 취향·배지) · recap/(내 우주 영상의 주인공 고르기·영상과 이미지 보기)
  state/        전역 스토어(store.tsx) · 이벤트 버스(lib/events)
  theme/        Night Atlas 디자인 토큰
modules/bu-video/          로컬 네이티브 모듈(iOS, Swift) — 영상에 쓸 글자를 그림으로 만들고, 그린 장면을 GPU 에서 바로 받아 배경 음악과 함께 MP4 로 만들고, 장면마다 한 장씩 이미지로 남김
assets/
  countries-50m.json     세계 지도(topojson)
  dogam/index.json       국가별 도감 요약(번들 즉시)
  dogam/shards/*.dogam   국가별 바틀 목록(지연 로드)
  dogam/search/*.dogam   이름 찾기용 목록(17만 종의 이름만)
  dogam/scores.json      추천에 쓰는 향미 점수표(약 3,000병, 항목 15개)
  bottles/*.png          사진이 없는 술의 병 그림
  recap/sound.m4a        내 우주 영상의 배경 음악 조각(자리는 sound.json)
  fonts/BUWide*.ttf      내 우주 영상의 넓은 제목 글꼴
scripts/build-dogam.js   원본 CSV → 도감 샤드 전처리기
scripts/dogam-names.js   이름 CSV → 도감 샤드에 한국어·영어 이름 붙이기
scripts/dogam-search.mjs 도감 샤드 → 이름 찾기용 목록
scripts/build-scores.js  서버의 향미 점수와 직접 매긴 점수(scores-by-hand.csv) → 향미 점수표
scripts/render-guide.mjs 바틀 길잡이 그림(assets/guide-*.webp) 생성기
scripts/render-bottles.mjs 사진이 없는 술의 병 그림(assets/bottles/*.png) 생성기
scripts/film-sound/      내 우주 영상의 배경 음악 생성기
scripts/make-wide-font.py 내 우주 영상의 제목 글꼴 생성기

backend/                   백엔드 (Python / FastAPI) — 라벨 인식 서버
  bottleuniverse/
    extractor.py  ① 라벨 인식(Claude Vision) + StubExtractor
    normalize.py  ② 다국어 토큰화·별칭/오탈자 정규화
    matcher.py    ③④ 역색인 후보생성 + 하이브리드 스코어 + 리랭크
    pipeline.py   LookupService — 판정(HIT/AMBIGUOUS/…)·웹폴백·캐시 축적
    api.py        HTTP API — /health /lookup /scan /scan_base64
    __main__.py   CLI(데모/단건 조회)
  samples/                라벨 이미지 샘플
  tools/                  make_labels.py · bottle_match.py
  pyproject.toml · requirements.txt · setup.sh
  주류_통합_데이터셋.csv    통합 데이터셋(113MB, gitignore — 로컬에만)

docs/개발계획서.md         개발 계획서
```

---

## 📊 데이터셋

- **17만+ 종**(89개국)의 실제 주류 데이터를 국가별 `.dogam` 샤드로 전처리해 번들합니다.
- 런타임에 통짜 파싱이 불가하므로 빌드 시 `scripts/build-dogam.js`가 원본 CSV → 국가별 샤드 + 요약 인덱스 + 정적 require 맵을 생성합니다.
- 큰 나라(미국 36MB, 9만 병)를 열어도 화면이 멈추지 않게 앱은 샤드를 조각으로 잘라 읽습니다(`src/data/pieces.ts`·`dogam.ts`). `{"id":"`로 시작하는 자리에서 술과 술 사이를 자르므로 `id`가 늘 맨 앞에 와야 합니다 — 어긋나면 `npm run test:collection`이 알려 줍니다.
- 원본 CSV(100MB+)는 용량 때문에 저장소에서 제외되며, **전처리된 샤드가 포함되어 앱은 그대로 실행**됩니다. 데이터셋을 갱신하려면 CSV를 상위 폴더에 두고 `node scripts/build-dogam.js`를 실행하세요.
- 와인의 계열(레드·화이트·스파클링)은 `src/data/wine.ts`가 품종과 이름으로 정합니다. 규칙을 고치면 `node scripts/dogam-wine.js`를 실행해 샤드의 계열과 이름만으로는 틀리는 와인의 목록(`assets/dogam/wine.json`)을 다시 만듭니다.
- 한국어·영어 이름과 검색용 다른 표기는 서버에 넣는 이름 CSV(`product_id,name,name_ko,name_en,aliases`)로 `node scripts/dogam-names.js <CSV 경로>`를 실행해 붙입니다. 샤드를 새로 만들면 이름이 사라지므로, 같은 CSV를 상위 폴더에 `주류_이름.csv`로 두면 `build-dogam.js`가 다시 붙입니다.
- 이름 찾기용 목록(`assets/dogam/search/`)은 샤드에서 뽑습니다. 샤드나 이름을 바꾸면 `node --import ./tests/auth/register.mjs scripts/dogam-search.mjs`를 실행하세요 — 샤드와 어긋나면 `npm run test:collection`이 알려 줍니다.
- 추천에 쓰는 향미 점수표(`assets/dogam/scores.json`)는 서버에서 내보낸 `product_flavor.csv`·`products.csv`와, 아직 점수가 없는 맥주·사케 등을 직접 매긴 `scripts/scores-by-hand.csv`로 만듭니다. 서버에 점수가 쌓이거나 샤드의 이름이 바뀌면 `node scripts/build-scores.js <CSV 폴더>`를 실행해 앱과 함께 내보내세요 — 추천이 이상해지면 `npm run test:state`가 알려 줍니다.

---

## 🎵 내 우주 영상의 배경 음악

- 연주는 조각으로 미리 만들어 앱에 담아 둡니다(`assets/recap/sound.m4a`). 영상을 만들 때 기기 안에서 장면마다 필요한 조각을 골라 처음부터 끝까지 한 곡으로 이어 놓고, 그 위에 화면과 함께 울리는 음과 술마다의 음을 얹습니다(`src/recap/score.ts`).
- 조각은 `node scripts/film-sound/render.mjs <녹음을 받아 둘 폴더>`로 다시 만듭니다(macOS, ffmpeg 필요). 장면은 음악의 박자(한 박 0.72초)에 맞춰 넘어가므로, 박(`src/recap/time.ts`)을 바꾸면 조각도 다시 만들어야 합니다.
- 소리는 직접 합성했거나 CC0 1.0으로 공개된 녹음입니다 — [FreePats Glass](https://github.com/freepats/glass) · [VCSL](https://github.com/sgossner/VCSL) · [VSCO 2 CE](https://github.com/sgossner/VSCO-2-CE) · [Sneaky Bass](https://github.com/sfzinstruments/karoryfer.sneakybass) · [Swirly Drums](https://github.com/sfzinstruments/karoryfer.swirly-drums)

---

## 📄 문서

- [개발계획서](docs/개발계획서.md) — 배경·아키텍처·로드맵 상세
- [협업 컨벤션](CONTRIBUTING.md) — 브랜치·커밋·이슈·PR 규칙

---

*시세·감정 수치는 데모용 모의 데이터이며 실제 가치를 나타내지 않습니다.*
