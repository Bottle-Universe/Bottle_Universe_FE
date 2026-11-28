// demo.ts — PPT 시연용 데모 시음 데이터.
// 하드코딩 목이 아니라 실제 도감(서버 기준, 오프라인이면 앱 데이터)에서 주종별 10개씩(총 ~40개)을 뽑아 TastedRecord로 변환.
// → 이름·소개·출처·지역이 전부 실데이터라 상세/지구본/리포트가 실사용처럼 채워진다.
import { loadCountry } from './dogam';
import type { DogamBottle } from './dogam';
import type { Cat, TastedRecord } from './bottles';
import { countryPage } from './atlas';
import { getProduct } from '../catalog/api';
import { clusterFor } from './adapter';

// 국가별 · 주종별 몇 개 뽑을지 — 주종당 합계 10개, 22개국 분산.
// 지구본 색 = drunk/total(흰→초록)이라, 총량 작은 나라를 섞어 100%·50%·25%·20%·~0%의
// 그라데이션이 지도에 실제로 보이도록 의도적으로 배치(PPT 데모용).
const PLAN: { iso: string; cat: Cat; n: number }[] = [
  // whisky 10 — 영국·일본(옅음), 대만 20%, 파나마 100%, 바베이도스 50%, 자메이카 25%
  { iso: '826', cat: 'whisky', n: 2 }, { iso: '392', cat: 'whisky', n: 2 }, { iso: '158', cat: 'whisky', n: 2 },
  { iso: '591', cat: 'whisky', n: 1 }, { iso: '052', cat: 'whisky', n: 2 }, { iso: '388', cat: 'whisky', n: 1 },
  // wine 10 — 프랑스·이탈리아·미국(옅음), 이집트 100%, 슬로바키아·아르메니아 50%, 룩셈부르크 20%, 보스니아 25%
  { iso: '250', cat: 'wine', n: 2 }, { iso: '380', cat: 'wine', n: 2 }, { iso: '840', cat: 'wine', n: 1 },
  { iso: '818', cat: 'wine', n: 1 }, { iso: '703', cat: 'wine', n: 1 }, { iso: '442', cat: 'wine', n: 1 },
  { iso: '051', cat: 'wine', n: 1 }, { iso: '070', cat: 'wine', n: 1 },
  // beer 10 — 벨기에·독일·미국(옅음), 코스타리카 100%, 스리랑카 50%, 중국·라트비아·베트남 20%, 케냐 17%
  { iso: '056', cat: 'beer', n: 2 }, { iso: '276', cat: 'beer', n: 1 }, { iso: '840', cat: 'beer', n: 1 },
  { iso: '188', cat: 'beer', n: 1 }, { iso: '144', cat: 'beer', n: 1 }, { iso: '156', cat: 'beer', n: 1 },
  { iso: '404', cat: 'beer', n: 1 }, { iso: '428', cat: 'beer', n: 1 }, { iso: '704', cat: 'beer', n: 1 },
];

// 사케는 데이터셋 이름이 일본어 한자라 영어 표준 표시를 위해 유명 브랜드 10종을 지정하고
// 로마자 표기로 이름을 오버라이드한다(실존 id — 지역·주종·도수 등 나머지는 실데이터 그대로).
const SAKE_PICKS: { id: string; en: string }[] = [
  { id: 'sake_0474', en: 'Dassai' },      // 獺祭 (야마구치)
  { id: 'sake_0209', en: 'Hakkaisan' },   // 八海山 (니가타)
  { id: 'sake_0232', en: 'Kubota' },      // 久保田 (니가타)
  { id: 'sake_0081', en: 'Juyondai' },    // 十四代 (야마가타)
  { id: 'sake_0001', en: 'Otokoyama' },   // 男山 (홋카이도)
  { id: 'sake_0061', en: 'Aramasa' },     // 新政 (아키타)
  { id: 'sake_0364', en: 'Jikon' },       // 而今 (미에)
  { id: 'sake_0527', en: 'Nabeshima' },   // 鍋島 (사가)
  { id: 'sake_0010', en: 'Denshu' },      // 田酒 (아오모리)
  { id: 'sake_0287', en: 'Kokuryu' },     // 黒龍 (후쿠이)
];

// 도감 목록 → TastedRecord[]. 서버 기준(국가·주종별 이름순 첫 페이지, 사케는 상품 상세), 서버에 못 닿으면 앱에 든 데이터.
// 소개(desc) 있는 바틀 우선(앱 데이터일 때), 최근 3주에 걸친 시음처럼 시간 분산.
// 영어 표준 — 이름이 비ASCII(한자 등)인 바틀은 제외하고, 사케는 SAKE_PICKS 로마자 이름 사용.
export async function buildDemoRecords(): Promise<TastedRecord[]> {
  const cache: Record<string, DogamBottle[]> = {};
  const load = async (iso: string, cat: Cat) => {
    const k = iso + ':' + cat;
    if (!cache[k]) cache[k] = await countryPage(iso, { cat, limit: 50 }).then((p) => p.rows).catch(() => [] as DogamBottle[]);
    return cache[k];
  };
  // 사케 지정 바틀 — 서버 상품 상세, 실패하면 앱 데이터에서 같은 id
  const sake = async (id: string): Promise<DogamBottle | null> => {
    try {
      const d = await getProduct(id);
      return { id: d.id, n: d.name, cat: 'sake', cl: clusterFor('sake', [d.variety, d.style, d.name].join(' ')), abv: d.abv, rg: d.origin.region || null, sub: d.variety || null, desc: d.description || null, src: d.source || null };
    } catch {
      return (await loadCountry('392').catch(() => [] as DogamBottle[])).find((x) => x.id === id) ?? null;
    }
  };
  const out: TastedRecord[] = [];
  const now = Date.now();
  const total = PLAN.reduce((s, p) => s + p.n, 0) + SAKE_PICKS.length;
  const STEP = 1000 * 60 * 60 * 13; // 13시간 간격 × 40개 ≈ 3주
  let i = 0;
  const push = (b: { id: string; cat: Cat; cl: string; abv: number | null; n: string; sub?: string | null; rg?: string | null; desc?: string | null; src?: string | null; radar?: number[] | null }, iso: string, name?: string) => {
    out.push({
      id: b.id, iso, cat: b.cat, cl: b.cl, abv: b.abv, n: name || b.n,
      at: now - (total - i) * STEP,
      sub: b.sub ?? null, rg: b.rg ?? null, desc: b.desc ?? null, src: b.src ?? null,
      radar: b.radar ?? null,
    });
    i++;
  };
  for (const p of PLAN) {
    // CJK(한자·가나)·한글 이름 제외, 라틴 발음기호는 허용 — 영어 표준 표시
    const cjk = /[ᄀ-ᇿ぀-ヿ㄰-㆏一-鿿가-힯]/;
    const all = (await load(p.iso, p.cat)).filter((b) => b.cat === p.cat && !cjk.test(b.n) && /[a-z]/i.test(b.n));
    const cand = all.filter((b) => b.desc).concat(all.filter((b) => !b.desc)); // 소개 있는 것 우선
    for (const b of cand.slice(0, p.n)) push(b, p.iso);
  }
  for (const s of SAKE_PICKS) {
    const b = await sake(s.id);
    if (b) push(b, '392', s.en);
  }
  return out;
}
