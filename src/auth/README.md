# src/auth — 로그인 (이메일 / Google / Kakao)

`Bottle Universe 소셜 로그인 연동 명세 v0.1` + 백엔드 로드맵 §3.2(이메일 인증)·§3.3(소셜 닉네임)을
**프론트 관점으로만** 구현한 모듈. 백엔드(`Bottle_Universe_BE`)는 이미 authorization code 교환,
이메일 가입/인증/로그인, BU 토큰 발급을 갖추고 있다. 프론트는 OAuth 앞단(브라우저에서 code 받기),
이메일 폼 제출, 토큰 수명주기, 인증 메일 딥링크 수신을 담당한다.

⚠️ 이메일 가입/인증(`EmailSignupPayload` 등, [types.ts](types.ts))과 오류 코드(`email_not_verified`,
`nickname_required` 등, [errors.ts](errors.ts))는 **`docs/social-login-api.md` 상당의 확정 문서가 아직
없어 로드맵 서술에서 역추론한 추정값**이다. 문서가 오면 `types.ts`/`api.ts`/`errors.ts`를 대조해 갱신할 것.

## 흐름

```
LoginScreen "Continue with ~" ─▶ store.socialLogin(provider)          # 닉네임 없이 1차 시도
  └▶ auth.socialLogin(provider)            (src/auth/index.ts)
       ├─ authorize(provider)              social.ts  · expo-auth-session 로 브라우저 열기
       │    · state 자동 생성 + callback 에서 비교 (문서 §2·§9.2)
       │    · PKCE(S256) — usePKCE 시 code_verifier 동봉 (문서 §2)
       ├─ authApi.oauth(provider, {code, redirect_uri, code_verifier?})   api.ts
       │    · POST /v1/auth/oauth/{google|kakao}
       └─ setSession(LoginResponse)        session.ts · 토큰 저장
             └─ storage.ts · expo-secure-store(네이티브) / AsyncStorage(웹)

# 신규 계정이면 위 호출이 nickname_required 로 거절됨(로드맵 §3.3) → SocialNicknameScreen 표시
SocialNicknameScreen "Continue" ─▶ store.submitSocialNickname()
  └▶ store.socialLogin(provider, nickname) ─▶ (위와 동일, code 새로 받아 재연동)
```

**소셜 로그인/가입은 화면이 하나** — LoginScreen 의 "Continue with Google/Kakao"만 있으면 되고, 기존/신규
계정 여부는 백엔드가 판정한다. SignUpScreen 은 이메일 가입 전용이며 소셜 버튼이 없다. authorization
code 는 1회용(문서 §8)이라 신규 계정 판정 시 브라우저가 한 번 더 열린다 — "최초 연동 직후 닉네임 설정"을
완전히 매끄러운 단일 왕복으로 만들려면 백엔드가 code exchange 를 코드/닉네임 두 단계로 쪼개는 API가
필요하다(현재는 없음 — §3.3 계약이 한 요청에 `nickname`을 동봉하는 방식이라 이 우회로 구현했다).

- **토큰 저장**: access+refresh+user 를 하나의 JSON 값으로 저장 → 회전 시 원자적 교체(문서 §7).
  네이티브는 Android Keystore / iOS Keychain(`expo-secure-store`), 웹은 SecureStore 미지원이라 AsyncStorage 폴백.
- **갱신**: `ensureFreshSession()` 이 만료 30초 전부터 `POST /v1/auth/refresh` 회전.
  동시 401 은 `refreshInFlight` 하나로 합류(single-flight, 문서 §9.7). 성공 시 두 토큰 함께 교체(§9.8).
- **강제 로그아웃**: refresh 가 `invalid_refresh_token` 이면 세션·로컬 프로필을 비우고
  `setForcedLogoutHandler` 로 앱에 통지(store 가 안내 문구 표시).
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
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | 백엔드 교환에 쓰는 **Web application** OAuth client ID 와 동일(문서 §10) |
| `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` | provider 콘솔 등록값과 완전히 동일. 미설정 시 `bottleuniverse://oauth/google/callback` |
| `EXPO_PUBLIC_KAKAO_CLIENT_ID` | Kakao **REST API 키**(문서 §11). Native App Key 아님 |
| `EXPO_PUBLIC_KAKAO_REDIRECT_URI` | 위와 동일 규칙 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_SCOPES` | 선택. Google 기본 `openid email profile`, Kakao 기본 비움 |
| `EXPO_PUBLIC_{GOOGLE,KAKAO}_USE_PKCE` | 선택. 기본 `true`(S256). `false` 시 `code_verifier` 미전송 |

`app.json` 에 `"scheme": "bottleuniverse"` 추가됨(기본 redirect URI 용).

## 배포 전 확정 필요 (문서 §13 — 프론트 관련)

- **운영 callback URI**: Google/Kakao 콘솔, `EXPO_PUBLIC_*_REDIRECT_URI`, 백엔드로 넘기는 `redirect_uri`
  세 곳의 문자열이 **완전히 동일**해야 한다. 확정되면 env 값만 채우면 된다.
- **Android `applicationId`**: 현재 `com.anonymous.BottleUniverse` (`app.json`). 확정 후 교체.
- **서명 지문(SHA-1/-256)**: debug·release·Play App Signing 각각을 provider 콘솔에 등록.
- **redirect 수신 방식**: Google **Web** client 는 커스텀 스킴 redirect 를 허용하지 않는다.
  운영에서는 `https://<프론트인증도메인>/oauth/<provider>/callback` 호스팅 페이지가
  `code`·`state` 를 받아 `bottleuniverse://` 로 302 되돌리는 브리지가 필요하다(App Link 검증 대안).
- **Kakao 이메일 미제공 사용자 추가 정보 UX**: 현재는 `display_name || email || 'Explorer'` 로 표시만 함.

## 로깅 금지 (문서 §3·§9.10)

authorization code, `code_verifier`, provider token, BU access/refresh token 을
로그·분석 이벤트·오류 리포트·URL query 에 남기지 않는다. 이 모듈은 토큰을 콘솔에 출력하지 않는다.
