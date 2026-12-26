# src/auth — 로그인 (이메일 / Google / Kakao)

**백엔드 인증 계약 v0.2**(2026-10-01, `Bottle_Universe_BE` `docs/social-login-api.md`·`email-auth-api.md`·
`auth-integration-checklist.md`)를 **프론트 관점으로** 구현한 모듈. 백엔드는 authorization code 교환,
이메일 가입/인증/로그인, BU 토큰 발급을 담당하고, 프론트는 OAuth 앞단(브라우저에서 code 받기·state 검증),
이메일 폼 제출, 토큰 수명주기, 인증 링크 수신을 담당한다. 소셜·이메일 계약 모두 v0.2 로 **확정**됐다.

## 흐름

```
SignUpScreen "Sign up with ~"  ─▶ store.socialLogin(provider, nickname)   # 가입: 닉네임 먼저(문서 §9-7), 왕복 1번
LoginScreen "Continue with ~"  ─▶ store.socialLogin(provider)             # 로그인: 닉네임 생략
  └▶ auth.socialLogin(provider, nickname?) (src/auth/index.ts)
       ├─ authorize(provider)              social.ts  · expo-auth-session 로 브라우저 열기
       │    · state 자동 생성 + callback 에서 비교 (문서 §2·§9.2)
       │    · PKCE(S256) — usePKCE 시 code_verifier 동봉 (문서 §2)
       ├─ authApi.oauth(provider, {code, redirect_uri, code_verifier?, nickname?})   api.ts
       │    · POST /v1/auth/oauth/{google|kakao}
       └─ setSession(LoginResponse)        session.ts · 토큰 저장
             └─ storage.ts · expo-secure-store(네이티브) / AsyncStorage(웹)

# 로그인 화면에서 신규 계정이면 nickname_required(422) 로 거절됨 → WelcomeScreen 표시(문서 §8)
WelcomeScreen "Continue" ─▶ store.submitSocialNickname()
  └▶ store.socialLogin(provider, nickname, { reauth: true }) ─▶ (위와 동일, code 새로 받아 재연동)
       # reauth: Google prompt=select_account 생략 → 방금 고른 계정으로 바로 복귀(계정 선택은 첫 창에서 1번만)
```

**명세 §9-7 기준** — 소셜 가입은 SignUpScreen 에서 provider 인증 **전에** 닉네임을 받고 OAuth 요청에 함께 보낸다
(브라우저 왕복 1번). 백엔드가 "MVP 에서 가장 단순한 흐름"으로 권장한 방식과도 같다. 기존 사용자 로그인은 LoginScreen 에서 닉네임 없이 보낸다. 가입 화면에서 이미 가입된 소셜
계정으로 진행해도 백엔드가 기존 사용자로 로그인시킨다.
신규 사용자가 가입 대신 로그인 버튼을 누른 경우는 §8 대로 `422 nickname_required` → 닉네임 입력 →
**새 code 로** 재요청한다(authorization code 는 1회용이라 브라우저가 한 번 더 열린다).

- **HTTPS 강제**: 운영 빌드(`__DEV__ === false`)에서 인증 API 주소가 `https://` 가 아니면 요청 전에
  `config_missing` 으로 막는다(문서 §3). 개발 빌드는 로컬 `http://` 허용.
- **토큰 저장**: access+refresh+user 를 하나의 JSON 값으로 저장 → 회전 시 원자적 교체(문서 §7).
  네이티브는 Android Keystore / iOS Keychain(`expo-secure-store`), 웹은 SecureStore 미지원이라 AsyncStorage 폴백.
- **가입 토큰**: `422 nickname_required` 와 함께 받은 `signup_token`(10분·1회용)은 닉네임을 정하는 동안만 같은 저장소에 따로 둔다.
  그 사이 앱이 꺼져도 다음에 이름 화면부터 이어 간다. 9분이 지났거나 가입을 마치거나 취소하면 지운다.
- **갱신**: `ensureFreshSession()` 이 만료 30초 전부터 `POST /v1/auth/refresh` 회전.
  동시 401 은 `refreshInFlight` 하나로 합류(single-flight, 문서 §9.7). 성공 시 두 토큰 함께 교체(§9.8).
- **강제 로그아웃**: refresh/`me` 가 `invalid_refresh_token` 또는 `403 user_unavailable` 이면 세션·로컬 프로필을 비우고
  `setForcedLogoutHandler(reason)` 로 앱에 통지(store 가 사유별 안내 문구 표시). 앱 시작 시 복원 중에 끊긴 세션은
  저장된 user 로 되살리지 않는다. 네트워크 오류·5xx 로는 끊지 않는다.
- **로그아웃**: `POST /v1/auth/logout` 실패 여부와 무관하게 기기 토큰 제거(문서 §9.9).
- **계정 식별자**: `db.accountId()` 가 `profile.sub`(BU user UUID) 를 우선 사용 →
  Kakao 이메일 미제공(문서 §6) 이어도 시음 기록이 안정적으로 유지된다.

## 이메일 인증 링크

가입([SignUpScreen.tsx](../screens/SignUpScreen.tsx)) → 202(토큰 없음) → 백엔드가 인증 메일 발송.
링크를 열면 앱/웹이 `token` 을 `POST /v1/auth/email/verify` 로 보내고, **성공 응답이 로그인 응답과 같아 즉시 로그인**된다
(링크 GET 만으로는 인증되지 않는다). token 은 20~256자, 24시간 유효, 1회용. 재발송하면 이전 링크는 무효.

| 환경 | 링크 (백엔드 v0.2 §5.1) |
| --- | --- |
| Android 개발 | `bottleuniverse://verify?token=...` |
| Expo Web | `http://localhost:8081/auth/verify-email?token=...` — 백엔드 `EMAIL_VERIFICATION_URL` 에 이 경로 전달 |
| Android 운영 | `https://auth.<도메인>/auth/verify-email?token=...` — App Link(`app.config.js` 가 intent filter 주입) |

- 수신: [store.tsx](../state/store.tsx)의 `useEffect`가 `Linking.getInitialURL()`(콜드스타트) +
  `Linking.addEventListener('url', ...)`(포그라운드)로 URL을 받아 경로가 `verify`(호스트) 또는 `auth/verify-email` 이면 처리.
  웹은 `Linking.parse` 가 값을 한 번 더 decode 하므로 `URLSearchParams` 값을 그대로 쓰고, 처리 후 주소창의 token 을 지운다.
- 처리: `verifyEmailToken` → `auth.verifyEmail(token)` → 세션 저장 + 프로필 반영, 결과를 `st.emailVerify`에 저장.
- 표시: [EmailVerifyScreen.tsx](../screens/EmailVerifyScreen.tsx)를 `App.tsx` 최상위(z7)에 오버레이로 렌더.
- 개발 서버는 `EMAIL_BACKEND=console` 이라 메일 대신 백엔드 로그에 링크가 찍힌다 — 그 링크를 브라우저에 열어 검증.
- 가입 실패 `503 email_delivery_failed`(계정은 생겼을 수 있음)·`409 email_already_registered` 는 가입 반복 대신
  로그인 화면 + 재발송 버튼으로 보낸다.

## 설정 (`.env`)

`EXPO_PUBLIC_*` 만 사용(클라이언트 번들에 인라인 — 공개 값). client secret 은 넣지 않는다.

| 변수 | 설명 |
| --- | --- |
| `EXPO_PUBLIC_AUTH_API_URL` | 인증 API 주소. 미설정 시 `EXPO_PUBLIC_API_URL` 재사용 |
| `EXPO_PUBLIC_AUTH_LINK_HOST` | **App Link 도메인**(호스트만, 예 `auth.example.com`). 설정 시 Android 의 `redirect_uri` 가 `https://<host>/oauth/<provider>/callback` 로 구성되고 `app.config.js` 가 `intentFilters` 를 주입 |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | 백엔드 교환에 쓰는 **Web application** OAuth client ID 와 동일(문서 §10) |
| `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` | 명시 redirect(최우선). provider 콘솔 등록값과 완전히 동일해야 함. 우선순위: 이 값 → App Link(Android+`AUTH_LINK_HOST`) → `bottleuniverse://oauth/google/callback` |
| `EXPO_PUBLIC_KAKAO_CLIENT_ID` | Kakao **REST API 키**(문서 §11). Native App Key 아님 |
| `EXPO_PUBLIC_KAKAO_REDIRECT_URI` | 위와 동일 규칙 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_SCOPES` | 선택. Google 기본 `openid email profile`(공백 구분). Kakao 기본 비움(콘솔 기본 동의창), 지정 시 쉼표 구분 동의항목 ID |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_USE_PKCE` | 선택. 기본 `true`(S256). `false` 시 `code_verifier` 미전송 |

`app.json` 에 `"scheme": "bottleuniverse"` 추가됨(도메인 확정 전 로컬 개발용 기본 redirect URI).
[app.config.js](../../app.config.js) 는 `app.json` 을 그대로 두고 `EXPO_PUBLIC_AUTH_LINK_HOST` 가 있을 때만
Android `intentFilters`(`autoVerify: true`, `https://<host>/oauth*`·`/auth/verify-email*`)를 덧붙인다. 없으면 no-op.

## 백엔드 확정 계약 (v0.2)

- **callback 구조 = Android App Link**: 앱이 App Link 로 `code`/`state` 를 받는다 → 앱이 `state` 검증 →
  `POST /v1/auth/oauth/{provider}` 로 `code` 전달 → BU 토큰 수신. "백엔드 callback 후 딥링크" 방식은 도입하지 않는다.
- **`state` = 앱 책임**: 매 로그인마다 예측 불가능한 값 생성, callback 값이 다르면 중단([social.ts](social.ts)).
  백엔드 요청에는 `state` 필드가 없다.
- **PKCE = S256**: `code_verifier` 는 로그인 시도 동안만 보관, PKCE 를 썼을 때만 전송(서버 최대 256자).
- **`redirect_uri`**: 서버 허용 목록과 콘솔 등록값이 **바이트 단위로 동일**해야 한다. 목록 밖이면 `400 invalid_redirect_uri`
  (provider 교환 전 거절이라 code 는 소모되지 않음). 개발용 `http://localhost:8081/oauth/{google,kakao}/callback` 등록·허용 완료,
  운영은 `https://auth.<도메인>/oauth/{google,kakao}/callback`.
- **`nickname`**: 요청 JSON 최상위 필드. 신규 사용자 생성엔 필수, 기존 계정은 생략 가능. 2~20자, 한글 완성형·영문·숫자·밑줄,
  NFKC 정규화·대소문자 무시 전체 고유. **기존 계정(같은 소셜 계정 또는 검증된 이메일로 연결)이 닉네임을 동봉하면 무시하고
  200 + 기존 닉네임**을 준다(가입 화면에서 기존 사용자가 진행해도 안전). 성공 응답에 `is_new_user` 는 없다.
- **Google**: Web client ID + 시스템 브라우저 + App Link 방식이라 Android OAuth client 는 쓰지 않는다. scope `openid email profile`.
- **Kakao**: scope 는 **쉼표 구분**(예: `profile_nickname,account_email`) — [config.ts](config.ts)가 `extraParams.scope` 로 보낸다.
  이메일 미제공 사용자는 `email=null`, `is_email_verified=false`.
- **토큰**: access 15분(`expires_in` 초), refresh 30일·회전. `/me` 의 `invalid_access_token` 에서만 refresh 1회
  (`missing_access_token` 은 재로그인). OAuth·이메일 로그인 실패와 refresh 자체 실패는 자동 갱신에 넣지 않는다.

오류 본문(v0.2): `{ "error": { "code", "message", "fields"? } }` — `fields` 는 `validation_error` 에만. 프론트는 `error.code` 로만
분기한다([errors.ts](errors.ts)). 구버전 `{ "detail": { "code" } }` 도 계속 받는다.

| HTTP | `error.code` | 프론트 처리 |
| --- | --- | --- |
| 400 | `invalid_redirect_uri` | 설정 오류 안내(서버 목록·콘솔·요청 URI 대조) |
| 400 | `invalid_or_expired_verification_token` | 링크 만료·사용됨 안내 → 재발송 |
| 401 | `oauth_exchange_failed` | 새 OAuth 로그인부터 재시작. refresh 금지 |
| 401 | `invalid_credentials` | 이메일/비밀번호 확인. refresh 금지 |
| 401 | `missing_access_token` / `invalid_refresh_token` | 토큰 삭제 후 재로그인 |
| 401 | `invalid_access_token` | 보호 API 에서 refresh 1회, 실패 시 재로그인 |
| 403 | `email_not_verified` | 인증·재발송 안내(로그인 화면 재발송 버튼) |
| 403 | `user_unavailable` | 토큰 삭제·사용 불가 안내, 자동 갱신 중단 |
| 409 | `email_already_registered` | 로그인 화면 + 재발송 버튼 |
| 409 | `nickname_already_taken` | 닉네임 재입력(소셜 신규 가입은 새 code 로) |
| 409 | `social_account_conflict` | 일반 오류 안내 |
| 422 | `nickname_required` | 닉네임 화면 → **새 code 로** 재시도 |
| 422 | `invalid_nickname` / `validation_error` | 형식 안내 / 요청 구성 확인 |
| 404·405 | `not_found` / `method_not_allowed` | 일반 오류 안내 |
| 500 | `internal_server_error` | 일반 오류 안내, 무한 재시도 금지 |
| 503 | `email_delivery_failed` | 잠시 후 재발송 |

## App Link 셋업 체크리스트 (도메인 확정 후)

1. `EXPO_PUBLIC_AUTH_LINK_HOST=auth.<서비스도메인>` 설정(`.env` / EAS 환경변수).
2. **dev client 재빌드** — `intentFilters` 는 네이티브 매니페스트라 Metro 재시작만으론 반영되지 않는다
   (`npx expo prebuild --clean` 후 `npx expo run:android`). Expo Go 에서는 이 도메인을 앱이 받을 수 없다.
3. 해당 호스트에 `https://auth.<서비스도메인>/.well-known/assetlinks.json` 배포(인프라 담당, 아래 템플릿).
   `autoVerify` 는 설치 시점에 이 파일을 확인한다 — 실패하면 https 링크가 앱이 아니라 **브라우저로 열린다**.
4. Google Console(Web client 승인된 redirect URI)과 Kakao Developers(Redirect URI)에
   `https://auth.<서비스도메인>/oauth/google/callback`, `.../oauth/kakao/callback` 을 정확히 등록.
5. 확인: `adb shell pm get-app-links com.bottleuniverse.app` 로 도메인 상태가 `verified` 인지 본다.

## 패키지명과 서명 키

`applicationId` = **`com.bottleuniverse.app`** (`app.json` `android.package`, 확정). 첫 Play 업로드 이후 변경 불가.

| 키 | 어디서 쓰나 | SHA-256 지문 |
| --- | --- | --- |
| debug | `npx expo run:android` 로컬 빌드. prebuild 가 만드는 `android/app/debug.keystore` | `FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C` (SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25`) |
| upload (release) | EAS Build(`eas.json`, `@bottle-universes-team/BottleUniverse`). 키스토어는 EAS 가 생성·보관 | `CE:52:71:FA:24:44:FC:69:29:13:F2:51:76:7C:DB:80:ED:8D:9B:F0:2B:F2:F6:32:36:1A:E0:9F:33:4B:93:84` (SHA-1 `35:A3:3E:D7:ED:55:17:9B:B7:08:DA:35:02:78:28:EF:79:E0:66:CE`, Kakao 키 해시 `NaM+1+1VF5u3CNo1Ango73ngZs4=`) |
| Play App Signing | Play 스토어 배포본. Google 이 생성 | 첫 AAB 업로드 후 Play Console → 앱 무결성에서 확인 |

Kakao Developers 는 hex 지문이 아니라 **키 해시**(SHA-1 바이트의 Base64)를 받는다. debug 키 해시: `Xo8WBi6jzSxKDVR4drqm84yr9iU=`.
다른 키는 `node -e "console.log(Buffer.from('<SHA-1 콜론 제거>','hex').toString('base64'))"` 로 변환한다.

⚠️ **debug 키는 React Native 템플릿에 들어 있는 공개 키**다(모든 RN/Expo 앱이 기본으로 같은 키를 쓴다).
누구나 이 키로 서명한 앱을 만들 수 있으므로 **운영 도메인의 `assetlinks.json`과 운영 OAuth client 에는 넣지 않는다.**
debug 빌드로 소셜 로그인을 테스트하려면 개발/스테이징용 도메인·client 에만 등록한다.
(참고: `~/.android/debug.keystore` 는 Android Studio 가 PC 마다 만드는 별개 키라 Expo 빌드와 무관하다.)

운영 도메인 `assetlinks.json`:

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.bottleuniverse.app",
      "sha256_cert_fingerprints": [
        "CE:52:71:FA:24:44:FC:69:29:13:F2:51:76:7C:DB:80:ED:8D:9B:F0:2B:F2:F6:32:36:1A:E0:9F:33:4B:93:84",
        "<Play App Signing SHA-256>"
      ]
    }
  }
]
```

개발/스테이징 도메인은 위 목록에 debug SHA-256 을 추가한다.

**EAS 빌드 시 환경변수**: `.env` 는 gitignore 라 EAS 로 업로드되지 않는다. `EXPO_PUBLIC_*`(특히 `app.config.js` 가
빌드 시 읽는 `EXPO_PUBLIC_AUTH_LINK_HOST`)는 EAS 환경변수(development / preview / production)에 따로 등록해야 한다.

## 아직 미정 / 범위 밖

- **운영 도메인** — 정해지면 위 체크리스트만 수행하면 된다(코드 변경 없음).
- **Play App Signing 지문** — Play Console 에 앱 생성 후 첫 AAB 업로드 시 발급. `assetlinks.json`·Kakao 키 해시에 추가.
- **iOS**: 백엔드 결정이 Android App Link 뿐이라 iOS 소셜 로그인은 범위 밖이다. `ASWebAuthenticationSession`
  은 https redirect 를 iOS 17.4+ 에서 `preferUniversalLinks` 로만 받고(Expo 문서), 그러려면
  `ios.associatedDomains` + `apple-app-site-association` 이 추가로 필요하다. iOS 를 지원할 때 별도 결정.
- **Kakao 이메일 미제공 사용자 추가 정보 UX**: 현재는 `nickname` 을 표시 이름으로 쓰고 이메일은 없이 진행.

## 로깅 금지 (문서 §3·§9.10)

authorization code, `code_verifier`, provider token, BU access/refresh token 을
로그·분석 이벤트·오류 리포트·URL query 에 남기지 않는다. 이 모듈은 토큰을 콘솔에 출력하지 않는다.

## 테스트

```sh
npm run test:auth
```

의존성 추가 없이 Node 내장 러너(`node --test`, Node 22.18+/24)로 돈다. `tests/auth/hooks.mjs` 가
`react-native`·`expo-*` 를 `tests/auth/stubs/` 의 스텁으로 바꾸고 확장자 없는 import 를 `.ts` 로 풀어 준다.

- **검증하는 것**: 오류 코드 매핑, 닉네임 규칙, redirect_uri 우선순위, `app.config.js`, 요청 본문 계약
  (`code`/`redirect_uri`/`code_verifier?`/`nickname?`), `state` 검증·취소·오류 시 code 미전송, code 1회 사용,
  SecureStore 저장, refresh 회전·single-flight·강제 로그아웃·로그아웃, 진행 중 refresh 와 로그아웃/재로그인 경합,
  토큰·code 의 로그 유출.
- **검증하지 않는 것**: 실제 백엔드(문서화된 계약을 흉내 내는 가짜 서버를 상대로 함), 실제 `expo-auth-session`
  (state 난수·PKCE 해시·Custom Tab 의 App Link 복귀), `store.tsx`/화면(닉네임 화면 전환 등 React 계층),
  15초 fetch 타임아웃. 이 부분은 실기기 + 실제 백엔드 staging 에서 확인해야 한다.
- 테스트는 사용자의 `.env` 를 읽지 않는다(각 파일이 필요한 `EXPO_PUBLIC_*` 를 스스로 설정).

### 백엔드 없이 화면 흐름 확인 — mock 인증 서버

```sh
npm run mock:auth          # http://localhost:8000 에 v0.2 를 흉내 낸 가짜 인증 서버(실제 백엔드와 동시에 띄우지 말 것)
npm run web -- --clear     # http://localhost:8081
```

[scripts/mock-auth-server.mjs](../../scripts/mock-auth-server.mjs) — 소셜 가입(실제 Google/Kakao 로그인 창 → 받은 code 를 형식·1회 사용만 검사),
닉네임 오류, 이메일 가입·인증(링크는 mock 콘솔에 출력)·로그인, refresh 회전, 로그아웃, v0.2 오류 envelope 를 흉내 낸다.
provider 마다 사용자 1명(첫 로그인 = 신규)이고 상태는 메모리에만 있다. 보조 엔드포인트:
`POST /__mock/reset`(초기화), `/__mock/expire-access`(access 무효화 → refresh 확인), `/__mock/disable` `{"nickname"}`(→ `user_unavailable`),
`GET /__mock/state`. 환경변수 `MOCK_ACCESS_TTL`(초), `MOCK_EMAIL_FAIL=1`(가입 시 503).
**실제 provider code 교환·PKCE 검증은 하지 않으므로** 최종 확인은 실제 백엔드와의 공동 테스트로 한다.

### 보호 API 호출 — `authorizedFetch`

인증이 필요한 새 API 는 `auth.authorizedFetch(url, init)` 로 호출한다. Bearer 첨부, `invalid_access_token` 에서만 refresh 1회 후 재시도
(동시 요청은 refresh 하나로 묶음), `user_unavailable`·refresh 실패 시 세션 정리까지 v0.2 §6 규칙을 처리한다.
