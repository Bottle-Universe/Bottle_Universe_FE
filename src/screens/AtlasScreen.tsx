// 기록 탭 — 내 시음 기록을 네 갈래로 본다: 사진으로 모아 보는 도감, 날짜로 짚어 보는 달력, 내가 쓴 리뷰, 마셔 보고 싶어 ☆ 로 저장한 관심. 위의 글자 탭으로 옮겨 다닌다.
// 도감은 주종이나 좋아요한 술만 골라 보고, 이름·주종·나라로 찾고, 이름순으로 늘어놓을 수 있다. 사진의 하트를 누르면 좋아요.
// 탐색 탭에서 '좋아요 고르기'로 열면(liking) 도감의 사진 전체가 하트 버튼이 되고, 위에 뒤로가 놓인다. 고른 술은 추천과 내 취향에 쓴다.
// 리뷰와 관심은 서버에 있어 로그인한 계정만 볼 수 있다. 관심 바틀은 마시면 관심에서 빠지고 마신 술로 들어온다. 마실 술을 고르는 곳은 탐색 탭이다.
// 프로필 탭의 숫자를 누르면 그 갈래가 골라진 채로 열린다(st.shelf).
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, FlatList, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { usePhoto } from '../catalog/photos';
import { collectionErrorMessage, listProducts } from '../collection/api';
import type { ServerProduct } from '../collection/api';
import { wantedIds } from '../collection/favorites';
import { serverToDogam } from '../collection/records';
import { BottleThumb } from '../components/BottleDisplay';
import { ChevronIcon, SearchIcon, SortIcon } from '../components/Icons';
import { HeartMark } from '../components/Like';
import { DayGroup } from '../components/log/DayGroup';
import { TastingCalendar } from '../components/log/TastingCalendar';
import { FadePresence, Hideable, Leaving, Press, PressScale, Reveal, RowIn, Swap, Tone, ease, motionReduced, play } from '../components/Motion';
import { TextTabs } from '../components/TextTabs';
import { Btn, CLOSE_BAR_H, Chip, CloseBar, FormNotice, Overline, RoundBtn, T, useBarScroll } from '../components/ui';
import { abvText } from '../data/abv';
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import { accountId } from '../data/db';
import type { Like } from '../data/db';
import { countryName } from '../data/dogam';
import { dayName, daysOf, sinceOf, spanOf } from '../data/myLog';
import { displayName, matchesName } from '../data/names';
import { locale, tr, useLang } from '../i18n';
import { usePaged } from '../lib/usePaged';
import type { Paged } from '../lib/usePaged';
import { canReview, reviewApi, reviewErrorMessage } from '../reviews/api';
import type { Review } from '../reviews/api';
import { reviewCount } from '../reviews/mine';
import { isSignedIn } from '../state/authNav';
import { useBU } from '../state/store';
import type { Shelf } from '../state/store';
import { C, CAT_INK, radius, type as typography } from '../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../theme/useAtlasInsets';
import { shortDate, topNotes } from './ProductReviews';

const SIDE = 20, GAP = 12, COLS = 3;
const CATS = Object.keys(CAT_INK) as Cat[]; // 다른 화면과 같은 순서로
const HEAD_H = 77; // 제목 세 줄의 높이 — 검색 칸이 그 자리에 들어와도 아래의 목록이 움직이지 않게
type Part = 'book' | 'days' | Shelf; // 도감 · 달력 · 리뷰 · 관심
type Choice = Cat | 'likes' | null; // 도감에서 골라 보는 것. null 이면 마신 술 전체
type Mine = TastedRecord & { meta: string };
type Item = { id: string; cells: Mine[] } | { id: string; review: Review } | { id: string; date: string; of: TastedRecord[] };
const metaOf = (r: Pick<TastedRecord, 'id' | 'cat' | 'iso' | 'abv'>) => [BU.cats[r.cat].ko, r.iso && countryName(r.iso), abvText(r)].filter(Boolean).join(' · ');

// 서버 보관함의 상품 → 사진 한 칸
function wantOf(p: ServerProduct): Mine {
  const b = serverToDogam(p), known = BU.resolve(p.id), r = { ...b, ...(known?.names ?? p.names), cat: known?.cat ?? b.cat, abv: known?.abv || b.abv, iso: b.iso || known?.country || null };
  return { ...r, at: 0, meta: metaOf(r) };
}

export default function AtlasScreen() {
  const { st, set, setLike, openProduct } = useBU(), insets = useAtlasInsets(), lang = useLang(), liking = st.liking;
  const width = useScreenWidth(), cell = Math.floor((width - SIDE * 2 - GAP * (COLS - 1)) / COLS);
  const [query, setQuery] = useState(''), [searching, setSearching] = useState(false);
  const [part, setPart] = useState<Part>(st.shelf ?? 'book'), [pick, setPick] = useState<Choice>(null), [byName, setByName] = useState(false);

  // 지금 보고 있는 갈래. 리뷰와 관심은 로그인했을 때만 있고, 좋아요는 도감에서 고른다
  const member = isSignedIn(st.profile), parts: [Part, string][] = [
    ['book', tr('Atlas', '도감')], ['days', tr('Calendar', '달력')],
    ...(member && canReview() ? [['reviews', tr('Reviews', '리뷰')] as [Part, string]] : []), ...(member ? [['wants', tr('Saved', '관심')] as [Part, string]] : []),
  ];
  const at = !liking && parts.some(([k]) => k === part) ? part : 'book', turned = useRef(0); // turned 는 목록을 바꾼 때 — 그 직후에 놓이는 것만 차례로 떠오른다
  const turn = (change: () => void) => { turned.current = Date.now(); change(); };

  const { records, counts, countries } = useMemo(() => {
    const counts = new Map<Cat, number>();
    const records = BU.tastedList().map((r): Mine => {
      counts.set(r.cat, (counts.get(r.cat) ?? 0) + 1);
      return { ...r, meta: metaOf(r) };
    });
    return { records, counts, countries: new Set(records.map((r) => r.iso).filter(Boolean)).size };
  }, [st.dataVersion, lang]);

  // 달력 — 마지막으로 기록한 달부터. 보던 달의 기록을 지워 넘겨 볼 수 없는 달이 되면 가까운 달로 옮긴다. day 는 고른 날(없으면 한 달 모두)
  const span = useMemo(() => spanOf(records), [records]), [asked, setAsked] = useState<number | null>(null), [day, setDay] = useState<number | null>(null);
  const month = span ? Math.min(Math.max(asked ?? span.last, span.from), span.till) : 0, days = useMemo(() => daysOf(records, month), [records, month]), only = day && days.has(day) ? day : null;

  // 내 리뷰 — 상세를 보고 돌아오면 다시 받는다. 거기서 쓰거나 지웠을 수 있다
  const covered = !!st.page, was = useRef(covered), [visits, setVisits] = useState(0);
  useEffect(() => { if (was.current && !covered) setVisits((n) => n + 1); was.current = covered; }, [covered]);
  const reviews = usePaged(at === 'reviews' ? `reviews:${accountId(st.profile)}` : null, visits, (cursor) => reviewApi.listMine(cursor, 20), (r) => r.id);

  // 관심 — 안 마신 술만. 받은 쪽이 모두 마신 술이면 다음 쪽을 이어 받는다
  const inWants = at === 'wants', wanted = useMemo(() => (member ? wantedIds().size : 0), [member, st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = usePaged(inWants ? `saved:${accountId(st.profile)}` : null, st.dataVersion, (cursor) => listProducts('favorite', cursor, 30), (x) => x.product.id);
  const wants = useMemo(() => saved.items.filter((x) => !BU.drunk.has(x.product.id)).map((x) => wantOf(x.product)), [saved.items, st.dataVersion, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (inWants && !wants.length && saved.more) saved.loadMore(); }, [inWants, wants, saved]);
  const showWant = (id: string) => { const p = saved.items.find((x) => x.product.id === id)?.product; if (p) openProduct(p); };

  // 좋아요 — 누를 때마다 저장한다. 좋아요한 술만 보다가 하트를 꺼도 다시 고르기 전에는 그 자리에 둔다 — 잘못 눌렀으면 바로 되돌릴 수 있게
  const liked = records.filter((r) => st.likes[r.id]).length, inLikes = at === 'book' && pick === 'likes' && records.length > 0 && !liking, [held, setHeld] = useState(st.likes), bar = useBarScroll();
  const heart = (id: string) => setLike(id, !st.likes[id], 'atlas'), likes = inLikes ? st.likes : null;
  const show = (id: string) => set({ page: 'detail', detailId: id, detailBottle: null, backTo: null });

  const cat = CATS.find((k) => k === pick && counts.has(k)) ?? null, q = query.trim();
  const items = useMemo((): Item[] => {
    if (at === 'reviews') return reviews.items.filter((r) => !q || matchesName(namesOf(r), q)).map((review) => ({ id: review.id, review }));
    // 고른 날만 남길 때도 새로 떠오르게 id 를 달리한다
    if (at === 'days') return [...days].filter(([d]) => !only || d === only).sort(([a], [b]) => b - a).map(([d, of]) => ({ id: `${month}-${d}${only ? '!' : ''}`, date: dayName(month, d), of }));
    const list = (inWants ? wants : records).filter((r) => (inWants || ((!cat || r.cat === cat) && (!likes || likes[r.id] || held[r.id]))) && (!q || matchesName(r, q, r.meta)));
    const by = byName ? new Intl.Collator(locale(), { numeric: true }) : null;
    if (!inWants) list.sort((a, b) => (by ? by.compare(displayName(a), displayName(b)) : (b.at ?? 0) - (a.at ?? 0))); // 관심은 서버가 준 순서 그대로
    return Array.from({ length: Math.ceil(list.length / COLS) }, (_, i) => { const cells = list.slice(i * COLS, (i + 1) * COLS); return { id: cells[0].id, cells }; });
  }, [at, records, reviews.items, wants, days, month, only, cat, inWants, likes, held, q, byName, lang]);

  const here = at === 'reviews' ? reviews.loaded : !inWants || saved.loaded, had = useRef(here); // 서버에서 받는 목록은 도착한 때부터 센다
  if (had.current !== here) { had.current = here; if (here) turned.current = Date.now(); }
  const choose = (k: Choice) => turn(() => { setPick(k); setHeld(st.likes); });
  const stopSearch = () => { Keyboard.dismiss(); setQuery(''); setSearching(false); };
  const open = (k: Part) => turn(() => { setPart(k); if (k === 'days') stopSearch(); });
  // Android 뒤로가기 — 검색 칸이 열려 있으면 그것부터 닫는다(위에 다른 화면이 있으면 그 화면이 먼저다. 다른 탭으로 물러나는 중이면 받지 않는다)
  const leaving = useContext(Leaving);
  useEffect(() => {
    if (!searching || covered || leaving) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { stopSearch(); return true; });
    return () => sub.remove();
  }, [searching, covered, leaving]);
  const openReview = (r: Review) => openProduct({
    id: r.productId, name: r.product?.name || r.productId, names: r.product?.names ?? { n: r.productId }, brand: '', category: r.product?.category || '',
    country: '', region: '', abv: null, image_url: null, is_active: r.product?.isActive !== false,
  });

  const any = records.length > 0, wrote = reviewCount(), since = sinceOf(records);
  const sub = liking ? tr('Tap every bottle you liked', '마음에 든 술을 모두 눌러 주세요') + (liked ? tr(` · ${liked}`, ` · ${liked}개`) : '')
    : at === 'reviews' ? (wrote ? tr(`${wrote} you wrote`, `내가 쓴 리뷰 ${wrote}개`) : tr('Reviews you wrote', '내가 쓴 리뷰'))
    : inWants ? (wanted ? tr(`${wanted} you want to try`, `마셔 보고 싶은 술 ${wanted}개`) : tr('Bottles you want to try', '마셔 보고 싶은 술'))
    : !any ? tr('Bottles you taste gather here', '시음한 바틀이 여기에 모여요')
    : at === 'days' ? (since ? tr(`Since ${since}`, `${since}부터`) : tr(`${records.length} tasted`, `시음 ${records.length}개`))
    : (inLikes ? tr(`${liked} you liked`, `좋아요한 술 ${liked}개`) : tr(`${records.length} tasted · ${countries} ${countries === 1 ? 'country' : 'countries'}`, `시음 ${records.length}개 · ${countries}개국`)) + (byName ? ' · ' + tr('A–Z', '이름순') : '');
  const chips: { key: Choice; label: string; color?: string }[] = [
    { key: null, label: tr('All', '전체') },
    ...(liking ? [] : [{ key: 'likes' as const, label: tr('Liked', '좋아요') + (liked ? ` ${liked}` : '') }]),
    ...(counts.size > 1 ? CATS.filter((k) => counts.has(k)).map((k) => ({ key: k, label: `${BU.cats[k].ko} ${counts.get(k)}`, color: CAT_INK[k] })) : []),
  ];
  const findable = !liking && (at === 'book' ? any : at === 'reviews' ? reviews.items.length > 0 : inWants && wants.length > 0);
  const header = (
    <>
      {/* 검색 칸은 제목 자리에 겹쳐 들어온다. 제목은 자리를 지킨 채 흐려져 아래의 목록이 움직이지 않는다 */}
      <View style={{ minHeight: HEAD_H }}>
        <Hideable hidden={searching} out={140} back={260} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flexShrink: 1 }}>
            <Overline>Bottle Universe</Overline>
            <T sb accessibilityRole="header" style={typography.title}>{liking ? tr('Pick favorites', '좋아요 고르기') : tr('Log', '기록')}</T>
            <View accessibilityLiveRegion="polite"><Tone on={sub}>{(words) => <T style={{ ...typography.sub, color: C.muted }}>{words}</T>}</Tone></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20, marginRight: insets.headerRight }}>
            <FadePresence show={!liking && at === 'book' && records.length > 1} duration={180}>
              <RoundBtn label={byName ? tr('Sort by newest', '최신순으로 보기') : tr('Sort by name', '이름순으로 보기')} on={byName} onPress={() => turn(() => setByName((v) => !v))}>{(on) => <SortIcon size={19} color={on ? C.night : C.text} />}</RoundBtn>
            </FadePresence>
            <FadePresence show={findable} duration={180}>
              <RoundBtn label={tr('Search log', '기록 검색')} onPress={() => setSearching(true)}>{() => <SearchIcon size={18} color={C.text} />}</RoundBtn>
            </FadePresence>
          </View>
        </Hideable>
        <Swap id={searching ? 'search' : null} enter={false} sink={0} out={160} style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]}>
          <SearchBar value={query} onChange={setQuery} onCancel={stopSearch} />
        </Swap>
      </View>
      {!liking && <TextTabs items={parts} value={at} onChange={open} />}
      {at === 'reviews' && <View style={{ height: 6 }} />}
      {at === 'book' && any && chips.length > 1 && (
        <RowIn index={0} since={turned}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ gap: 8, paddingTop: 16, paddingHorizontal: SIDE }}>
            {chips.map(({ key, label, color }) => {
              const on = key === (inLikes ? 'likes' : cat);
              return <Chip key={key ?? 'all'} label={label} on={on} color={color} onPress={() => choose(on ? null : key)} />;
            })}
          </ScrollView>
        </RowIn>
      )}
      {at === 'days' && span && (
        <RowIn index={0} since={turned}>
          <View style={{ marginTop: 18 }}><TastingCalendar width={width - SIDE * 2} span={span} month={month} days={days} day={only} onMonth={(m) => turn(() => { setAsked(m); setDay(null); })} onDay={(d) => turn(() => setDay(d === only ? null : d))} /></View>
        </RowIn>
      )}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={items} keyExtractor={(x) => x.id} ListHeaderComponent={header} showsVerticalScrollIndicator={false}
        initialNumToRender={6} maxToRenderPerBatch={3} updateCellsBatchingPeriod={16} windowSize={5} // 기본값은 위아래로 열 화면씩 그려 둔다 — 기록이 많으면 무엇이 바뀔 때마다 수천 개의 뷰를 살피느라 스크롤이 끊긴다
        onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingTop: liking ? CLOSE_BAR_H : insets.headerTop, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}
        renderItem={({ item, index }) => (
          <RowIn index={index} since={turned}>
            {'review' in item ? <ReviewRow r={item.review} onOpen={openReview} /> : 'of' in item ? <DayGroup date={item.date} of={item.of} likes={st.likes} onOpen={show} onHeart={heart} /> : (
              <View style={{ flexDirection: 'row', gap: GAP, marginTop: 16 }}>
                {item.cells.map((r) => <Shot key={r.id} r={r} w={cell} liking={liking} now={st.likes[r.id]} onOpen={inWants ? showWant : show} onHeart={inWants ? undefined : heart} />)}
              </View>
            )}
          </RowIn>
        )}
        ListEmptyComponent={
          at === 'reviews' && !q ? <NoReviews list={reviews} />
            : inWants && !q ? <NoWants list={saved} onFind={() => set({ tab: 'find' })} />
            : at === 'days' && any ? <Reveal dy={0}><T style={{ fontSize: 14, color: C.muted, textAlign: 'center', marginTop: 26 }}>{span ? tr('Nothing recorded this month', '이 달에는 기록이 없어요') : tr('Your tastings have no dates yet', '날짜가 적힌 기록이 아직 없어요')}</T></Reveal>
            : inLikes && !q ? <Empty title={tr('No liked bottles yet', '아직 좋아요한 술이 없어요')} text={tr('Tap the heart on a bottle you’ve tasted', '마신 술 사진의 하트를 눌러 보세요')} action={tr('Show all bottles', '모든 바틀 보기')} onAction={() => choose(null)} />
            : any || (at !== 'book' && q) ? <Empty title={tr('No matches', '검색 결과가 없어요')} action={at === 'book' ? tr('Show all bottles', '모든 바틀 보기') : tr('Clear search', '검색 지우기')} onAction={() => { stopSearch(); choose(null); }} />
              : (
                <Empty title={tr('No tastings yet', '아직 시음한 바틀이 없어요')} text={tr('Scan a label, or find one to try in Discover', '라벨을 스캔하거나 탐색 탭에서 마실 바틀을 찾아보세요')}
                  action={tr('Scan a label', '라벨 스캔하기')} onAction={() => set({ tab: 'scan' })} other={tr('Browse bottles', '바틀 둘러보기')} onOther={() => set({ tab: 'find' })} />
              )
        }
        ListFooterComponent={at === 'reviews' && reviews.items.length ? <More list={reviews} say={reviewErrorMessage} /> : inWants && wants.length ? <More list={saved} say={collectionErrorMessage} /> : undefined} />
      {liking && <CloseBar label={tr('← Back', '← 뒤로')} onPress={() => set({ tab: 'find' })} scrolled={bar.scrolled} />}
    </View>
  );
}

// 바틀 이름 — 앱에 있는 이름(기본 바틀·시음 기록) 우선, 없으면 서버 이름, 둘 다 비었으면 상품 번호
const namesOf = (r: Review) => [BU.resolve(r.productId)?.names, r.product?.names].find((x) => x && displayName(x)) ?? { n: r.productId };

// 제목 자리에 들어오는 검색 칸
function SearchBar({ value, onChange, onCancel }: { value: string; onChange: (q: string) => void; onCancel: () => void }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => play(Animated.timing(v, { toValue: 1, duration: motionReduced() ? 120 : 240, easing: ease.out, useNativeDriver: true })), [v]);
  return (
    <Animated.View style={{ height: HEAD_H, flexDirection: 'row', alignItems: 'center', marginRight: -8, opacity: v, transform: [{ translateX: motionReduced() ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }}>
      <View style={{ flex: 1, height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, borderRadius: 23, backgroundColor: C.elevated }}>
        <SearchIcon size={18} color={C.muted} />
        <TextInput value={value} onChangeText={onChange} autoFocus autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" placeholderTextColor={C.muted}
          accessibilityLabel={tr('Search log', '기록 검색')} placeholder={tr('Bottle, category or country', '바틀, 주종, 나라')}
          style={{ flex: 1, height: 46, paddingRight: 12, paddingVertical: 0, fontFamily: 'PretendardRegular', fontSize: 15.5, color: C.text }} />
      </View>
      <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={onCancel} style={{ paddingHorizontal: 12 }} textStyle={{ fontSize: 15 }} />
    </Animated.View>
  );
}

// 마신 술 한 칸 — 사진(없으면 주종 색의 병 그림)과 이름 두 줄. 사진 귀퉁이의 하트는 상세를 열지 않고 바로 누른다. 좋아요를 고르는 중(liking)에는 어디를 눌러도 하트다.
// 관심 바틀은 아직 마시지 않아 하트가 없다(onHeart 없음)
interface ShotProps { r: Mine; w: number; liking: boolean; now?: Like; onOpen: (id: string) => void; onHeart?: (id: string) => void }
const Shot = React.memo(function Shot({ r, w, liking, now, onOpen, onHeart }: ShotProps) {
  const uri = usePhoto(r.id), name = displayName(r), like = now === 'like';
  return (
    <View style={{ width: w }}>
      <PressScale accessibilityRole={liking ? 'checkbox' : 'button'} accessibilityLabel={`${name}, ${r.meta}`} accessibilityState={liking ? { checked: like } : undefined} onPress={() => (liking && onHeart ? onHeart : onOpen)(r.id)}>
        <View style={{ borderRadius: 18, padding: 6, backgroundColor: C.card }}><BottleThumb cat={r.cat} uri={uri} name={name} height={Math.round(w * 1.16)} /></View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, paddingHorizontal: 3 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 5.5, backgroundColor: CAT_INK[r.cat] }} />
          <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ flex: 1, fontSize: 13, lineHeight: 18, letterSpacing: -0.2 }}>{name}</T>
        </View>
      </PressScale>
      {liking ? <View pointerEvents="none" style={{ position: 'absolute', top: 11, right: 11 }}><HeartMark on={like} /></View> : onHeart && (
        <Press accessibilityRole="button" accessibilityLabel={tr(`Like ${name}`, `${name} 좋아요`)} accessibilityState={{ selected: like }} onPress={() => onHeart(r.id)} scaleTo={0.86} style={{ position: 'absolute', top: 3, right: 3, padding: 8 }}><HeartMark on={like} /></Press>
      )}
    </View>
  );
}, (a, b) => a.r === b.r && a.w === b.w && a.liking === b.liking && a.now === b.now && !a.onHeart === !b.onHeart);

// 내가 쓴 리뷰 한 줄 — 사진, 이름, 날짜, 매긴 향미나 쓴 글
const ReviewRow = React.memo(function ReviewRow({ r, onOpen }: { r: Review; onOpen: (r: Review) => void }) {
  const uri = usePhoto(r.productId), name = displayName(namesOf(r)), notes = topNotes(r), known = BU.resolve(r.productId);
  const when = [r.type === 'short' ? tr('Quick review', '간단 리뷰') : tr('Written review', '글 리뷰'), shortDate(r.createdAt ?? r.updatedAt), r.product && !r.product.isActive && tr('Unavailable', '지금은 볼 수 없는 바틀')].filter(Boolean).join(' · ');
  const analyzing = r.type === 'long' && (r.analysis.status === 'pending' || r.analysis.status === 'processing');
  return (
    <PressScale accessibilityRole="button" onPress={() => onOpen(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10, padding: 10, paddingRight: 14, borderRadius: radius, backgroundColor: C.card }}>
      <View style={{ width: 62 }}><BottleThumb cat={known?.cat ?? null} uri={uri} name={name} height={86} /></View>
      <View style={{ flex: 1, gap: 3 }}>
        <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 16, lineHeight: 22 }}>{name}</T>
        <T numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{when}</T>
        {r.type === 'long' && !!r.body && <T numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 20, color: C.muted }}>{r.body}</T>}
        {!!notes && <T numberOfLines={2} style={{ fontSize: 13, lineHeight: 19, color: C.accent700 }}>{notes}</T>}
        {analyzing && <T style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{tr('Analyzing flavor…', '향미 분석 중…')}</T>}
      </View>
      <ChevronIcon color={C.neutral600} />
    </PressScale>
  );
});

// 서버에서 받는 목록(관심·리뷰)의 아래쪽 — 오류와 더 보기
type Listed = Pick<Paged<unknown>, 'loaded' | 'error' | 'more' | 'loadMore' | 'retry'>;
function More({ list, say }: { list: Listed; say: (e: unknown) => string }) {
  const small = { alignSelf: 'flex-start', marginTop: 14 } as const;
  if (list.error) return <View style={{ marginTop: 18 }}><FormNotice tone="error">{say(list.error)}</FormNotice><Btn kind="secondary" label={tr('Try again', '다시 시도')} onPress={list.retry} style={small} /></View>;
  return list.more ? <Btn kind="secondary" label={tr('Load more', '더 보기')} onPress={list.loadMore} style={small} /> : null;
}
// 금방 오면 스치지 않게 조금 있다가 나타난다
const Loading = () => <Reveal dy={0} delay={180}><T style={{ fontSize: 13, color: C.muted, marginTop: 24 }}>{tr('Loading…', '불러오는 중…')}</T></Reveal>;
function NoReviews({ list }: { list: Listed }) {
  if (list.error) return <More list={list} say={reviewErrorMessage} />;
  if (!list.loaded) return <Loading />;
  return <Empty title={tr('No reviews yet', '아직 쓴 리뷰가 없어요')} text={tr('Open a bottle you’ve tasted and tell how it was', '마신 바틀을 열어 어떤 맛이었는지 남겨 보세요')} />;
}
function NoWants({ list, onFind }: { list: Listed; onFind: () => void }) {
  if (list.error) return <More list={list} say={collectionErrorMessage} />;
  if (!list.loaded || list.more) return <Loading />;
  return <Empty title={tr('Nothing saved yet', '아직 관심에 담은 술이 없어요')} text={tr('Tap ☆ on a bottle you want to try', '마셔 보고 싶은 술을 열고 ☆을 눌러 보세요')} action={tr('Browse bottles', '바틀 둘러보기')} onAction={onFind} />;
}

function Empty({ title, text, action, onAction, other, onOther }: { title: string; text?: string; action?: string; onAction?: () => void; other?: string; onOther?: () => void }) {
  return (
    <Reveal dy={8} style={{ paddingTop: 54, alignItems: 'center', gap: 16 }}>
      <T style={{ fontSize: 36, color: C.gold }}>✦</T>
      <T sb style={typography.body}>{title}</T>
      {!!text && <T lineBreakStrategyIOS="hangul-word" style={{ ...typography.caption, color: C.muted, textAlign: 'center', marginTop: -8 }}>{text}</T>}
      {!!action && <Btn kind="secondary" label={action} onPress={onAction} />}
      {!!other && <Btn kind="ghost" label={other} onPress={onOther} style={{ marginTop: -8 }} />}
    </Reveal>
  );
}
