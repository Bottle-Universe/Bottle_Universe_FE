# Bottle Universe — 소셜 로그인(OAuth) 프론트 명세

| 항목 | 내용 |
|---|---|
| 문서 버전 | **v1.0** |
| 기준일 | 2026-11-10 |
| 범위 | Google·Kakao 소셜 로그인/가입의 프론트(Expo SDK 57, Android / Expo Web) 동작과 백엔드 연동 계약 |
| 기준 계약 | 백엔드 인증 계약 **v0.2** (2026-10-01, `Bottle_Universe_BE` `docs/social-login-api.md`) |
| 구현 위치 | [src/auth/](../src/auth/) — `config.ts` · `social.ts` · `api.ts` · `session.ts` · `storage.ts` · `errors.ts` · `index.ts` |
| 관련 문서 | 구현 상세 [src/auth/README.md](../src/auth/README.md), 진행·담당 [소셜로그인_전달사항.md](소셜로그인_전달사항.md), 백엔드 회신 [백엔드_v0.2_회신.md](백엔드_v0.2_회신.md) |
| 검증 | 인증 자동 테스트 94개 통과(가짜 백엔드 기준), mock 서버 + 브라우저 E2E(이메일 흐름). **실제 백엔드·실기기 연동은 미검증** |

이메일 가입/인증은 [src/auth/README.md](../src/auth/README.md)의 "이메일 인증 링크" 절을 따른다. 이 문서는 OAuth(소셜)와, 그 결과로 생기는 세션·토큰을 다룬다.

### 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-11-10 | 최초 작성. 백엔드 계약 v0.2 기준 프론트 OAuth 동작·계약 정리, 닉네임 재연동 시 계정 선택 생략(`reauth`) 반영 |

문서 버전은 백엔드 인증 계약 버전(v0.2)과 별개로 관리한다. 계약·동작이 바뀌면 부 버전(v1.1), 흐름 구조가 바뀌면 주 버전(v2.0)을 올리고 위 표에 기록한다.

---

## 1. 구조

**Authorization Code Flow + PKCE, 프론트가 code를 받고 백엔드가 교환한다.**

```
사용자 ─ 앱(Expo) ──① authorize(state, PKCE)──▶ Google/Kakao
                  ◀─② redirect_uri?code&state── (App Link / 웹 callback)
        앱: ③ state 검증
        앱 ──④ POST /v1/auth/oauth/{provider} {code, redirect_uri, code_verifier?, nickname?}──▶ 백엔드
                                                   백엔드 ──⑤ code→provider token, 프로필 조회──▶ provider
        앱 ◀─⑥ BU access/refresh token + user─────── 백엔드
        앱: ⑦ 세션 저장(SecureStore)
```

| 책임 | 담당 |
|---|---|
| authorization 요청, `state` 생성·검증, PKCE verifier/challenge 생성 | **프론트** |
| code → provider token 교환, client secret 보관, 사용자 생성·연결, BU 토큰 발급 | **백엔드** |
| callback 수신 방식 | **Android App Link** (운영) / 웹 callback 경로 (Expo Web 개발) |

- "백엔드가 callback을 받아 앱 스킴으로 딥링크" 방식은 **쓰지 않는다** (백엔드 확정).
- 백엔드 요청에는 `state` 필드가 없다. state 검증은 프론트에서 끝낸다.
- client secret은 프론트 어디에도 두지 않는다.

---

## 2. Provider 설정

| 항목 | Google | Kakao |
|---|---|---|
| client ID | **Web application** OAuth client ID (백엔드 `GOOGLE_CLIENT_ID`와 동일). Android OAuth client는 쓰지 않음 | **REST API 키** (백엔드 `KAKAO_CLIENT_ID`와 동일). 네이티브 앱 키·JavaScript 키 아님 |
| authorization endpoint | `https://accounts.google.com/o/oauth2/v2/auth` | `https://kauth.kakao.com/oauth/authorize` |
| scope | `openid email profile` (공백 구분) | 기본 비움(콘솔 기본 동의창). 지정 시 **쉼표 구분**, `extraParams.scope`로 전송 |
| 추가 파라미터 | `prompt=select_account` (첫 시도만, 5절 참고) | 없음 |
| PKCE | S256, 기본 on | S256, 기본 on |
| 이메일 | 제공 | 미동의 시 `email=null`, `is_email_verified=false` |

Kakao scope를 `extraParams`로 보내는 이유: `expo-auth-session`은 `scopes` 배열을 공백으로 이어 `scope`를 덮어쓴다. Kakao는 쉼표 구분이라 `scopes`를 비우고 직접 넣는다.

---

## 3. redirect_uri

### 3.1 결정 규칙 (`config.ts`)

우선순위:
1. `EXPO_PUBLIC_{GOOGLE,KAKAO}_REDIRECT_URI` (명시값)
2. Android + `EXPO_PUBLIC_AUTH_LINK_HOST` 설정 시 → `https://<host>/oauth/<provider>/callback` (App Link)
3. 기본값 — 웹: `<현재 origin>/oauth/<provider>/callback`, 네이티브: `bottleuniverse://oauth/<provider>/callback`

authorization 요청에 쓴 문자열을 **그대로** 백엔드 POST에 보낸다.

### 3.2 환경별 값

| 환경 | redirect_uri | 상태 |
|---|---|---|
| Expo Web 개발 | `http://localhost:8081/oauth/google/callback`<br>`http://localhost:8081/oauth/kakao/callback` | 콘솔 등록·백엔드 허용 목록 반영 **완료** |
| Android 운영 | `https://auth.<도메인>/oauth/google/callback`<br>`https://auth.<도메인>/oauth/kakao/callback` | 형식 확정, **도메인 미개설** |
| Android 개발(도메인 전) | `bottleuniverse://oauth/<provider>/callback` | Google Web client가 커스텀 스킴을 거부 → **Android 소셜 로그인은 도메인 개설 후 검증** |

### 3.3 일치 규칙

다음 4곳의 문자열이 **바이트 단위로 같아야** 한다 (포트·경로·끝 슬래시 포함).
- Google Console(Web client "승인된 리디렉션 URI") / Kakao Developers(REST API 키 "리다이렉트 URI")
- 프론트 authorization 요청
- 프론트 → 백엔드 POST의 `redirect_uri`
- 백엔드 redirect 허용 목록

| 불일치 위치 | 증상 |
|---|---|
| Google 콘솔 | provider 화면 `400 redirect_uri_mismatch` |
| Kakao 콘솔 | provider 화면 `KOE006` |
| 백엔드 허용 목록 | `400 invalid_redirect_uri` (교환 전 거절 → code 소모 안 됨) |

웹 개발 시 주소창은 반드시 `http://localhost:8081`이어야 한다. `127.0.0.1`·LAN IP·다른 포트면 origin이 달라져 위 오류가 난다.

---

## 4. Authorization 요청 (`social.ts`)

| 항목 | 규칙 |
|---|---|
| 라이브러리 | `expo-auth-session` `AuthRequest` + `promptAsync` (네이티브: 시스템 브라우저/Custom Tab, 웹: 팝업) |
| `response_type` | `code` |
| `state` | 매 시도마다 라이브러리가 예측 불가능한 값 생성. callback 값과 다르거나 없으면 **중단**(`state_mismatch`), 백엔드 호출 안 함 |
| PKCE | `code_challenge_method=S256`. verifier는 해당 시도 동안 메모리에만 있고, **PKCE를 쓴 경우에만** `code_verifier` 전송. 임의 문자열 금지 |
| code | callback의 값을 그대로(라이브러리가 이미 decode) **한 번만** 백엔드로 전송 |
| 웹 팝업 정리 | `WebBrowser.maybeCompleteAuthSession()` — callback 페이지가 열린 팝업이 결과를 원래 창에 넘기고 닫힘 |

callback 결과 처리:

| 결과 | 앱 오류 코드 | 백엔드 호출 |
|---|---|---|
| 사용자 취소·창 닫힘 | `cancelled` (문구 표시 안 함) | 안 함 |
| state 불일치·누락 | `state_mismatch` | 안 함 |
| provider 오류(`access_denied` 등)·code 없음 | `oauth_exchange_failed` | 안 함 |
| client ID 미설정 | `config_missing` | 안 함 |
| 성공 | — | 4.1 요청 |

### 4.1 백엔드 요청

`POST /v1/auth/oauth/{google|kakao}` · `Content-Type: application/json` · 타임아웃 15초

```json
{
  "code": "callback에서 받은 일회용 code",
  "redirect_uri": "authorization 요청에 쓴 문자열 그대로",
  "code_verifier": "PKCE 사용 시에만",
  "nickname": "신규 가입 시에만"
}
```

| 필드 | 필수 | 서버 규칙 |
|---|---|---|
| `code` | O | 2~4096자, 1회용 |
| `redirect_uri` | O | 3~2048자, 허용 목록에 있어야 함 |
| `code_verifier` | PKCE 사용 시 | 최대 256자 |
| `nickname` | 신규 가입 시 | 2~20자, 한글 **완성형**·영문·숫자·밑줄, NFKC·대소문자 무시 전체 고유. 앞뒤 공백 제거 후 전송, 비면 필드 생략 |

### 4.2 성공 응답 (200)

```json
{
  "access_token": "...", "refresh_token": "...", "token_type": "bearer", "expires_in": 900,
  "user": { "id": "UUID", "email": "a@b.com | null", "display_name": "... | null",
            "nickname": "BottleFriend", "is_email_verified": true }
}
```
- `user.nickname`은 항상 있다 → 앱 표시 이름으로 사용. `email`·`display_name`은 null 가능.
- `user.id`(UUID)가 계정 식별자 → 시음 기록 키로 사용(Kakao 이메일 미제공에도 안정적).
- 성공 응답에 `is_new_user` 필드는 없다.

---

## 5. 가입·로그인 흐름 (닉네임)

신규 사용자 생성에는 닉네임이 필수이고, 신규 여부는 **백엔드가 code를 교환한 뒤에야** 안다.

| 진입 | 동작 | provider 창 |
|---|---|---|
| **가입 화면** "Sign up with Google/Kakao" | 닉네임을 먼저 입력받아 요청에 포함 (명세 §9-7, 백엔드 권장) | **1번** |
| **로그인 화면** "Continue with Google/Kakao" — 기존 사용자 | 닉네임 없이 요청 → 200 | **1번** |
| **로그인 화면** — 신규 사용자 | 닉네임 없이 요청 → `422 nickname_required`(code 소모됨) → 닉네임 화면 → **새 code로** 재요청 | **2번** (두 번째는 자동 통과, 5.1) |

- 가입 화면에서 **기존 사용자**가 진행하면 백엔드가 닉네임을 무시하고 200 + 기존 닉네임을 준다 → 가입 화면을 기존 사용자가 써도 안전.
- 검증된 이메일이 기존 BU 계정과 같으면 백엔드가 그 계정에 소셜 계정을 연결한다.
- 닉네임 오류(`409 nickname_already_taken`, `422 invalid_nickname`)는 그 화면에 문구를 띄우고, 고쳐서 다시 시도하면 **새 code**를 받는다.
- 닉네임 사전 검사: `/^[a-zA-Z0-9_가-힣]{2,20}$/` (trim + NFKC 후). 최종 판정은 서버.

### 5.1 재연동 시 계정 선택 생략 (`reauth`)

닉네임 화면의 Continue는 `authorize(provider, { reauth: true })`로 호출한다.
- Google `prompt=select_account`를 빼고 요청 → 방금 고른 계정으로 Google이 바로 돌려보내 **두 번째 창은 입력 없이 닫힌다.**
- 첫 시도의 계정 선택은 유지(여러 계정 사용자). state·PKCE는 재연동에도 동일하게 적용.
- Kakao는 첫 창에서 로그인·동의를 마쳤으면 원래 자동 통과.
- 브라우저에 Google 계정이 여러 개면 선택 화면이 다시 나올 수 있다 → 필요 시 `login_hint` 검토.

### 5.2 창을 1번으로 줄이는 방법 (미채택)

프론트만으로는 불가(소모된 code 재사용 불가, 신규 여부는 교환 후에만 앎). 백엔드가 `422`와 함께 1회용·단기 `signup_token`을 주고 `POST /v1/auth/oauth/complete {signup_token, nickname}`을 제공하면 가능하다. 현재는 5.1로 충분하다고 판단해 요청하지 않음.

---

## 6. 세션·토큰 (`session.ts`, `storage.ts`)

| 항목 | 규칙 |
|---|---|
| access token | JWT, 기본 15분(`expires_in` 초). 만료 **30초 전**부터 갱신 |
| refresh token | 불투명, 30일, **회전**(갱신 시 이전 값 즉시 폐기) |
| 저장 | access+refresh+user를 **하나의 JSON 값**으로 저장 → 회전 시 원자적 교체. 키 `bu.auth.session.v1` |
| 저장소 | 네이티브: `expo-secure-store`(Android Keystore, `keychainService: bottle-universe-auth`) / 웹: AsyncStorage(localStorage) — 개발용 |
| 갱신 | `POST /v1/auth/refresh {refresh_token}` → 로그인 응답과 같은 형식. 동시 호출은 **하나로 합류**(single-flight) |
| 경합 | 세션 epoch로 구분 — 진행 중 refresh 결과가 로그아웃·재로그인한 세션을 되살리거나 덮어쓰지 않음 |
| 앱 시작 | 저장된 세션 복원 → `GET /v1/auth/me`로 최신 user 반영. 오프라인·5xx면 저장된 user로 진입, 세션이 끊겼으면 로그인 화면 |
| 로그아웃 | 기기 토큰을 **먼저** 삭제 → `POST /v1/auth/logout {refresh_token}`(실패 무시). access JWT는 서버 즉시 폐기 기능이 없어 로컬에서 삭제 |

### 6.1 자동 갱신 규칙 (v0.2 §6)

| 응답 | 처리 |
|---|---|
| 보호 API `401 invalid_access_token` | refresh **1회** → 원래 요청 재시도. 재시도도 401이면 그대로 실패(루프 없음) |
| `401 missing_access_token` | refresh 안 함 → 로그인 화면 |
| refresh `401 invalid_refresh_token` | 토큰 삭제 → 강제 로그아웃("세션이 만료되었습니다") |
| `403 user_unavailable` (OAuth·refresh·`/me`·보호 API) | 토큰 삭제 → 강제 로그아웃("현재 사용할 수 없는 계정입니다"), 자동 갱신 중단 |
| OAuth 실패, 이메일 로그인 실패, refresh 자체 실패 | 자동 갱신 경로에 넣지 않음 |
| 네트워크 오류·5xx | 세션 유지, 다음에 재시도 |

새 보호 API는 `auth.authorizedFetch(url, init)`로 호출한다 — Bearer 첨부와 위 규칙을 한곳에서 처리.

---

## 7. 오류 계약 (`errors.ts`)

v0.2 본문: `{ "error": { "code", "message", "fields"? } }` (`fields`는 `validation_error`에만). 프론트는 **`error.code`로만 분기**하고 서버 `message`를 화면에 노출하지 않는다. 구버전 `{ "detail": { "code" } }`도 받는다.

| HTTP | code | 프론트 처리 |
|---|---|---|
| 400 | `invalid_redirect_uri` | "로그인 설정이 올바르지 않습니다" — 콘솔·허용 목록·요청 URI 대조 |
| 401 | `oauth_exchange_failed` | code 만료·재사용, redirect/PKCE 불일치 → provider 로그인부터 재시작. refresh 금지 |
| 401 | `missing_access_token` / `invalid_access_token` / `invalid_refresh_token` | 6.1 |
| 403 | `user_unavailable` | 6.1 |
| 409 | `nickname_already_taken` | 닉네임 재입력 → 새 code |
| 409 | `social_account_conflict` | 일반 오류 안내 |
| 422 | `nickname_required` | 닉네임 화면 → 새 code (5절). 닉네임을 보냈는데도 나오면 오류 문구 |
| 422 | `invalid_nickname` | 형식 안내 |
| 422 | `validation_error` | 요청 구성 오류 안내 |
| 404·405·500 | `not_found`·`method_not_allowed`·`internal_server_error` | 일반 오류. 무한 재시도 금지 |
| — | `network_error` | "네트워크 연결을 확인해 주세요" — 서버 미기동, CORS 차단, 15초 타임아웃 포함 |
| — | `cancelled`·`state_mismatch`·`config_missing` | 4절 |

본문이 없는 응답은 상태 코드로 대체 매핑(401→`invalid_access_token`, 403→`user_unavailable`, 409→`social_account_conflict`, 5xx→`internal_server_error`).

---

## 8. 환경변수 (`.env`, 공개 값만)

`EXPO_PUBLIC_*`는 앱 번들에 그대로 들어간다. **client secret·JWT secret·DB 주소는 넣지 않는다.** EAS 빌드에는 `.env`가 올라가지 않으므로 EAS 환경변수에 따로 등록한다.

| 변수 | 개발값 / 기본값 | 설명 |
|---|---|---|
| `EXPO_PUBLIC_AUTH_API_URL` | `http://localhost:8000` | 인증 API. 미설정 시 `EXPO_PUBLIC_API_URL` → `localhost:8000` 순으로 대체되므로 **항상 명시** |
| `EXPO_PUBLIC_API_URL` | `http://localhost:8001` | 스캔 백엔드(인증과 포트 분리) |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | v0.2 §3.2 값 | Web application client ID |
| `EXPO_PUBLIC_KAKAO_CLIENT_ID` | v0.2 §3.2 값 | REST API 키 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_REDIRECT_URI` | 비움 | 3.1 규칙 1번. 비우면 웹 origin 기준 자동 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_SCOPES` | 비움 | 2절 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_USE_PKCE` | `true` | `false`면 `code_verifier` 미전송 |
| `EXPO_PUBLIC_AUTH_LINK_HOST` | 비움 | App Link 호스트(예 `auth.example.com`). 설정 시 Android redirect와 intent filter가 바뀜 → dev client 재빌드 |

운영 빌드(`__DEV__ === false`)에서 인증 API 주소가 `https://`가 아니면 요청 전에 `config_missing`으로 차단한다.

---

## 9. Android App Link (운영)

| 항목 | 값 |
|---|---|
| `applicationId` | `com.bottleuniverse.app` (확정, 첫 Play 업로드 후 변경 불가) |
| 앱 스킴 | `bottleuniverse` |
| intent filter | `app.config.js`가 `EXPO_PUBLIC_AUTH_LINK_HOST` 있을 때만 주입: `autoVerify`, `https://<host>` + `pathPrefix` `/oauth`·`/auth/verify-email` |
| 검증 파일 | `https://auth.<도메인>/.well-known/assetlinks.json` (리다이렉트 없이 200, `application/json`) |
| 확인 | `adb shell pm get-app-links com.bottleuniverse.app` → `verified` |

### 9.1 서명 지문

| 키 | 용도 | SHA-1 | SHA-256 | Kakao 키 해시 |
|---|---|---|---|---|
| debug | `npx expo run:android` 로컬 빌드 (RN 템플릿 **공개 키**) | `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` | `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C` | `Xo8WBi6jzSxKDVR4drqm84yr9iU=` |
| upload | EAS 빌드 (`@bottle-universes-team/BottleUniverse`) | `35:A3:3E:D7:ED:55:17:9B:B7:08:DA:35:02:78:28:EF:79:E0:66:CE` | `CE:52:71:FA:24:44:FC:69:29:13:F2:51:76:7C:DB:80:ED:8D:9B:F0:2B:F2:F6:32:36:1A:E0:9F:33:4B:93:84` | `NaM+1+1VF5u3CNo1Ango73ngZs4=` |
| Play App Signing | 스토어 배포본 | 첫 AAB 업로드 후 | 첫 AAB 업로드 후 | 첫 AAB 업로드 후 |

| 등록 위치 | 운영 | 개발/스테이징 |
|---|---|---|
| `assetlinks.json` | upload + Play | debug + upload + Play |
| Kakao 플랫폼 키 해시 | upload + Play | debug 추가 가능 |

debug 키는 모든 RN/Expo 앱이 공유하는 공개 키이므로 **운영 도메인·운영 OAuth client에 등록하지 않는다.**

---

## 10. 보안·로깅

- authorization code, `code_verifier`, provider token, BU access/refresh token을 로그·분석 이벤트·오류 리포트·URL query에 남기지 않는다(테스트로 확인).
- 사용자 오류 문구는 프론트 상수만 쓴다(서버 `message`·원문 미노출).
- App Link 검증 실패 시 callback이 브라우저로 열려 `?code=`가 callback 호스트로 간다 → 인프라가 그 호스트의 접근 로그에서 query를 마스킹해야 한다.
- 웹 저장소(localStorage)는 개발용이다. 운영 대상은 Android(SecureStore).

---

## 11. 개발·테스트

| 도구 | 명령 | 용도 |
|---|---|---|
| 자동 테스트 | `npm run test:auth` | 요청 계약, state·PKCE, 오류 매핑, 세션 회전·경합·강제 로그아웃, 로그 유출(94개) |
| mock 인증 서버 | `npm run mock:auth` | 백엔드 없이 v0.2 흉내(8000 포트). 실제 provider 창 → 받은 code는 형식·1회 사용만 검사. provider당 사용자 1명. 보조: `POST /__mock/reset`·`/__mock/expire-access`·`/__mock/disable {"nickname"}`. **실제 백엔드와 동시 기동 금지** |
| 웹 실행 | `npm run web -- --clear` | `http://localhost:8081` |

로컬 포트: 인증 **8000** / 스캔 **8001** / Expo Web **8081**.

mock은 provider와의 실제 code 교환·PKCE 검증을 하지 않는다. 최종 확인은 실제 백엔드와의 Expo Web 공동 테스트(v0.2 §9 체크리스트)와, 도메인 개설 후 Android 실기기 테스트로 한다.

---

## 12. 미결 사항

| 항목 | 담당 | 상태 |
|---|---|---|
| 운영 도메인(`api.`·`auth.`), TLS, `assetlinks.json`, 운영 redirect 콘솔 등록 | 인프라 | 도메인 개설 예정 |
| EAS 환경변수 등록(`AUTH_LINK_HOST`, `AUTH_API_URL` https, client ID) | 프론트 | 도메인 개설 후 |
| Play App Signing 지문 | 프론트 | 첫 업로드 후 |
| Kakao 동의 항목(닉네임·이메일 필수/선택) → `EXPO_PUBLIC_KAKAO_SCOPES` | 기획·콘솔 | 미정 |
| Kakao 이메일 미제공 사용자 추가 정보 UX | 기획 | 미정 (현재 닉네임만으로 가입) |
| Kakao 실계정 PKCE 성공·잘못된 verifier 거절 | 백엔드·프론트 | 공동 테스트에서 확인 |
| iOS 소셜 로그인 | 기획 | 범위 밖 (지원 시 Universal Link 별도 설계) |
