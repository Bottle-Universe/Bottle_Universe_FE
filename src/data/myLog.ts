// myLog.ts — 내 기록. 시음 기록을 이야기로 바꾼다: 숫자로 본 기록(오크통에서 보낸 시간·건너온 거리·오래된 빈티지·자주 만난 주종)과 달력은 기록 탭에, 나다운 술과 의외인 술은 프로필 탭에 놓인다.
// 기록에 적힌 이름·산지·날짜와 향미 점수만으로 계산하고, 알 수 없는 것은 짐작하지 않고 뺀다. 화면과 분리해 테스트한다.
import { BU } from './bottles';
import type { Cat, TastedRecord } from './bottles';
import { kindsOf } from './myTaste';
import type { MyTaste } from './myTaste';
import { displayName, listName } from './names';
import { toward } from './scores';
import { getLang, locale, tr } from '../i18n';
import { originOf } from '../three/places';

const names = (r: TastedRecord) => [r.n, r.ne, r.nk].filter((s): s is string => !!s);

// ── 숫자로 본 기록 ── 할 말이 있는 것만 카드가 된다. num 은 크게 적는 수(kinds 는 주종의 이름), part 는 달까지 온 몫, of 는 누르면 열리는 술, kinds 는 술병에 담을 것
export type Kinds = { cat: Cat; n: number }[];
export interface Story { key: 'oak' | 'far' | 'old' | 'kinds'; title: string; num: string; unit: string; note: string; part?: number; of?: TastedRecord; kinds?: Kinds }

// 자주 만난 주종 — 똑같이 만났으면 나란히 적고, 셋 이상이 같으면 골고루. 한 가지뿐이면 가장 자주라고 하지 않는다
function often(records: readonly TastedRecord[]): Story | null {
  const kinds = kindsOf(records), top = kinds.filter((k) => k.n === kinds[0].n).map((k) => BU.cats[k.cat].ko), n = kinds[0]?.n, all = top.join('·');
  const say = (title: string, num: string, note: string): Story => ({ key: 'kinds', title, num, unit: '', note, kinds }), each = tr(`${n} each`, `${n}개씩`);
  if (!n) return null;
  if (kinds.length === 1) return n === 1 ? say(tr('It began with', '시작은'), all, displayName(records[0])) : say(tr('All so far', '지금까지 모두'), all, tr(`${n} bottles`, `${n}개`));
  const title = tr('Met most often', '가장 자주 만난 술');
  if (top.length > 2) return say(title, tr('A mix', '골고루'), `${all} ${each}`);
  return say(title, all, top.length > 1 ? each : tr(`${n} of ${records.length}`, `${records.length}개 중 ${n}개`));
}
// 병에 담긴 술의 높이(모두 더하면 room) — 병 수에 비례한다. 한두 병뿐인 주종도 이름이 들어가게 적어도 least 만큼은 준다
export function pour(counts: readonly number[], room: number, least: number): number[] {
  const out = counts.map(() => least);
  let rest = counts.map((_, i) => i), left = room;
  for (;;) {
    const sum = rest.reduce((s, i) => s + counts[i], 0), thin = rest.filter((i) => (counts[i] * left) / sum < least);
    if (!thin.length) { rest.forEach((i) => { out[i] = (counts[i] * left) / sum; }); return out; }
    left -= least * thin.length;
    rest = rest.filter((i) => !thin.includes(i));
  }
}

// 위스키의 나이 — 이름에 연수가 적힌 것만. 숫자만 있으면(배치 번호, 캐스크 번호) 나이로 보지 않는다
const AGE = /(?<!\d)(\d{1,2})[ -]?(?:years?\b|yrs?\b|y\.?o\b|년|年)/i;
export const ageOf = (r: TastedRecord): number | null => (r.cat === 'whisky' && Number(names(r).map((s) => s.match(AGE)?.[1]).find(Boolean))) || null;
function oak(records: readonly TastedRecord[]): Story | null {
  const aged = records.flatMap((r) => { const age = ageOf(r); return age ? [{ r, age }] : []; }), sum = aged.reduce((s, x) => s + x.age, 0);
  if (!sum) return null;
  return { key: 'oak', title: tr('Time spent in oak', '오크통에서 보낸 시간'), num: sum.toLocaleString(locale()), unit: tr(' years', '년'),
    note: aged.length === 1 ? displayName(aged[0].r) : tr(`Ages of my ${aged.length} whiskies`, `내 위스키 ${aged.length}병의 나이를 더하면`) };
}

// 와인의 빈티지 — 이름에 적힌 해 가운데 가장 늦은 것. 양조장을 세운 해나 포도나무를 심은 해가 함께 적히기도 한다("Vignes de 1939"). NV 는 빈티지가 없는 와인
const YEAR = /(?<!\d)(?:19|20)\d\d(?!\d)/g;
export function vintageOf(r: TastedRecord): number | null {
  if (r.cat !== 'wine' || names(r).some((s) => /\bNV\b/.test(s))) return null;
  const now = new Date().getFullYear(), years = names(r).map((s) => (s.match(YEAR) ?? []).map(Number).filter((y) => y <= now)).find((l) => l.length);
  return years ? Math.max(...years) : null;
}
function old(records: readonly TastedRecord[]): Story | null {
  const wines = records.flatMap((r) => { const year = vintageOf(r); return year ? [{ r, year }] : []; });
  if (wines.length < 2) return null; // 견줄 것이 있어야 가장 오래됐다고 한다
  const { r, year } = wines.reduce((a, b) => (b.year < a.year ? b : a));
  return { key: 'old', title: tr('My oldest vintage', '가장 오래된 빈티지'), num: String(year), unit: tr('', '년'), note: listName(r, 'wine'), of: r };
}

// 산지에서 서울까지의 거리(km)를 모두 더한 것
const SEOUL = [37.5665, 126.978] as const, MOON = 384_400, EARTH = 6371, RAD = Math.PI / 180;
export function farOf(records: readonly TastedRecord[]): number {
  return records.reduce((sum, r) => {
    const from = originOf(r.iso, r.rg);
    if (!from) return sum;
    const [a, b] = [from, SEOUL].map(([lat]) => lat * RAD), up = Math.sin((b - a) / 2), side = Math.sin(((SEOUL[1] - from[1]) * RAD) / 2);
    return sum + 2 * EARTH * Math.asin(Math.sqrt(up * up + Math.cos(a) * Math.cos(b) * side * side));
  }, 0);
}
// 큰 거리는 만(영어는 K·M) 단위로 — [수, 단위]
export function kmOf(km: number): [num: string, unit: string] {
  const say = (n: number, digits = 0) => n.toLocaleString(locale(), { maximumFractionDigits: digits }), near = Math.round(km / 100) * 100;
  if (near < 10_000) return [say(near), ' km'];
  if (getLang() === 'ko') return [say(near / 10_000, near < 100_000 ? 1 : 0), '만 km'];
  return near < 999_500 ? [say(near / 1000), 'K km'] : [say(near / 1_000_000, 1), 'M km'];
}
function far(records: readonly TastedRecord[]): Story | null {
  const km = farOf(records), part = km / MOON, p = Math.floor(part * 100), [num, unit] = kmOf(km);
  if (p < 1) return null;
  return { key: 'far', title: tr('Traveled to reach Seoul', '서울까지 건너온 거리'), num, unit, part: Math.min(1, part),
    note: part < 1 ? tr(`${p}% of the way to the Moon`, `달까지 가는 길의 ${p}%`) : part < 2 ? tr('All the way to the Moon, and more', '달까지 가고도 남는 거리') : tr(`${Math.floor(part)} trips to the Moon`, `달까지 ${Math.floor(part)}번 갈 거리`) };
}
export const storiesOf = (records: readonly TastedRecord[]): Story[] => [oak(records), far(records), old(records), often(records)].filter((s): s is Story => !!s);

// ── 시음 달력 ── 달은 해마다 열두 달씩 이어서 센 번호로 다룬다 — 이웃한 달로 넘기고 견주기 쉽다
export const monthOf = (t: number): number => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); };
const dateIn = (m: number, day = 1) => new Date(Math.floor(m / 12), m % 12, day);
// "10월", 올해가 아니면 "2025년 10월"
export const monthName = (m: number): string => dateIn(m).toLocaleDateString(locale(), { month: 'long', ...(dateIn(m).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
export const dayName = (m: number, day: number): string => dateIn(m, day).toLocaleDateString(locale(), { month: 'long', day: 'numeric' });
// 상세와 우주의 별 카드에 적는 시음한 날 — "✦ 2026년 12월 13일 시음"
export function tastedDay(at: number): string {
  const day = new Date(at).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' });
  return tr(`✦ Tasted ${day}`, `✦ ${day} 시음`);
}
// 한 줄에 이레씩, 일요일부터. 그 달이 아닌 칸은 null
export function weeksOf(m: number): (number | null)[][] {
  const lead = dateIn(m).getDay(), days = dateIn(m + 1, 0).getDate();
  return Array.from({ length: Math.ceil((lead + days) / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => { const n = w * 7 + d - lead + 1; return n >= 1 && n <= days ? n : null; }));
}
// 넘겨 볼 수 있는 달 — 첫 기록부터 이번 달까지. last 는 마지막으로 기록한 달. 날짜가 적힌 기록이 없으면 null
export function spanOf(records: readonly TastedRecord[]): { from: number; till: number; last: number } | null {
  const all = records.flatMap((r) => (r.at ? monthOf(r.at) : [])), last = Math.max(...all);
  return all.length ? { from: Math.min(...all), till: Math.max(last, monthOf(Date.now())), last } : null;
}
// 그 달에 기록한 날마다 그날의 술 — 먼저 기록한 것부터
export function daysOf<R extends TastedRecord>(records: readonly R[], m: number): Map<number, R[]> {
  const days = new Map<number, R[]>();
  records.filter((r) => r.at && monthOf(r.at) === m).sort((a, b) => a.at! - b.at!).forEach((r) => { const d = new Date(r.at!).getDate(); days.set(d, [...(days.get(d) ?? []), r]); });
  return days;
}

// ── 나다운 술, 의외인 술 ── 좋아요한 술이 셋은 되어 그 술들로 취향을 볼 때만. 내 취향과 가장 닮은 술과, 좋아하는데도 가장 다른 술
const AKIN = 0.4; // 이보다 닮아야 나답다고 하고, 이만큼도 닮지 않아야 의외라고 한다
export function pairOf(taste: MyTaste | null): { like: TastedRecord; odd: TastedRecord | null } | null {
  if (!taste?.loved) return null;
  const near = toward(taste.dev), all = taste.base.map(({ r, f }) => ({ r, k: near(f), size: f.size[0] })).sort((a, b) => b.k - a.k);
  if (all[0].k < AKIN) return null;
  const odd = all.filter((x) => x.k < AKIN).sort((a, b) => (1 - b.k) * b.size - (1 - a.k) * a.size)[0]; // 두드러지는 맛이 없는 술은 다르다기보다 밋밋한 것이라, 뚜렷한 만큼 무게를 준다
  return { like: all[0].r, odd: odd?.r ?? null };
}
