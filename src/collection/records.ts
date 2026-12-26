// collection/records.ts — 서버 보관함 항목 → 화면용 시음 레코드(TastedRecord).
// 서버 목록 항목엔 국가명·주종·도수 정도만 있어서 채우는 순서는
//   ① 시드 바틀이면 시드 정보 ② 서버 상품 상세(GET /v1/products/{id}: 원산지 iso·세부 종류·소개·출처)
//   ③ 서버에 못 닿으면 앱에 든 도감 데이터(오프라인 대비) ④ 그것도 없으면 목록 항목만으로(계열은 이름으로 추정).
import { BU } from '../data/bottles';
import type { TastedRecord } from '../data/bottles';
import { dogamIndex, loadCountry } from '../data/dogam';
import type { DogamBottle } from '../data/dogam';
import type { Rename } from '../data/names';
import { countryToIso } from '../scan/match';
import { productToCandidate } from '../scan/recognizer';
import { CatalogError, getProduct } from '../catalog/api';
import type { ProductDetail } from '../catalog/api';
import type { ServerProduct, ServerTasted } from './api';

// 서버 상품 → 상세 화면이 받는 도감 바틀 형태(st.detailBottle). 시음 전이면 상세가 이름을 가리는 규칙은 그대로.
export function serverToDogam(p: ServerProduct): DogamBottle & { iso: string } {
  const iso = countryToIso(p.country) ?? '';
  const c = productToCandidate({ id: p.id, name: p.name, category: p.category, country: p.country, region: p.region, abv: p.abv, attributes: { brand: p.brand } }, 1, iso);
  return { id: c.id, ...p.names, cat: c.cat, cl: c.cl, abv: c.abv, rg: c.rg, sub: null, desc: null, src: null, radar: null, iso };
}

// 서버 상품 상세 → 시음 레코드
export function detailToRecord(d: ProductDetail, at: number): TastedRecord {
  const iso = d.origin.iso || countryToIso(d.origin.country) || '';
  const c = productToCandidate({
    id: d.id, name: d.name, category: d.category, variety: d.variety, country: d.origin.country, region: d.origin.region,
    abv: d.abv, attributes: d.attributes, description: d.description, source: d.source,
  }, 1, iso);
  return { id: c.id, iso: iso || null, cat: c.cat, cl: c.cl, abv: c.abv, ...d.names, at, sub: c.sub, rg: c.rg, desc: c.desc, src: c.src };
}

export async function serverToRecord(s: ServerTasted): Promise<TastedRecord | null> {
  const p = s.product;
  const at = s.tastedAt ?? Date.now();
  const seed = BU.get(p.id);
  if (seed) {
    return { id: seed.id, iso: seed.country, cat: seed.cat, cl: seed.cl, abv: seed.abv, ...seed.names, at, fpos: seed.fpos, radar: seed.hero?.radar ?? null };
  }
  // ② 서버 상품 상세
  try {
    const r = detailToRecord(await getProduct(p.id), at);
    return r.n ? r : { ...r, ...p.names };
  } catch (e) {
    // 서버가 상품이 없다고 하면(비활성 등) 아래 목록 정보로. 네트워크·서버 오류면 ③ 앱 데이터를 먼저 본다.
    if (!(e instanceof CatalogError && e.kind === 'unavailable')) {
      const iso = countryToIso(p.country);
      if (iso) {
        const b = (await loadCountry(iso).catch(() => [])).find((x) => x.id === p.id);
        if (b) {
          return { id: b.id, iso, cat: b.cat, cl: b.cl, abv: b.abv ?? p.abv ?? null, n: b.n || p.name, nk: p.names.nk ?? b.nk, ne: p.names.ne ?? b.ne, at, sub: b.sub ?? null, rg: b.rg ?? null, desc: b.desc ?? null, src: b.src ?? null, radar: b.radar ?? null };
        }
      }
    }
  }
  // ④ 목록 항목만으로
  const iso = countryToIso(p.country);
  const c = productToCandidate({ id: p.id, name: p.name, category: p.category, country: p.country, region: p.region, abv: p.abv, attributes: { brand: p.brand } }, 1, iso ?? '');
  if (!c.n) return null;
  return { id: c.id, iso: c.iso || null, cat: c.cat, cl: c.cl, abv: c.abv, ...p.names, at, rg: c.rg };
}

// 한국어·영어 이름 칸이 생기기 전에 저장한 기록의 이름 — 앱에 든 도감 데이터에서 찾는다(게스트·오프라인).
// 도감 데이터에도 이름이 없으면 null 로 채워 다시 찾지 않게 한다. 미국 파일은 33MB라 앱을 켤 때마다 읽으면 느리다.
// 파일을 읽지 못한 나라의 기록은 돌려주지 않는다 — 비어 있는 채로 남아 다음에 앱을 켤 때 다시 찾는다.
export async function bundledNames(recs: TastedRecord[]): Promise<Rename[]> {
  const old = recs.filter((r) => r.nk === undefined && (r.cat === 'sake' || r.cat === 'whisky') && !!r.iso && !!dogamIndex.countries[r.iso]?.named);
  const out: Rename[] = [];
  for (const iso of new Set(old.map((r) => r.iso as string))) {
    const all = await loadCountry(iso);
    if (!all.length) continue;
    const byId = new Map(all.filter((b) => b.nk || b.ne).map((b) => [b.id, b]));
    for (const r of old.filter((x) => x.iso === iso)) {
      const b = byId.get(r.id);
      out.push({ id: r.id, n: b?.n ?? r.n, nk: b?.nk ?? null, ne: b?.ne ?? null });
    }
  }
  return out;
}
