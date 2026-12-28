// recognizer.ts — 인식 파이프라인의 심장. 인식은 백엔드(Python FastAPI)가 수행하고,
// 여기서는 백엔드 응답을 프론트 계약(RecognitionResult/Candidate)으로 매핑만 한다.
// 촬영(스캐너)·후보 확인 UI는 이 결과 타입에만 의존하므로 백엔드 교체 시 UI 불변.
//
// 백엔드 계약:
//   POST {API_BASE}/scan_base64  { image_base64 } → { extraction, result, web_searches_left }
//     비회원을 받지 않으면 401 missing_access_token, 오늘 쓸 수 있는 횟수를 넘으면 429 rate_limit_exceeded
//   POST {API_BASE}/lookup       { producer,expression,…, web_search } → { ...result, web_searches_left }
//     web_search 가 false 면 도감에서만, true 면 웹에서만 찾는다. 웹 검색은 비용이 커서 한 사람이 한 달에 쓸 수 있는 횟수가 있다
//   result.status ∈ HIT | AMBIGUOUS | LOW_CONFIDENCE | ENRICHED | MISS
//   result.web_skipped ∈ monthly_limit | login_required | unavailable — 웹에서 찾아보지 못했을 때만 온다
//   result.product / result.candidates[].product = {id,name,name_ko,name_en,category(한글),variety,country,region,abv,attributes,description}
import { countryToIso } from './match';
import type { Candidate } from './match';
import { catKey, cleanField } from './label';
import { clusterFor } from '../data/adapter';
import { BU } from '../data/bottles';
import { styleCluster } from '../data/similar';
import { wineFamily } from '../data/wineFamily';
import { starterOf } from '../data/starter';
import { toNames } from '../data/names';
import { AuthError, authorizedFetch, getSession, getSessionEpoch } from '../auth';
import { getAiConsentScope, hasAiConsent, hasAiConsentForSession } from '../legal/aiConsent';

class AiConsentRequiredError extends Error {}
class ScanSessionChangedError extends Error {
  constructor() {
    super('SESSION_CHANGED');
    this.name = 'ScanSessionChangedError';
  }
}
class ScanTimeoutError extends Error {
  constructor() {
    super('TIMEOUT');
    this.name = 'ScanTimeoutError';
  }
}

// 스캔(/scan_base64)과 검색(/lookup, 웹 보완 조회 포함)은 서버 대기 한도가 다르므로 별도 상수로 관리한다.
// 각 경로의 서버 처리 대기보다 여유 있게 두어 정상 응답은 기다리고, 네트워크 정체 시 무한 로딩이 되지 않게 막는다.
export const DEFAULT_SCAN_TIMEOUT_MS = 30_000;
export const DEFAULT_LOOKUP_TIMEOUT_MS = 55_000;
let scanTimeoutMs = DEFAULT_SCAN_TIMEOUT_MS;
let lookupTimeoutMs = DEFAULT_LOOKUP_TIMEOUT_MS;

export function setScanHttpTimeoutForTest(ms: number): void {
  scanTimeoutMs = ms;
}

export function setLookupHttpTimeoutForTest(ms: number): void {
  lookupTimeoutMs = ms;
}

export function resetScanHttpTimeoutForTest(): void {
  scanTimeoutMs = DEFAULT_SCAN_TIMEOUT_MS;
  lookupTimeoutMs = DEFAULT_LOOKUP_TIMEOUT_MS;
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new ScanTimeoutError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new ScanTimeoutError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

// 헤더 수신 뒤 응답 본문이 멈추더라도 동일 AbortController 타이머가 종료시킨다.
async function readJsonWithAbort<T>(res: Response, signal: AbortSignal): Promise<T> {
  const txt = await raceWithAbort(res.text(), signal);
  return (txt ? JSON.parse(txt) : {}) as T;
}

function assertAiConsent(expectedScope: string): void {
  const activeUid = getSession()?.user.id ?? null;
  if (!hasAiConsent(expectedScope) || !hasAiConsentForSession(activeUid)) {
    throw new AiConsentRequiredError('AI_CONSENT_REQUIRED');
  }
}

export type { Candidate } from './match';
export { categoryLabel, cleanField } from './label';

// VLM(백엔드 비전)이 라벨에서 읽은 구조화 정보 — 후보 확인 UI 표시·디버그용.
export interface VlmExtract {
  brand: string | null; // 증류소/양조장/브랜드
  name: string | null; // 제품명(라인업 포함)
  category: string | null; // 위스키 | 와인 | 맥주 | 사케 | 기타
  country: string | null; // 원산지 국가명
  abv: number | null;
  confidence: number; // 0~1
  box: [number, number, number, number] | null; // 병 영역(있으면). 백엔드는 미제공 → null
}

export interface RecognitionResult {
  candidates: Candidate[]; // 매칭된 후보 (상위 몇 개)
  extract?: VlmExtract; // 백엔드가 읽은 라벨 원문 (표시·디버그용)
  iso?: string | null; // 추정 원산지 (도감 폴백·수동검색 국가 표시)
  source: 'vlm' | 'manual';
  error?: string; // NO_KEY | LOGIN_REQUIRED | DAILY_LIMIT | MONTHLY_LIMIT | WEB_UNAVAILABLE | HTTP_xxx | NO_IMAGE | NET_FAIL | ...
  webLeft?: number; // 이번 달에 남은 웹 검색 횟수
  asked?: string; // 후보가 사용자가 적은 이름으로 찾은 것이면 그 이름
}

// ── 백엔드 접속 설정 ────────────────────────────────────────────────────
// EXPO_PUBLIC_* 는 클라이언트 번들에 인라인됨. 실기기(Expo Go)는 localhost로
// 개발 PC에 못 닿으니 LAN IP나 배포 URL을 넣는다. 예: http://192.168.0.10:8000
const API_BASE = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');
export const hasApiBase = (): boolean => API_BASE.length > 0;
// 백엔드가 인식을 수행하므로 "자동 인식 가능" = API 주소가 설정됨.
export const canAutoRecognize = hasApiBase;

// ── 백엔드 응답 타입(부분) ─────────────────────────────────────────────
export interface BackProduct {
  id: string | number; name: string; name_ko?: string | null; name_en?: string | null; category: string | null; variety?: string | null;
  country?: string | null; region?: string | null; abv?: number | null;
  attributes?: Record<string, unknown> | null; description?: string | null; source?: string | null;
  coordinates?: { x: number; y: number; z: number } | null; // 백엔드 향미 우주 좌표(좌표계 fit시)
  flavor?: { scores: Record<string, number | null>; labels?: Record<string, string>; coverage?: number } | null;
}
interface BackExtraction {
  producer?: string | null; brand?: string | null; expression?: string | null;
  abv?: number | null; category?: string | null; country?: string | null; confidence?: number | null;
}
interface BackResult {
  status?: string; score?: number; product?: BackProduct;
  candidates?: { score: number; product: BackProduct }[];
  web_skipped?: string;
  web_searches_left?: number;
}

// clusterFor 의 계열은 소개 글의 낱말로 짐작한 값이라 어긋날 때가 있다 — 이름표도 틀리고 별도 엉뚱한 자리에 뜬다. 분명한 것으로 바로잡는다.
//   ① 앱이 아는 술은 적어 둔 계열  ② 맥주는 서버의 스타일 이름("hop"이 나온다고 라거가 호피가 되지 않게)  ③ 와인은 품종과 이름
//   ④ 서버가 '위스키'라고 하면 위스키 계열로만("Original" 속 gin, creamy·tropical 에 끌려 진·리큐르·럼이 되지 않게)
const SPIRITS = new Set(['rum', 'gin', 'agave', 'vodka', 'liqueur', 'brandy']);
function familyOf(p: BackProduct, cl: string): string {
  const known = starterOf(String(p.id)) ?? BU.get(String(p.id));
  if (known) return known.cl;
  if (catKey(p.category) === 'beer') return styleCluster('beer', cl, p.variety ?? '');
  if (catKey(p.category) === 'wine') return wineFamily({ id: String(p.id), n: p.name, sub: p.variety, rg: p.region }) ?? cl;
  if (p.category !== '위스키' || !SPIRITS.has(cl)) return cl;
  return /버번|라이|테네시|아메리칸|bourbon|\brye\b|american/i.test(p.variety ?? '') ? 'bourbon' : 'light';
}

// 백엔드 product → 프론트 Candidate. 백엔드엔 향미 클러스터(cl)가 없으므로
// category + variety/description/속성으로 프론트와 동일한 clusterFor로 파생한다.
export function productToCandidate(p: BackProduct, score: number, isoHint: string): Candidate {
  const cat = catKey(p.category) ?? 'whisky';
  const attrText = p.attributes ? Object.values(p.attributes).map((v) => String(v ?? '')).join(' ') : '';
  const desc = [p.variety, p.description, p.name, attrText].filter(Boolean).join(' ');
  const cl = familyOf(p, clusterFor(cat, desc));
  const iso = countryToIso(p.country) ?? isoHint ?? '';
  const c = p.coordinates;
  const fpos = c && [c.x, c.y, c.z].every((n) => typeof n === 'number' && isFinite(n))
    ? [c.x, c.y, c.z] : null; // 백엔드 향미 좌표 → 별자리 배치용
  return {
    id: String(p.id),
    ...toNames(p),
    cat,
    cl,
    fpos,
    abv: typeof p.abv === 'number' ? p.abv : null,
    rg: (p.region || '').trim() || null,
    // CSV 실데이터 소개 필드 — 백엔드 record()가 함께 주므로 실어서 상세(소개/출처)가 뜨도록
    sub: (p.variety || '').trim() || null, // 주종_원문/품종
    desc: (p.description || '').trim() || null, // 설명(소개)
    src: (p.source || '').trim() || null, // 출처
    flavor: p.flavor ?? null, // 15축 향미(등록 전 미리보기)
    iso,
    score: typeof score === 'number' ? Number(score.toFixed(3)) : 0,
  };
}

// 백엔드 extraction → 프론트 VlmExtract(표시용). box는 백엔드가 안 주므로 null.
// category 는 서버 값(한글) 그대로 둔다 — "웹에서 찾기"가 /lookup 에 다시 보낸다. 화면에는 categoryLabel 로.
function extractionToVlm(e: BackExtraction): VlmExtract {
  return {
    brand: cleanField(e.producer) ?? cleanField(e.brand),
    name: cleanField(e.expression),
    category: cleanField(e.category),
    country: cleanField(e.country),
    abv: typeof e.abv === 'number' ? e.abv : null,
    confidence: typeof e.confidence === 'number' ? e.confidence : 0,
    box: null,
  };
}

// {extraction, result} → RecognitionResult. status별로 후보/iso를 구성한다.
function toRecognition(extraction: BackExtraction, result: BackResult, source: 'vlm' | 'manual'): RecognitionResult {
  const extract = extractionToVlm(extraction);
  let iso = countryToIso(extract.country); // 추출 국가 우선(미스여도 수동검색·표시 가능)
  const status = result.status;
  let candidates: Candidate[] = [];

  if ((status === 'HIT' || status === 'ENRICHED') && result.product) {
    iso = countryToIso(result.product.country) ?? iso;
    candidates = [productToCandidate(result.product, result.score ?? 1, iso ?? '')];
  } else if ((status === 'AMBIGUOUS' || status === 'LOW_CONFIDENCE') && result.candidates?.length) {
    iso = countryToIso(result.candidates[0].product.country) ?? iso;
    candidates = result.candidates.map((c) => productToCandidate(c.product, c.score, countryToIso(c.product.country) ?? iso ?? ''));
  }
  // MISS → 후보 없음. iso는 추출 국가가 있으면 유지되어 수동검색이 열린다.

  return { candidates, extract, iso: iso ?? null, source, webLeft: result.web_searches_left };
}

// 서버가 스캔을 거절한 이유. 로그인했는데 401 이면 토큰을 갱신하지 못해 비로그인으로 보낸 것이다 — 로그인하라고 하지 않고 서버 문제로 알린다.
function scanRefusal(status: number): string {
  if (status === 429) return 'DAILY_LIMIT';
  return status === 401 && !getSession() ? 'LOGIN_REQUIRED' : 'HTTP_' + status;
}

// 로그인 상태면 토큰을 붙여 보낸다 — 스캔이 계정의 기록(GET /v1/users/me/scans)에 남고, 스캔과 웹 검색의 횟수도 계정으로 센다.
// 토큰 문제로 실패하면 비로그인으로 다시 보낸다. guard 는 다시 보낼 때를 포함해 보내기 직전마다 부르고, 던지면 보내지 않는다.
async function postJson(path: string, body: unknown, signal: AbortSignal, guard: () => void): Promise<Response> {
  const url = API_BASE + path;
  const init: RequestInit = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal };
  if (getSession()) {
    try {
      return await raceWithAbort(authorizedFetch(url, init, { beforeSend: guard }), signal);
    } catch (e) {
      if (signal.aborted || !(e instanceof AuthError) || e.code === 'network_error' || e.code === 'session_changed') throw e;
    }
  }
  guard();
  return raceWithAbort(fetch(url, init), signal);
}

// 지금 세션을 기억해 두고, 부를 때마다 그대로인지 확인하는 함수를 돌려준다. epoch 는 로그아웃·재로그인 때 바뀌고 토큰 갱신에는 그대로다.
function sameSession(): () => void {
  const start = getSessionEpoch();
  return () => { if (getSessionEpoch() !== start) throw new ScanSessionChangedError(); };
}
const isSessionChange = (e: unknown): boolean => e instanceof ScanSessionChangedError || (e instanceof AuthError && e.code === 'session_changed');

// 이미지(base64) → 인식 결과. 실패해도 throw 하지 않고 error 필드로 반환.
// 초기 전송 전, 토큰 갱신 후 재전송 전, 익명 폴백 직전마다 현재 사용자 스코프의 AI 동의와
// 최초 세션 epoch 를 다시 확인한다(정상 토큰 갱신은 epoch 를 유지하고, 로그아웃·재로그인은 epoch 가 바뀐다).
// cancel 이 중단되면(사용자가 스캔 취소) 요청을 끊고, 토큰 갱신 뒤 재전송도 하지 않는다.
export async function recognizeImage(imageBase64: string | null, cancel?: AbortSignal): Promise<RecognitionResult> {
  const scope = getAiConsentScope();
  const checkSession = sameSession();
  const initialUid = getSession()?.user.id ?? null;
  if (!hasAiConsent(scope) || !hasAiConsentForSession(initialUid)) {
    return { candidates: [], source: 'vlm', error: 'AI_CONSENT_REQUIRED' };
  }
  if (!imageBase64) return { candidates: [], source: 'vlm', error: 'NO_IMAGE' };
  if (!hasApiBase()) return { candidates: [], source: 'vlm', error: 'NO_KEY' };
  const guard = () => {
    if (cancel?.aborted) throw new ScanTimeoutError();
    assertAiConsent(scope);
    checkSession();
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), scanTimeoutMs);
  const onCancel = () => ctrl.abort();
  if (cancel?.aborted) ctrl.abort();
  else cancel?.addEventListener('abort', onCancel, { once: true });
  try {
    const res = await postJson('/scan_base64', { image_base64: imageBase64 }, ctrl.signal, guard);
    if (!res.ok) return { candidates: [], source: 'vlm', error: scanRefusal(res.status) };
    const payload = await readJsonWithAbort<{ extraction?: BackExtraction; result?: BackResult; web_searches_left?: number }>(res, ctrl.signal);
    return { ...toRecognition(payload.extraction ?? {}, payload.result ?? {}, 'vlm'), webLeft: payload.web_searches_left };
  } catch (e) {
    if (e instanceof AiConsentRequiredError) return { candidates: [], source: 'vlm', error: 'AI_CONSENT_REQUIRED' };
    if (e instanceof ScanTimeoutError || ctrl.signal.aborted) return { candidates: [], source: 'vlm', error: cancel?.aborted ? 'CANCELLED' : 'TIMEOUT' };
    if (isSessionChange(e)) return { candidates: [], source: 'vlm', error: 'SESSION_CHANGED' };
    return { candidates: [], source: 'vlm', error: (e as Error).message || 'NET_FAIL' };
  } finally {
    clearTimeout(timer);
    cancel?.removeEventListener('abort', onCancel);
  }
}

// 수동 검색 — 사용자가 이름을 입력. 백엔드 /lookup으로 도감에서만 조회(국가 무관, 전역 매칭).
export async function recognizeText(text: string, iso: string | null): Promise<RecognitionResult> {
  if (!text.trim()) return { candidates: [], iso, source: 'manual' };
  if (!hasApiBase()) return { candidates: [], iso, source: 'manual', error: 'NO_KEY' };
  const checkSession = sameSession();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), lookupTimeoutMs);
  try {
    const res = await postJson('/lookup', { producer: text.trim(), web_search: false }, ctrl.signal, checkSession);
    if (!res.ok) return { candidates: [], iso, source: 'manual', error: 'HTTP_' + res.status };
    const result = await readJsonWithAbort<BackResult>(res, ctrl.signal);
    const mapped = toRecognition({}, result, 'manual');
    return { ...mapped, iso: mapped.iso ?? iso }; // 백엔드가 국가를 못 주면 기존 iso 유지
  } catch (e) {
    if (e instanceof ScanTimeoutError || ctrl.signal.aborted) return { candidates: [], iso, source: 'manual', error: 'LOOKUP_TIMEOUT' };
    if (isSessionChange(e)) return { candidates: [], iso, source: 'manual', error: 'SESSION_CHANGED' };
    return { candidates: [], iso, source: 'manual', error: (e as Error).message || 'NET_FAIL' };
  } finally {
    clearTimeout(timer);
  }
}

// "웹에서 찾기" — 적은 이름이 있으면 그 이름으로, 없으면 읽은 라벨로 웹에서 찾는다. 이 함수를 부를 때만 웹 검색이 나간다.
// 후보도 error 도 없으면 찾아봤지만 웹에도 없는 술이다.
export async function searchWeb(name: string, label: VlmExtract | undefined | null): Promise<RecognitionResult> {
  const scope = getAiConsentScope();
  const checkSession = sameSession();
  const initialUid = getSession()?.user.id ?? null;
  if (!hasAiConsent(scope) || !hasAiConsentForSession(initialUid)) {
    return { candidates: [], source: 'manual', error: 'AI_CONSENT_REQUIRED' };
  }
  if (!hasApiBase()) return { candidates: [], source: 'manual', error: 'NO_KEY' };
  const query = name.trim() ? { producer: name.trim() } : {
    producer: label?.brand ?? undefined,
    expression: label?.name ?? undefined,
    category: label?.category ?? undefined,
    country: label?.country ?? undefined,
    abv: label?.abv ?? undefined,
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), lookupTimeoutMs);
  try {
    const res = await postJson('/lookup', { ...query, web_search: true }, ctrl.signal, () => { assertAiConsent(scope); checkSession(); });
    if (!res.ok) return { candidates: [], source: 'manual', error: 'HTTP_' + res.status };
    const result = await readJsonWithAbort<BackResult>(res, ctrl.signal);
    const found = toRecognition({}, result, 'manual');
    // login_required 도 잠시 안 되는 것으로 본다 — 버튼은 로그인한 사람에게만 보이므로, 토큰을 갱신하지 못해 비로그인으로 보낸 경우다
    return result.web_skipped ? { ...found, error: result.web_skipped === 'monthly_limit' ? 'MONTHLY_LIMIT' : 'WEB_UNAVAILABLE' } : found;
  } catch (err) {
    if (err instanceof AiConsentRequiredError) return { candidates: [], source: 'manual', error: 'AI_CONSENT_REQUIRED' };
    if (err instanceof ScanTimeoutError || ctrl.signal.aborted) return { candidates: [], source: 'manual', error: 'LOOKUP_TIMEOUT' };
    if (isSessionChange(err)) return { candidates: [], source: 'manual', error: 'SESSION_CHANGED' };
    return { candidates: [], source: 'manual', error: (err as Error).message || 'NET_FAIL' };
  } finally {
    clearTimeout(timer);
  }
}
