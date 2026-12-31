// 내 기록의 자료 — 마신 술과 그중 좋아요한 술, 서버에 있는 관심과 내 리뷰. 기록 탭과 프로필 탭의 첫 화면, 거기서 여는 전체 목록(LogShelf)이 함께 쓴다.
// 첫 화면에는 관심과 리뷰의 개수만 있으면 되어, 목록은 그것을 열었을 때만(at) 서버에 묻는다.
// 관심은 아직 마시지 않은 술만이다. 마시면 관심에서 빠지고 마신 술로 들어온다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { listProducts } from '../../collection/api';
import type { ServerProduct } from '../../collection/api';
import { wantedCount } from '../../collection/favorites';
import { serverToDogam } from '../../collection/records';
import { abvText } from '../../data/abv';
import { BU } from '../../data/bottles';
import type { Cat, TastedRecord } from '../../data/bottles';
import { accountId } from '../../data/db';
import { countryName } from '../../data/dogam';
import { ownOf } from '../../data/myTaste';
import type { Own } from '../../data/myTaste';
import { tr, useLang } from '../../i18n';
import { usePaged } from '../../lib/usePaged';
import { canReview, reviewApi } from '../../reviews/api';
import type { Review } from '../../reviews/api';
import { ratings, reviewCount } from '../../reviews/mine';
import { isSignedIn } from '../../state/authNav';
import { useBU } from '../../state/store';
import type { Shelf } from '../../state/store';

export type Mine = TastedRecord & { meta: string };
const metaOf = (r: Pick<TastedRecord, 'id' | 'cat' | 'iso' | 'abv'>) => [BU.cats[r.cat].ko, r.iso && countryName(r.iso), abvText(r)].filter(Boolean).join(' · ');

// 서버 보관함의 상품 → 사진 한 칸
function wantOf(p: ServerProduct): Mine {
  const b = serverToDogam(p), known = BU.resolve(p.id), r = { ...b, ...(known?.names ?? p.names), cat: known?.cat ?? b.cat, abv: known?.abv || b.abv, iso: b.iso || known?.country || null };
  return { ...r, at: 0, meta: metaOf(r) };
}

export function useLog(at: Shelf | null) {
  const { st, set, setLike, openProduct } = useBU(), lang = useLang(), member = isSignedIn(st.profile), acct = accountId(st.profile);

  // 마신 술 — 최근 것부터
  const book = useMemo(() => {
    const counts = new Map<Cat, number>();
    const records = BU.tastedList().map((r): Mine => {
      counts.set(r.cat, (counts.get(r.cat) ?? 0) + 1);
      return { ...r, meta: metaOf(r) };
    }).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    return { records, counts, countries: new Set(records.map((r) => r.iso).filter(Boolean)).size };
  }, [st.dataVersion, lang]);
  const liked = useMemo(() => book.records.filter((r) => st.likes[r.id]), [book, st.likes]);

  // 관심 — 받은 쪽이 모두 마신 술이면 다음 쪽을 이어 받는다
  const saved = usePaged(member && at === 'wants' ? `saved:${acct}` : null, st.dataVersion, (cursor) => listProducts('favorite', cursor, 30), (x) => x.product.id);
  const wants = useMemo(() => saved.items.filter((x) => !BU.drunk.has(x.product.id)).map((x) => wantOf(x.product)), [saved.items, st.dataVersion, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!wants.length && saved.more) saved.loadMore(); }, [wants, saved]);

  // 내 리뷰 — 상세를 보고 돌아오면 다시 받는다. 거기서 쓰거나 지웠을 수 있다
  const covered = !!st.page, was = useRef(covered), [visits, setVisits] = useState(0);
  useEffect(() => { if (was.current && !covered) setVisits((n) => n + 1); was.current = covered; }, [covered]);
  const reviews = usePaged(member && canReview() && at === 'reviews' ? `reviews:${acct}` : null, visits, (cursor) => reviewApi.listMine(cursor, 20), (r) => r.id);

  return {
    ...book, member, liked, likes: st.likes, wants, saved, reviews, covered,
    wanted: member ? wantedCount() : null, wrote: member ? reviewCount() : null, // 아직 세지 못했으면 null
    like: (id: string) => setLike(id, !st.likes[id], 'atlas'), // 누를 때마다 저장한다
    show: (id: string) => set({ page: 'detail', detailId: id, detailBottle: null, backTo: null }),
    showWant: (id: string) => { const p = saved.items.find((x) => x.product.id === id)?.product; if (p) openProduct(p); },
    showReview: (r: Review) => openProduct({
      id: r.productId, name: r.product?.name || r.productId, names: r.product?.names ?? { n: r.productId }, brand: '', category: r.product?.category || '',
      country: '', region: '', abv: null, image_url: null, is_active: r.product?.isActive !== false,
    }),
  };
}
export type Log = ReturnType<typeof useLog>;

// 맛을 아는 내 술 — 프로필의 취향 카드와 내 취향 화면이 함께 쓴다. BU 의 기록을 그대로 넘겨야 미리 계산해 둔 맛(data/scores.ts)을 다시 쓴다
export function useOwn(): Own[] {
  const { st: { dataVersion } } = useBU();
  return useMemo(() => ownOf(BU.tastedList(), ratings()), [dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
}

export const shelfName = (at: Shelf): string => ({ book: tr('Tasted', '마신 술'), taste: tr('My taste', '내 취향'), likes: tr('Liked', '좋아요'), wants: tr('Saved', '관심'), reviews: tr('Reviews', '리뷰'), badges: tr('Badges', '배지') })[at];
// "42개 · 11개국" — 나라를 모르는 기록뿐이면 나라는 적지 않는다
export const totalOf = ({ records: { length: n }, countries }: Log): string =>
  tr(`${n} ${n === 1 ? 'bottle' : 'bottles'}`, `${n}개`) + (countries ? tr(` · ${countries} ${countries === 1 ? 'country' : 'countries'}`, ` · ${countries}개국`) : '');
