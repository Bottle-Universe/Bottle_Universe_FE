// build-scores.js — 추천에 쓰는 향미 점수표(assets/dogam/scores.json)를 만든다. 앱은 이 표로 닮은 술을 찾는다(src/data/scores.ts).
// 서버는 점수를 한 병씩만 돌려주어 앱이 수천 병을 견줄 수 없다. 그래서 표를 앱에 담고, 점수가 쌓이면 이 스크립트를 다시 돌려 앱과 함께 내보낸다.
// 실행:  node scripts/build-scores.js <서버 데이터 CSV 폴더>
//   product_flavor.csv   서버가 리뷰에서 뽑은 점수 — product_id, n_reviews, 항목 열다섯 칸(느낀 사람이 없으면 빈칸)
//   products.csv         사진이 있는지, 빈티지, 스타일, 그리고 도감에 없는 와인의 이름
//   scripts/scores-by-hand.csv   직접 매긴 점수. 서버에 아직 점수가 없는 맥주·사케와 널리 마시는 술이다. 점수가 빈 줄은 지금 구하기 쉬운지만 확인한 술
const fs = require('fs');
const path = require('path');
const { rows } = require('./csv-rows');
const { boldOf, styleOf } = require('../src/data/drinkStyle.ts');
const { wineCluster } = require('../src/data/wine.ts');

const AXES = ['sweet', 'acidity', 'umami', 'tannin', 'body', 'carbonation', 'alcohol', 'finish', 'fruity', 'floral_herbal', 'nutty_roasted', 'oak_vanilla', 'spicy', 'yeast_earthy', 'peat_smoky']; // src/reviews/axes.ts 와 같은 순서
const CAT = { 와인: 'wine', 맥주: 'beer', 위스키: 'whisky', 사케: 'sake', 증류주: 'whisky' };
const DOGAM = path.resolve(__dirname, '..', 'assets', 'dogam');
// 리뷰 점수를 읽는 법. 직접 매긴 점수와 서버 점수가 함께 있는 위스키 51병(리뷰 222개)으로 재서 정했다
const FEW = 2; // 리뷰가 적을수록 이만큼의 리뷰가 더 있는 셈 치고 보통 점수(직접 매긴 점수나 같은 스타일의 평균) 쪽으로 당긴다. 리뷰 하나의 오차가 1.7점에서 1.3점으로 준다
const QUIET = 0.7; // 빈칸은 리뷰에 그 맛 이야기가 없었다는 뜻이다 — 적혀 있는 술들의 평균보다 이만큼 약하다
const KIN = 5, STYLE = 3; // 같은 스타일의 평균을 믿을 수 있는 병 수 — 빈칸을 채울 때, 점수가 없는 술을 그 스타일로 볼 때
// 이름에 연도나 배치가 적힌 위스키는 대개 한 번 나오고 만 술이다
const ONCE = /\b(19|20)\d\d\b|배치|batch|커미티|committee|릴리즈|release|한정|limited|디스틸러스 에디션|툰 \d+/i;

const dir = process.argv[2];
if (!dir) { console.error('사용법: node scripts/build-scores.js <서버 데이터 CSV 폴더>'); process.exit(1); }
function* read(file) {
  let head = null;
  for (const r of rows(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))) { if (!head) head = r; else if (r.length === head.length) yield Object.fromEntries(head.map((k, i) => [k, r[i]])); }
}
const num = (s) => (s === '' || s === undefined ? null : Number(s));
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const style = (x) => styleOf({ cat: x.cat, n: x.b.n, ne: x.b.ne, sub: x.b.sub });

// ── 읽기 ──
const hand = new Map([...read(path.join(__dirname, 'scores-by-hand.csv'))].map((r) => [r.product_id, { name: r.name, s: r.sweet === '' ? null : AXES.map((a) => Number(r[a])) }]));
const server = new Map([...read(path.join(dir, 'product_flavor.csv'))].map((r) => [r.product_id, { n: Number(r.n_reviews), s: AXES.map((a) => num(r[a])) }]));
const known = new Map(), names = JSON.parse(fs.readFileSync(path.join(DOGAM, 'index.json'), 'utf8')).countries;
for (const iso of Object.keys(names)) for (const b of JSON.parse(fs.readFileSync(path.join(DOGAM, 'shards', iso + '.dogam'), 'utf8'))) if (hand.has(b.id) || server.has(b.id)) known.set(b.id, { ...b, iso });
const isoOf = new Map(Object.entries(names).map(([iso, c]) => [c.ko, iso]));

const all = [];
for (const p of read(path.join(dir, 'products.csv'))) {
  const id = p.product_id, h = hand.get(id), f = server.get(id);
  if (!h && !f) continue;
  const cat = CAT[p.category], b = known.get(id) ?? { n: p.name, nk: null, ne: null, cl: wineCluster(p.style, p.name, p.region) ?? 'red', abv: p.abv_estimated === 'true' ? null : num(p.abv), iso: isoOf.get(p.country) ?? null, sub: p.style };
  all.push({ id, cat, b, h, f, kin: `${cat}|${p.style}`, photo: /^https?:/.test(p.image_url), vintage: !!p.vintage || /\b(19|20)\d\d\b/.test(`${b.n} ${b.nk ?? ''}`) });
}
const lost = [...hand.keys()].filter((id) => !all.some((x) => x.id === id));
if (lost.length) throw new Error(`서버 상품에 없는 id 가 scores-by-hand.csv 에 있습니다: ${lost.join(', ')}`);
const bare = all.filter((x) => !x.h?.s && !x.f).map((x) => x.id);
if (bare.length) throw new Error(`scores-by-hand.csv 에 점수가 비어 있는데 서버에도 점수가 없는 id 가 있습니다: ${bare.join(', ')}`);

// ── 점수 ──
const pull = (v, n, to) => (v * n + to * FEW) / (n + FEW);
for (const x of all) x.v = x.h?.s ? (x.f ? x.f.s.map((v, i) => (v === null ? x.h.s[i] : pull(v, x.f.n, x.h.s[i]))) : x.h.s) : null;
const got = new Map(); // 주종과 스타일마다, 항목별로 적혀 있는 점수
for (const x of all) for (const key of [x.cat, x.kin]) { const o = got.get(key) ?? got.set(key, AXES.map(() => [])).get(key); (x.v ?? x.f.s).forEach((v, i) => { if (v !== null) o[i].push(v); }); }
for (const x of all) x.v ??= x.f.s.map((v, i) => {
  const kin = got.get(x.kin)[i], usual = mean(kin.length >= KIN ? kin : got.get(x.cat)[i]);
  // 연기 향과 탄산은 있거나 없거나다. 이야기가 없으면 없는 것이고, 위스키는 적힌 그대로 믿는 편이 맞다. 와인의 "스모키"는 오크통에서 온 희미한 향이라 약한 쪽으로 당긴다
  if (AXES[i] === 'peat_smoky') return v === null ? QUIET : x.cat === 'whisky' ? v : pull(v, x.f.n, QUIET);
  if (AXES[i] === 'carbonation') return v ?? (['spark', 'sweet'].includes(style(x)) ? usual : 0);
  return v === null ? Math.max(0, usual - QUIET) : pull(v, x.f.n, usual);
});

// 주종마다의 보통 점수. 점수가 잘 채워진 술(직접 확인한 술)로만 잰다 — 리뷰 하나뿐인 술 수천 병을 섞으면 기준이 흐려져 추천이 나빠진다
const base = all.filter((x) => x.h), cats = ['whisky', 'wine', 'beer', 'sake'], two = (v) => Math.round(v * 100) / 100;
const mid = Object.fromEntries(cats.map((c) => [c, AXES.map((_, i) => two(mean(base.filter((x) => x.cat === c).map((x) => x.v[i]))))]));
const spread = AXES.map((_, i) => { const v = base.map((x) => x.v[i]), m = mean(v); return [two(m), two(Math.sqrt(mean(v.map((y) => (y - m) ** 2))))]; });

// ── 순서 ── 비슷하면 사진이 있고 구하기 쉬운 술을 조금 앞에. 단위는 닮은 정도(0~1)의 100분의 1
const easy = (x) => x.h && !(x.cat === 'wine' && /\b(19|20)\d\d\b/.test(x.h.name));
const rare = (x) => !easy(x) && (x.cat === 'wine' ? x.vintage : x.cat === 'whisky' && (x.photo || ONCE.test(`${x.b.n} ${x.b.nk ?? ''}`))); // 사진이 있는 위스키는 모두 확인했다 — 빠진 것은 단종됐거나 한정판
const lead = (x) => (x.photo ? 8 : 0) + (easy(x) ? 3 : 0) - (rare(x) ? 10 : 0) - (/[가-힣]/.test(x.h?.name ?? x.b.nk ?? '') ? 0 : 8) - (!x.h?.s && x.f.n === 1 ? 8 : 0);

// ── 쓰기 ── 점수는 0.2점 단위를 글자 하나로 적는다(1점 단위로 줄이면 추천 순서가 흔들린다). 읽는 법은 src/data/scores.ts
const DIGIT = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const code = (v) => {
  if (v.length !== AXES.length || !v.every((x) => x >= 0 && x <= 10)) throw new Error(`점수는 항목마다 0~10 이어야 합니다: ${v.join(', ')}`); // 빈칸이나 글자가 섞이면 줄이 짧아져 앱이 다른 맛의 점수로 읽는다
  return v.map((x) => DIGIT[Math.round(x * 5)]).join('');
};
const line = (x) => {
  const r = [x.id, code(x.v), lead(x), boldOf(style(x)) ?? '', x.b.cl, x.b.abv ?? '', x.b.iso ?? '', x.b.n, x.b.nk ?? '', x.b.ne === x.b.n ? '' : x.b.ne ?? ''];
  if (r.some((v) => String(v).includes('|'))) throw new Error(`칸을 나누는 | 가 값에 들어 있습니다: ${r}`);
  return r.join('|');
};
const styles = Object.fromEntries(cats.map((c) => {
  const by = Map.groupBy(all.filter((x) => x.cat === c && style(x)), style);
  return [c, Object.fromEntries([...by].filter(([, l]) => l.length >= STYLE).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, l]) => [k, code(AXES.map((_, i) => mean(l.map((x) => x.v[i]))))]))];
}));
const list = (v) => `[\n${v.map((x) => JSON.stringify(x)).join(',\n')}\n]`; // 한 병에 한 줄 — 점수가 바뀐 술이 diff 에 보이게
const byId = (c) => all.filter((x) => x.cat === c).sort((a, b) => (a.id < b.id ? -1 : 1)).map(line);
const text = `{"mid":${JSON.stringify(mid)},\n"spread":${JSON.stringify(spread)},\n"styles":${JSON.stringify(styles)},\n"rows":{${cats.map((c) => `"${c}":${list(byId(c))}`).join(',\n')}}}\n`;
JSON.parse(text);
fs.writeFileSync(path.join(DOGAM, 'scores.json'), text);

const count = (f) => cats.map((c) => `${c} ${all.filter((x) => x.cat === c && f(x)).length}`).join(', ');
console.log(`점수표 ${all.length}병 (${count(() => true)}), ${(Buffer.byteLength(text) / 1024).toFixed(0)}KB`);
console.log(`  서버 점수 ${all.filter((x) => x.f).length}병, 직접 매긴 점수만 ${all.filter((x) => !x.f).length}병 (${count((x) => !x.f)})`);
console.log(`  구하기 쉬운 술 ${all.filter(easy).length}병, 사진 ${all.filter((x) => x.photo).length}병, 도감에 없는 술 ${all.filter((x) => !known.has(x.id)).length}병`);
console.log('  스타일의 평균:', cats.map((c) => `${c} ${Object.keys(styles[c]).join('·') || '없음'}`).join(' / '));
