import { abvOf } from '../data/abv';
import type { Cat, TastedRecord } from '../data/bottles';

type Filters = { cl: Record<string, boolean> | null; abvMin: number; abvMax: number };

export function skyFilters(records: readonly TastedRecord[], cats: Record<Cat, boolean>, flt: Filters) {
  const narrowed = flt.abvMin > 0 || flt.abvMax < 70;
  const fltActive = !!flt.cl || narrowed;
  // 도수 미상은 범위를 직접 좁힌 경우에만 제외한다.
  const inRange = (r: TastedRecord) => { const v = abvOf(r)?.v; return v != null && v >= flt.abvMin && v <= flt.abvMax; };
  const matched = fltActive ? records.filter(r => (!flt.cl || flt.cl[r.cl]) && (!narrowed || inRange(r))) : records;
  const visible = matched.filter(r => cats[r.cat]);
  return {
    // 엔진에서 빈 문자열은 제한 없음이므로 빈 선택과 구분한다.
    catsCsv: (Object.keys(cats) as Cat[]).filter(c => cats[c]).join(',') || 'none',
    onlyIds: fltActive ? matched.map(r => r.id).join(',') || 'none' : '',
    fltActive,
    visCount: visible.length,
    canConnect: new Set(visible.map(r => r.cat)).size < visible.length,
  };
}
