// collection/records.ts — 서버 보관함 항목 → 화면용 시음 레코드(TastedRecord).
// 서버 목록 항목엔 국가명·주종·도수 정도만 있어서 채우는 순서는
//   ① 시드 바틀이면 시드 정보 ② 서버 상품 상세(GET /v1/products/{id}: 원산지 iso·세부 종류·소개·출처)
//   ③ 서버에 못 닿으면 앱에 든 도감 데이터(오프라인 대비) ④ 그것도 없으면 목록 항목만으로(계열은 이름으로 추정).
import { BU } from '../data/bottles';
import type { TastedRecord } from '../data/bottles';
import { loadCountry } from '../data/dogam';
import type { DogamBottle } from '../data/dogam';
import { countryToIso } from '../scan/match';
import { productToCandidate } from '../scan/recognizer';
import { CatalogError, getProduct } from '../catalog/api';
import type { ServerProduct, ServerTasted } from './api';

// 서버 상품 → 상세 화면이 받는 도감 바틀 형태(st.detailBottle). 시음 전이면 상세가 이름을 가리는 규칙은 그대로.
export function serverToDogam(p: ServerProduct): DogamBottle & { iso: string } {
  const iso = countryToIso(p.country) ?? '';
  const c = productToCandidate({ id: p.id, name: p.name, category: p.category, country: p.country, region: p.region, abv: p.abv, attributes: { brand: p.brand } }, 1, iso);
  return { id: c.id, n: c.n, cat: c.cat, cl: c.cl, abv: c.abv, rg: c.rg, sub: null, desc: null, src: null, radar: null, iso };
}

export async function serverToRecord(s: ServerTasted): Promise<TastedRecord | null> {
  const p = s.product;
  const at = s.tastedAt ?? Date.now();
  const seed = BU.get(p.id);
  if (seed) {
    return { id: seed.id, iso: seed.country, cat: seed.cat, cl: seed.cl, abv: seed.abv, n: seed.ko, at, fpos: seed.fpos, radar: seed.hero?.radar ?? null };
  }
  // ② 서버 상품 상세
  try {
    const d = await getProduct(p.id);
    const iso = d.origin.iso || countryToIso(d.origin.country) || '';
    const c = productToCandidate({
      id: d.id, name: d.name, category: d.category, variety: d.variety, country: d.origin.country, region: d.origin.region,
      abv: d.abv, attributes: d.attributes, description: d.description, source: d.source,
    }, 1, iso);
    return { id: c.id, iso: iso || null, cat: c.cat, cl: c.cl, abv: c.abv, n: c.n || p.name, at, sub: c.sub, rg: c.rg, desc: c.desc, src: c.src };
  } catch (e) {
    // 서버가 상품이 없다고 하면(비활성 등) 아래 목록 정보로. 네트워크·서버 오류면 ③ 앱 데이터를 먼저 본다.
    if (!(e instanceof CatalogError && e.kind === 'unavailable')) {
      const iso = countryToIso(p.country);
      if (iso) {
        const b = (await loadCountry(iso).catch(() => [])).find((x) => x.id === p.id);
        if (b) {
          return { id: b.id, iso, cat: b.cat, cl: b.cl, abv: b.abv ?? p.abv ?? null, n: b.n || p.name, at, sub: b.sub ?? null, rg: b.rg ?? null, desc: b.desc ?? null, src: b.src ?? null, radar: b.radar ?? null };
        }
      }
    }
  }
  // ④ 목록 항목만으로
  const iso = countryToIso(p.country);
  const c = productToCandidate({ id: p.id, name: p.name, category: p.category, country: p.country, region: p.region, abv: p.abv, attributes: { brand: p.brand } }, 1, iso ?? '');
  if (!c.n) return null;
  return { id: c.id, iso: c.iso || null, cat: c.cat, cl: c.cl, abv: c.abv, n: c.n, at, rg: c.rg };
}
