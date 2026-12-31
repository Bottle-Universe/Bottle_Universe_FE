// 3D 엔진 ↔ UI 통신용 이벤트 버스 (레퍼런스의 DOM CustomEvent 대체)
export type CountryInfo = { id: string; name: string; ko: string; total: number; drunk: number };

export type BusEvents = {
  'bottle-select': { id: string | null };
  'guide-select': { id: string }; // 별자리에서 길잡이 별(추천)을 누름
  'bu-country': CountryInfo | null;
  'bu-country-clear': void;
  'bu-pulse': { id: string };
  'bu-data-updated': void;
  'bu-atlas-updated': void; // 도감 국가 요약이 서버 값으로 바뀜(data/atlas.ts)
  'bu-favorites-updated': void; // 관심(★) 집합이 바뀜(collection/favorites.ts)
  'bu-ratings-updated': void; // 내가 쓴 리뷰나 거기에 매긴 점수가 바뀜(reviews/mine.ts)
};

type Handler<T> = (payload: T) => void;

class Bus {
  private m = new Map<string, Set<Handler<any>>>();
  on<K extends keyof BusEvents>(ev: K, fn: Handler<BusEvents[K]>): () => void {
    let s = this.m.get(ev as string);
    if (!s) { s = new Set(); this.m.set(ev as string, s); }
    s.add(fn);
    return () => { s!.delete(fn); };
  }
  off<K extends keyof BusEvents>(ev: K, fn: Handler<BusEvents[K]>) {
    this.m.get(ev as string)?.delete(fn);
  }
  emit<K extends keyof BusEvents>(ev: K, ...payload: BusEvents[K] extends void ? [] : [BusEvents[K]]) {
    this.m.get(ev as string)?.forEach((fn) => { try { fn(payload[0]); } catch (e) { /* noop */ } });
  }
}

export const bus = new Bus();
