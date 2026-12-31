// db.ts — 계정·시음기록·도전과제 저장소 (storage 추상화 위에 구축).
// 계정 정보 + 시음 기록을 계정별 키로 분리 저장. 도전과제 진행은 시음 기록에서 파생(별도 저장 없음).
import { storage } from './storage';
import { LEGACY_IDS } from './legacyIds';
import type { TastedRecord } from './bottles';

// sub = 소셜 로그인 BU user UUID (문서 §6). provider = 로그인 수단.
export interface Profile {
  name: string;
  email?: string;
  joined: number;
  ghost?: boolean;
  sub?: string;
  provider?: 'google' | 'kakao' | 'apple';
}

const PROFILE_KEY = 'bu:profile';
// 로그아웃한 직후에는 'anon', 앱을 다시 켜면 'ghost' 로 불리지만 같은 게스트다. 기록과 좋아요, 고른 맛, 추천에서 뺀 술은 한 자리에 적어 이어지게 한다
const guest = (accountId: string) => (accountId === 'anon' ? 'ghost' : accountId);
const tastedKey = (accountId: string) => `bu:tasted:${guest(accountId)}`;
const LATE_GUEST = 'bu:tasted:anon'; // 1.1.0 까지는 로그아웃한 직후에 남긴 게스트 기록을 여기에 따로 적었다 — 함께 읽고, 다음에 고쳐 적을 때 한 자리로 모은다
const recoFbKey = (accountId: string) => `bu:recofb:${guest(accountId)}`;
const likesKey = (accountId: string) => `bu:likes:${guest(accountId)}`;
const localOnlyKey = (accountId: string) => `bu:tasted-localonly:${accountId}`;
const removedKey = (accountId: string) => `bu:tasted-removed:${accountId}`;
const tastesKey = (accountId: string) => `bu:tastes:${guest(accountId)}`;
const welcomeKey = (accountId: string) => `bu:welcome:${accountId}`;

// 끝내지 못한 온보딩의 장면 — 맛 고르기(sea), 골라 둔 바틀이 있다고 길잡이가 말을 거는 하늘(guide).
// 예전 앱이 적어 둔 'sky'(첫 별이 뜬 하늘)는 다 끝낸 것으로 본다
const WELCOMES = ['sea', 'guide'] as const;
export type WelcomeAt = (typeof WELCOMES)[number];

// 추천 카드 피드백 — 바틀 id → like | dislike. dislike 는 다음 추천부터 제외된다(data/bottleGuide.ts Known.hidden).
export type Like = 'like' | 'dislike';
export type RecoFeedback = Record<string, Like>;
// 마신 술 가운데 좋아요한 술의 id. 비슷한 술을 고를 때 쓴다(data/alike.ts)
export type Likes = Record<string, 'like'>;

// 계정 식별자 — 소셜 계정은 UUID(sub) 우선(이메일이 없거나 바뀌어도 기록이 안정적),
// 그다음 이메일, 이름, 고스트는 'ghost'.
export function accountId(p: Profile | null): string {
  if (!p) return 'anon';
  if (p.ghost) return 'ghost';
  if (p.sub && p.sub.trim()) return p.sub.trim();
  return (p.email && p.email.trim()) || p.name.trim() || 'anon';
}

// 시드 바틀 옛 id(mc12 등)로 저장된 기록을 서버 상품 id로 읽는다(legacyIds.ts). 다음 저장 때 새 id로 기록된다.
// 국가 코드도 3자리로 맞춘다(이전 시드의 '56'·'36' → '056'·'036' — 지구본·도감 키와 같게).
const padIso = (iso: string | null) => (iso && /^\d{1,2}$/.test(iso) ? iso.padStart(3, '0') : iso);
const migrate = (r: TastedRecord): TastedRecord => {
  const id = LEGACY_IDS[r.id] || r.id;
  const iso = padIso(r.iso);
  return id === r.id && iso === r.iso ? r : { ...r, id, iso };
};
const uniq = () => { const seen = new Set<string>(); return (r: TastedRecord) => !seen.has(r.id) && !!seen.add(r.id); };

// 계정별 id 집합(JSON 배열) 읽기·고치기
async function readIds(key: string): Promise<Set<string>> {
  try {
    const a = JSON.parse((await storage.getItem(key)) || '[]');
    return new Set(Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
}
async function editIds(key: string, add: string[], drop: string[]): Promise<void> {
  if (!add.length && !drop.length) return;
  await inTurn(async () => {
    const cur = await readIds(key);
    add.forEach((x) => cur.add(x));
    drop.forEach((x) => cur.delete(x));
    try { await storage.setItem(key, JSON.stringify([...cur])); } catch { /* noop */ }
  });
}

// 바틀마다의 답(바틀 id → like | dislike) 읽기
async function readMarks(key: string): Promise<Record<string, Like>> {
  try {
    const o = JSON.parse((await storage.getItem(key)) || '{}');
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    const out: Record<string, Like> = {};
    for (const [k, v] of Object.entries(o)) if (v === 'like' || v === 'dislike') out[LEGACY_IDS[k] || k] = v;
    return out;
  } catch { return {}; }
}

// 시음 기록과 좋아요, 삭제 대기 같은 목록은 읽어 고친 뒤 통째로 다시 쓴다. 겹치면 늦게 끝난 쪽이 먼저 한 변경(새 기록·바뀐 이름)을 되돌리므로 차례로 한다.
let tastedJob: Promise<unknown> = Promise.resolve();
function inTurn(job: () => Promise<void>): Promise<void> {
  const run = tastedJob.then(job);
  tastedJob = run.catch(() => {});
  return run;
}
async function readTasted(key: string): Promise<TastedRecord[]> {
  try {
    const raw = await storage.getItem(key);
    const a = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(a)) return [];
    // 구버전(문자열 id 배열) 방어적 파싱
    return a.map((x: unknown) => (typeof x === 'string'
      ? { id: x, iso: null, cat: 'whisky', cl: 'light', abv: null, n: x } as TastedRecord
      : (x as TastedRecord))).filter((r) => r && r.id).map(migrate);
  } catch { return []; }
}
async function writeTasted(id: string, recs: TastedRecord[]): Promise<void> {
  try {
    await storage.setItem(tastedKey(id), JSON.stringify(recs));
    if (guest(id) === 'ghost') await storage.removeItem(LATE_GUEST);
  } catch { /* noop */ }
}

export const db = {
  async getProfile(): Promise<Profile | null> {
    try { const raw = await storage.getItem(PROFILE_KEY); return raw ? (JSON.parse(raw) as Profile) : null; } catch { return null; }
  },
  async setProfile(p: Profile): Promise<void> {
    try { await storage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* noop */ }
  },
  async clearProfile(): Promise<void> {
    try { await storage.removeItem(PROFILE_KEY); } catch { /* noop */ }
  },
  // 회원 탈퇴 시 해당 계정의 로컬 시음 기록·동기화 큐·좋아요·추천 피드백·프로필을 모두 지운다.
  // 다른 계정으로 이미 전환된 경우 새 계정의 PROFILE_KEY 는 건드리지 않는다.
  // 저장소 삭제 실패를 삼키지 않고 전파해 미완료 탈퇴 정리가 다음 실행에서 재시도되게 한다.
  async clearAccountData(id: string): Promise<void> {
    const keys = [tastedKey(id), recoFbKey(id), likesKey(id), localOnlyKey(id), removedKey(id), tastesKey(id), welcomeKey(id)];
    const storedProfile = await this.getProfile();
    if (!storedProfile || accountId(storedProfile) === id) {
      keys.unshift(PROFILE_KEY);
    }
    const results = await Promise.allSettled(keys.map((k) => storage.removeItem(k)));
    const firstErr = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstErr) throw firstErr.reason instanceof Error ? firstErr.reason : new Error(String(firstErr.reason));
  },

  // 시음 기록 (계정별 레코드 목록) — 시드/데이터셋 바틀 공통
  async getTasted(id: string): Promise<TastedRecord[]> {
    const [recs, late] = await Promise.all([readTasted(tastedKey(id)), guest(id) === 'ghost' ? readTasted(LATE_GUEST) : []]);
    return [...recs, ...late].filter(uniq());
  },
  setTasted: (id: string, recs: TastedRecord[]) => inTurn(() => writeTasted(id, recs)),
  addTasted: (id: string, rec: TastedRecord) => inTurn(async () => {
    const cur = await db.getTasted(id);
    if (!cur.some((r) => r.id === rec.id)) cur.push(rec);
    await writeTasted(id, cur);
  }),

  // 시음 취소 — 로컬 기록에서 뺀다
  removeTasted: (id: string, productId: string) => inTurn(async () => {
    const cur = await db.getTasted(id);
    await writeTasted(id, cur.filter((r) => r.id !== productId));
  }),

  // 서버 보관함에 올릴 수 없는 바틀 id(404 product_not_found) — 다음 동기화부터 다시 보내지 않는다 (collection/api.ts)
  getLocalOnly: (id: string) => readIds(localOnlyKey(id)),
  addLocalOnly: (id: string, ids: string[]) => editIds(localOnlyKey(id), ids, []),

  // 이 기기에서 시음 취소했지만 서버 삭제(DELETE)가 아직 안 끝난 바틀 id — 동기화 때 서버에서 다시 받지 않고 삭제를 재시도
  getRemoved: (id: string) => readIds(removedKey(id)),
  addRemoved: (id: string, ids: string[]) => editIds(removedKey(id), ids, []),
  dropRemoved: (id: string, ids: string[]) => editIds(removedKey(id), [], ids),

  // 추천 피드백 (계정별, 기기에만 저장 — 서버 전송 없음)
  getRecoFeedback: (id: string): Promise<RecoFeedback> => readMarks(recoFbKey(id)),
  async setRecoFeedback(id: string, fb: RecoFeedback): Promise<void> {
    try { await storage.setItem(recoFbKey(id), JSON.stringify(fb)); } catch { /* noop */ }
  },
  // 그 술만 추천에서 빼거나 되돌린다 — 화면이 읽어 둔 목록을 통째로 다시 쓰면, 그새 계정이 바뀌었을 때 다른 계정의 답을 덮는다
  setHidden: (id: string, productIds: string[], on: boolean) => inTurn(async () => {
    const fb = await db.getRecoFeedback(id);
    for (const x of productIds) if (on) fb[x] = 'dislike'; else delete fb[x];
    await db.setRecoFeedback(id, fb);
  }),

  // 마신 술의 좋아요 (계정별, 기기에만 저장 — 서버에는 아직 담을 곳이 없다)
  getLikes: async (id: string): Promise<Likes> => Object.fromEntries(Object.entries(await readMarks(likesKey(id))).filter((x): x is [string, 'like'] => x[1] === 'like')),
  setLike: (id: string, productId: string, on: boolean) => inTurn(async () => {
    const { [productId]: _, ...rest } = await db.getLikes(id);
    try { await storage.setItem(likesKey(id), JSON.stringify(on ? { ...rest, [productId]: 'like' } : rest)); } catch { /* noop */ }
  }),

  // 좋아하는 맛(data/tastes.ts). 저장해 둔 글자 그대로 돌려주고, 읽기는 readTastes 가 맡는다
  async getTastes(id: string): Promise<string | null> {
    try { return await storage.getItem(tastesKey(id)); } catch { return null; }
  },
  async setTastes(id: string, tastes: readonly string[]): Promise<void> {
    try { await storage.setItem(tastesKey(id), JSON.stringify(tastes)); } catch { /* noop */ }
  },

  // 온보딩을 어디까지 했는지. 끝났거나 한 적이 없으면 null
  async getWelcome(id: string): Promise<WelcomeAt | null> {
    try { const at = await storage.getItem(welcomeKey(id)); return WELCOMES.find((w) => w === at) ?? null; } catch { return null; }
  },
  async setWelcome(id: string, at: WelcomeAt | null): Promise<void> {
    try { await (at ? storage.setItem(welcomeKey(id), at) : storage.removeItem(welcomeKey(id))); } catch { /* noop */ }
  },
};
