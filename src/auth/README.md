# src/auth — 로그인 (이메일 / Google / Kakao)

`Bottle Universe 소셜 로그인 연동 명세 v0.1` + 백엔드 로드맵 §3.2(이메일 인증)·§3.3(소셜 닉네임)을
**프론트 관점으로만** 구현한 모듈. 백엔드(`Bottle_Universe_BE`)는 이미 authorization code 교환,
이메일 가입/인증/로그인, BU 토큰 발급을 갖추고 있다. 프론트는 OAuth 앞단(브라우저에서 code 받기),
이메일 폼 제출, 토큰 수명주기, 인증 메일 딥링크 수신을 담당한다.

**소셜 로그인 계약은 백엔드 답변으로 확정**됐다(아래 "백엔드 확정 계약"). 반면 **이메일** 가입/인증
(`EmailSignupPayload` 등, [types.ts](types.ts))과 이메일 쪽 오류 코드(`invalid_credentials`, `email_conflict`,
`email_not_verified` 코드명)는 **아직 확정 문서가 없어 로드맵 서술에서 역추론한 추정값**이다.
문서가 오면 `types.ts`/`api.ts`/`errors.ts`를 대조해 갱신할 것.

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

# 로그인 화면에서 신규 계정이면 nickname_required(422) 로 거절됨 → SocialNicknameScreen 표시(문서 §8)
SocialNicknameScreen "Continue" ─▶ store.submitSocialNickname()
  └▶ store.socialLogin(provider, nickname) ─▶ (위와 동일, code 새로 받아 재연동)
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
- **갱신**: `ensureFreshSession()` 이 만료 30초 전부터 `POST /v1/auth/refresh` 회전.
  동시 401 은 `refreshInFlight` 하나로 합류(single-flight, 문서 §9.7). 성공 시 두 토큰 함께 교체(§9.8).
- **강제 로그아웃**: refresh/`me` 가 `invalid_refresh_token` 또는 `403 user_unavailable` 이면 세션·로컬 프로필을 비우고
  `setForcedLogoutHandler(reason)` 로 앱에 통지(store 가 사유별 안내 문구 표시). 앱 시작 시 복원 중에 끊긴 세션은
  저장된 user 로 되살리지 않는다. 네트워크 오류·5xx 로는 끊지 않는다.
- **로그아웃**: `POST /v1/auth/logout` 실패 여부와 무관하게 기기 토큰 제거(문서 §9.9).
- **계정 식별자**: `db.accountId()` 가 `profile.sub`(BU user UUID) 를 우선 사용 →
  Kakao 이메일 미제공(문서 §6) 이어도 시음 기록이 안정적으로 유지된다.

## 이메일 인증 딥링크 (`bottleuniverse://verify?token=...`)

가입([SignUpScreen.tsx](../screens/SignUpScreen.tsx))이 성공하면 백엔드가 인증 메일을 보낸다(로드맵 §3.2).
그 메일 속 링크를 사용자가 탭했을 때 앱이 `token`을 받아 `POST /v1/auth/email/verify`를 호출해야 하는데,
지금은 **`bottleuniverse://verify?token=<token>` 커스텀 스킴으로 온다고 가정**하고 수신부만 구현해 뒀다.

- 수신: [store.tsx](../state/store.tsx)의 `useEffect`가 `Linking.getInitialURL()`(콜드스타트) +
  `Linking.addEventListener('url', ...)`(포그라운드)로 URL을 받아 `parse()`한 뒤
  `path === 'verify' | hostname === 'verify'` && `queryParams.token`이면 `verifyEmailToken(token)` 호출.
- 처리: `verifyEmailToken` → `auth.verifyEmail(token)` → 성공/실패를 `st.emailVerify`에 저장.
- 표시: [EmailVerifyScreen.tsx](../screens/EmailVerifyScreen.tsx)를 `App.tsx` 최상위(z7)에 오버레이로 렌더 —
  앱이 어느 화면에 있든(인트로 위에도) 링크를 열면 바로 보인다.

⚠️ **확정 전 가정**: 실제 메일 링크가 이 커스텀 스킴인지, 아니면 백엔드가 직접 호스팅하는
`https://` 페이지(서버가 자체적으로 인증 처리하고 앱 호출이 아예 불필요한 방식)인지 백엔드와 확인 안 됨.
후자라면 이 딥링크 수신부는 조용히 아무 일도 안 하고, `verify` 관련 프론트 코드가 불필요해진다.
전자로 확정되면 OAuth callback URI(위 §13)와 똑같이 도메인/App Link 여부만 정하면 된다.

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
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_SCOPES` | 선택. Google 기본 `openid email profile`, Kakao 기본 비움 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_USE_PKCE` | 선택. 기본 `true`(S256). `false` 시 `code_verifier` 미전송 |

`app.json` 에 `"scheme": "bottleuniverse"` 추가됨(도메인 확정 전 로컬 개발용 기본 redirect URI).
[app.config.js](../../app.config.js) 는 `app.json` 을 그대로 두고 `EXPO_PUBLIC_AUTH_LINK_HOST` 가 있을 때만
Android `intentFilters`(`autoVerify: true`, `https://<host>/oauth*`)를 덧붙인다. 없으면 no-op.

## 백엔드 확정 계약 (소셜 로그인)

- **callback 구조 = Android App Link**: 앱이 App Link 로 `code`/`state` 를 받는다 → 앱이 `state` 검증 →
  `POST /v1/auth/oauth/{provider}` 로 `code` 전달 → BU 토큰 수신. "백엔드 callback 후 `bottleuniverse://`
  딥링크" 방식은 도입하지 않는다(이전에 여기 적어 뒀던 https→스킴 302 브리지 페이지는 **불필요**).
- **`state` = 앱 책임**: 매 로그인마다 예측 불가능한 값 생성, callback 값이 다르면 중단([social.ts](social.ts)).
  백엔드는 `state` 를 받지도 검증하지도 않는다.
- **PKCE = S256 권장**: `code_verifier` 는 로그인 시도 동안만 메모리에 보관, PKCE 를 썼을 때만 전송.
  임의 문자열이나 Swagger 의 `"string"` 금지.
- **`redirect_uri`**: `https://auth.<서비스도메인>/oauth/{google|kakao}/callback` 형식으로 통일.
  Google Console · Kakao Developers · authorization 요청 · 백엔드 POST 4곳이 **바이트 단위로 동일**해야 한다.
  (백엔드는 운영 전 서버측 redirect_uri allowlist 검증을 추가할 예정 — 등록한 문자열과 다르면 거절된다.)
- **`nickname`**: 요청 JSON 최상위 필드. 신규 사용자 생성엔 필수, 기존 소셜 계정은 생략 가능.
  2~20자, 한글·영문·숫자·밑줄, 대소문자 무시 전체 고유. 성공 응답의 `user.nickname` 은 항상 존재
  → `toProfile()` 이 표시 이름으로 사용한다.

| HTTP | `detail.code` | 프론트 처리 |
| --- | --- | --- |
| 401 | `oauth_exchange_failed` | code 만료·재사용, redirect URI/PKCE 불일치, provider 설정 오류 → 새 OAuth 로그인부터 재시작 |
| 403 | `user_unavailable` | 토큰 삭제 후 안내 |
| 409 | `nickname_already_taken` | 닉네임 화면 유지 + 재입력 안내 |
| 409 | `social_account_conflict` | 일반 오류 안내 |
| 422 | `nickname_required` | 신규 가입 → 닉네임 화면 → **새 code 로** 재시도 |
| 422 | `invalid_nickname` | 닉네임 화면 유지 + 형식 안내 |
| 422 | FastAPI 검증 오류(`detail` 이 배열) | 요청 구성 오류(`code`/`redirect_uri` 누락·길이 초과 등) — `validation_error` |

오류 본문은 현재 `{ "detail": { "code": "..." } }`(`oauth_exchange_failed` 만 `message` 동봉)이며,
백엔드가 운영 전 `{ "error": { "code", "message" } }` 로 통일하길 권장했다. [errors.ts](errors.ts)의
`toAuthError` 는 **두 형태를 모두 받는다** — 통일돼도 코드 변경 없이 동작한다.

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
| upload (release) | EAS Build(`eas.json`). 키스토어는 EAS 가 생성·보관 | `eas credentials -p android` 로 생성 후 확인 |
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
        "<EAS 업로드 키 SHA-256>",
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
- **EAS 업로드 키·Play App Signing 지문** — `eas init`(Expo 계정 연결) → `eas credentials` 로 키 생성 후 기입.
- **iOS**: 백엔드 결정이 Android App Link 뿐이라 iOS 소셜 로그인은 범위 밖이다. `ASWebAuthenticationSession`
  은 https redirect 를 iOS 17.4+ 에서 `preferUniversalLinks` 로만 받고(Expo 문서), 그러려면
  `ios.associatedDomains` + `apple-app-site-association` 이 추가로 필요하다. iOS 를 지원할 때 별도 결정.
- **Kakao 이메일 미제공 사용자 추가 정보 UX**: 현재는 `nickname` 을 표시 이름으로 쓰고 이메일은 없이 진행.
- **이메일 인증 링크 형태**(위 딥링크 절)는 여전히 백엔드와 미확인.

## 로깅 금지 (문서 §3·§9.10)

authorization code, `code_verifier`, provider token, BU access/refresh token 을
로그·분석 이벤트·오류 리포트·URL query 에 남기지 않는다. 이 모듈은 토큰을 콘솔에 출력하지 않는다.

## 테스트

```sh
node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
  --import ./tests/auth/register.mjs --test tests/auth/*.test.mjs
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
