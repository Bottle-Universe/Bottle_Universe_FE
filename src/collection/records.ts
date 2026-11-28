// collection/records.ts — 서버 보관함 항목 → 화면용 시음 레코드(TastedRecord).
// 서버 항목엔 국가명·주종·도수 정도만 있어서, 시드 바틀이면 시드 정보를, 아니면 앱에 번들된 도감 샤드에서
// 같은 id 를 찾아 계열·소개·레이더를 채운다. 둘 다 없으면 서버 정보만으로 만든다(계열은 이름으로 추정).
import { BU } from '../data/bottles';
import type { TastedRecord } from '../data/bottles';
import { loadCountry } from '../data/dogam';
import type { DogamBottle } from '../data/dogam';
import { countryToIso } from '../scan/match';
import { productToCandidate } from '../scan/recognizer';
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
  const iso = countryToIso(p.country);
  if (iso) {
    const b = (await loadCountry(iso).catch(() => [])).find((x) => x.id === p.id);
    if (b) {
      return { id: b.id, iso, cat: b.cat, cl: b.cl, abv: b.abv ?? p.abv ?? null, n: b.n || p.name, at, sub: b.sub ?? null, rg: b.rg ?? null, desc: b.desc ?? null, src: b.src ?? null, radar: b.radar ?? null };
    }
  }
  const c = productToCandidate({ id: p.id, name: p.name, category: p.category, country: p.country, region: p.region, abv: p.abv, attributes: { brand: p.brand } }, 1, iso ?? '');
  if (!c.n) return null;
  return { id: c.id, iso: c.iso || null, cat: c.cat, cl: c.cl, abv: c.abv, n: c.n, at, rg: c.rg };
}
