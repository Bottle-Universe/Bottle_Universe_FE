# src/auth — 소셜 로그인 (Google / Kakao)

`Bottle Universe 소셜 로그인 연동 명세 v0.1` 을 **프론트 관점으로만** 구현한 모듈.
백엔드(`Bottle_Universe_BE`)는 이미 authorization code 를 교환해 BU 토큰을 발급한다.
프론트는 authorization code flow 의 앞단(브라우저에서 code 받기)과 토큰 수명주기만 담당한다.

## 흐름

```
AccountScreen ─▶ store.socialLogin(provider)
  └▶ auth.socialLogin(provider)            (src/auth/index.ts)
       ├─ authorize(provider)              social.ts  · expo-auth-session 로 브라우저 열기
       │    · state 자동 생성 + callback 에서 비교 (문서 §2·§9.2)
       │    · PKCE(S256) — usePKCE 시 code_verifier 동봉 (문서 §2)
       ├─ authApi.oauth(provider, {code, redirect_uri, code_verifier?})   api.ts
       │    · POST /v1/auth/oauth/{google|kakao}
       └─ setSession(LoginResponse)        session.ts · 토큰 저장
             └─ storage.ts · expo-secure-store(네이티브) / AsyncStorage(웹)
```

- **토큰 저장**: access+refresh+user 를 하나의 JSON 값으로 저장 → 회전 시 원자적 교체(문서 §7).
  네이티브는 Android Keystore / iOS Keychain(`expo-secure-store`), 웹은 SecureStore 미지원이라 AsyncStorage 폴백.
- **갱신**: `ensureFreshSession()` 이 만료 30초 전부터 `POST /v1/auth/refresh` 회전.
  동시 401 은 `refreshInFlight` 하나로 합류(single-flight, 문서 §9.7). 성공 시 두 토큰 함께 교체(§9.8).
- **강제 로그아웃**: refresh 가 `invalid_refresh_token` 이면 세션·로컬 프로필을 비우고
  `setForcedLogoutHandler` 로 앱에 통지(store 가 안내 문구 표시).
- **로그아웃**: `POST /v1/auth/logout` 실패 여부와 무관하게 기기 토큰 제거(문서 §9.9).
- **계정 식별자**: `db.accountId()` 가 `profile.sub`(BU user UUID) 를 우선 사용 →
  Kakao 이메일 미제공(문서 §6) 이어도 시음 기록이 안정적으로 유지된다.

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
