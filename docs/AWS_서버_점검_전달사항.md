# AWS 서버 연동 점검 — 백엔드·서버 전달사항

- 작성일: 2026-11-10
- 작성: 프론트엔드 (Android / Expo Web)
- 대상: 백엔드 담당자, 서버 배포 담당자
- 점검 대상: AWS EC2 `bottle-universe` (`http://3.36.98.178`, 포트 80, Caddy → uvicorn)
- 기준 계약: 백엔드 인증 계약 v0.2 (`social-login-api.md`, `email-auth-api.md`, `frontend-auth-handoff.md`), 리뷰·향미·추천 API (`main` `72c1873`)

Client Secret, 실제 authorization code, token 값은 이 문서에 포함하지 않았습니다.

## 요약

| 구분 | 상태 |
|---|---|
| 인증 API 형식·CORS·redirect 허용 목록 | 정상 |
| Google 콘솔 개발용 redirect URI 등록 | 정상 (확인 완료) |
| **실제 Google 로그인** | **실패 — `401 oauth_exchange_failed`** (서버의 provider 토큰 교환 단계) |
| Kakao 실제 로그인 | 미확인 (Google 해결 후 확인) |
| 리뷰·향미·추천 API | 서버에 미배포 |
| 상품 DB | 비어 있음 (`catalog_empty`) |

## 1. Google 로그인 실패 — 가장 급함

### 1.1 증상

| 항목 | 값 |
|---|---|
| 발생 시각 | 2026-11-10 15:38:10 KST (06:38:10 GMT) |
| 환경 | Expo Web `http://localhost:8081` → `http://3.36.98.178` |
| 요청 | `POST /v1/auth/oauth/google` |
| 응답 | `401 {"error":{"code":"oauth_exchange_failed", ...}}` |

### 1.2 프론트에서 확인된 사항

- 요청은 **1회** 전송되었습니다. Network 탭의 `OPTIONS 200`은 브라우저가 자동으로 보내는 CORS 사전 확인(preflight)이며, 실제 요청은 그 뒤의 `POST` 1건입니다.
- 전송 내용: Google이 발급한 실제 code, `redirect_uri=http://localhost:8081/oauth/google/callback`, PKCE `code_verifier`(S256).
- CORS 통과: 응답 헤더 `Access-Control-Allow-Origin: http://localhost:8081`.
- 서버 redirect 허용 목록 정상 — 별도 점검 요청(임의 문자열 code) 결과:

| 요청한 `redirect_uri` | 서버 응답 | 의미 |
|---|---|---|
| `http://localhost:8081/oauth/google/callback` | `401 oauth_exchange_failed` | 허용 목록 통과, provider 교환 단계까지 진행 |
| `http://localhost:9999/wrong` | `400 invalid_redirect_uri` | 미등록 URI는 교환 전 거절 |

- Google 콘솔 등록 정상: 등록된 URI로 authorization 요청 시 Google 로그인 화면, 미등록 URI는 `redirect_uri_mismatch` 오류 페이지로 이동.
- 인증 API 9개의 요청 필드가 서버 `/openapi.json` 스키마와 모두 일치합니다.

### 1.3 원인 추정

서버 코드는 교환 실패 사유를 로그에 남기지 않습니다(`auth/router.py`의 `except OAuthExchangeError` → 401만 반환). `auth/providers.py` 기준으로 아래 경우가 모두 같은 401로 나타납니다.

- `GOOGLE_CLIENT_ID` 또는 `GOOGLE_CLIENT_SECRET` 미설정 (`"Google OAuth is not configured"`)
- Google token endpoint 오류 (`invalid_client`, `invalid_grant` 등)
- Google 사용자 정보 조회 실패

새로 배포한 서버에서는 **secret 미설정·불일치(`invalid_client`)** 가 가장 흔한 원인입니다.

### 1.4 확인 요청

1. app 컨테이너 환경변수

| 변수 | 기대값 |
|---|---|
| `GOOGLE_CLIENT_ID` | `167649937413-os6uiqb9ojcv0ra82ulhf9m714iiqin8.apps.googleusercontent.com` (프론트와 같은 Web client) |
| `GOOGLE_CLIENT_SECRET` | 위 client의 secret (비어 있지 않음) |
| `KAKAO_CLIENT_ID` | `487b84e90ad6f91c8ddd01ea35276e21` (REST API 키) |
| `KAKAO_CLIENT_SECRET` | Kakao 콘솔에서 Client Secret을 "사용"으로 켠 경우에만 같은 값 |

2. 빠른 판별 — 컨테이너 안에서 서버의 ID·secret으로 Google token endpoint에 임의 code를 보내 응답을 확인합니다.

```bash
sudo docker compose -f docker-compose.prod.yml exec app python -c "
import os, httpx
r = httpx.post('https://oauth2.googleapis.com/token', data={
  'code': 'dummy', 'grant_type': 'authorization_code',
  'client_id': os.environ.get('GOOGLE_CLIENT_ID',''),
  'client_secret': os.environ.get('GOOGLE_CLIENT_SECRET',''),
  'redirect_uri': 'http://localhost:8081/oauth/google/callback'})
print(r.status_code, r.text)"
```

| 결과 | 의미 | 조치 |
|---|---|---|
| `401 invalid_client` | ID 또는 secret 불일치·누락 | `.env` 수정 후 재시작 |
| `400 invalid_grant` | ID·secret 정상 (임의 code라 나는 오류) | 다른 원인 — 프론트와 함께 재확인 |
| 연결 실패·시간 초과 | EC2에서 외부로 나가는 통신 차단 | 보안 그룹·네트워크 아웃바운드 확인 |

3. 환경변수 수정 후 재시작: `docker compose -f docker-compose.prod.yml up -d`
4. (제안) `OAuthExchangeError` 발생 시 provider가 돌려준 `error` 코드(예: `invalid_client`)만이라도 로그에 남겨 주세요. code·token·secret은 남기지 않습니다.

## 2. 보안 확인 — 중요

- 현재 서버가 `localhost:8081` redirect와 CORS를 허용합니다. 서버 코드상 이는 `APP_ENV=development`일 때 적용되는 기본값입니다.
- development 모드에서 `JWT_SECRET`을 지정하지 않으면 코드에 공개된 개발 기본값(`development-secret-change-me-32-bytes`)이 사용됩니다. 공개 IP로 열린 서버에서는 **누구나 access token을 위조할 수 있습니다.**

| 확인 항목 | 요청 |
|---|---|
| `APP_ENV` | 현재 값 확인 |
| `JWT_SECRET` | 32자 이상 무작위 값으로 별도 지정 여부 |
| Secret 관리 | `docker-compose.prod.yml`이 `.env` 파일을 읽는 구조 — 명세 권고(Secret Manager)대로 관리하는지, 저장소·이미지에 포함되지 않는지 |

## 3. 배포 상태 — 프론트 연동에 필요

| 항목 | 현재 서버 상태 | 요청 |
|---|---|---|
| 리뷰·향미·추천 API | `/openapi.json`에 없음 (인증·스캔 API만 존재) | 백엔드 `main` `72c1873`(PR #6~#10) 배포, DB migration `0004_review_analysis_queue`까지 적용 |
| 상품 DB | `/health`: `status=degraded`, `dataset_error=catalog_empty`, `dataset_size=0` | 상품 CSV 적재. 리뷰 API가 상품 ID(`whisky_1975` 등)를 사용하므로 필수 |
| CORS 허용 메서드 | `GET, POST`만 허용 | 리뷰 수정·삭제용 `PUT`, `DELETE` 추가 |
| 긴 리뷰 분석 작업자 | 확인 불가 | `python -m bottleuniverse.reviews.worker` 실행 방식, BizRouter 키 설정 |
| 이메일 인증 링크 | 확인 불가 | 웹 테스트용 `EMAIL_VERIFICATION_URL=http://localhost:8081/auth/verify-email`. `EMAIL_BACKEND=console`이면 테스트 시 로그의 링크 전달 필요 |

## 4. 프론트 진행 상황 (참고)

### 4.1 인증 — v0.2 반영 완료

- 오류 코드 19개 매핑, `error.code` 기준 분기, 서버 `message`는 화면에 노출하지 않음
- `validation_error`의 `error.fields`로 틀린 입력(이메일·비밀번호·닉네임 등) 안내
- 인증 링크 만료·사용됨(`invalid_or_expired_verification_token`) 시 재발송 안내
- `401 invalid_access_token`에서만 refresh 1회, `invalid_refresh_token`·`user_unavailable`은 토큰 삭제
- 자동 테스트 100개 통과 (가짜 백엔드 기준)

### 4.2 리뷰 — 화면 구현 완료, API 계약 정렬 예정

`72c1873` 계약에 맞춰 프론트에서 아래를 수정할 예정입니다. 계약상 이견이 있으면 알려 주세요.

| 항목 | 백엔드 계약 | 프론트 반영 예정 |
|---|---|---|
| 작성 / 수정 | `POST /v1/products/{id}/reviews` / `PUT .../reviews/me` | 작성·수정 분리 (`409 review_already_exists` 시 PUT) |
| 분석 상태 | `not_required` · `pending` · `processing` · `succeeded` · `no_flavor` · `failed` | 상태 값 반영 |
| 분석 재시도 | `POST .../reviews/me/analysis/retry` (202) | 경로 수정 |
| 긴 리뷰 길이 | 10~5,000자 | 제한 수정 |
| 404 구분 | `review_not_found` / `product_not_found` | 코드별 분기 |

## 5. 일정·확인 요청

| 항목 | 요청 |
|---|---|
| 도메인·HTTPS 개설 시점 | Android 소셜 로그인(App Link)과 운영 빌드는 https 도메인이 필요 |
| Kakao 콘솔 redirect URI | `http://localhost:8081/oauth/kakao/callback` 등록 여부 — Kakao는 로그인 후에야 검사해 외부에서 확인 불가 |
| 1번 조치 완료 알림 | 조치 후 알려 주시면 프론트에서 Google·Kakao 실제 로그인을 바로 재확인 |
