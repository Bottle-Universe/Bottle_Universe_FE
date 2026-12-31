// 전체 목록 — 기록 탭의 '전체 보기'로 여는 마신 술 모두, 프로필 탭의 목록에서 여는 좋아요한 술·관심·내가 쓴 리뷰.
// 마신 술은 주종만 골라 볼 수 있고, 마신 술과 좋아요는 이름순으로 늘어놓을 수 있다. 찾기는 이름·주종·나라로. 사진의 하트를 누르면 좋아요.
// 탐색 탭에서 '좋아요 고르기'로 열면(liking) 마신 술의 사진 전체가 하트 버튼이 된다. 고른 술은 추천과 내 취향에 쓴다.
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, FlatList, Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { collectionErrorMessage } from '../../collection/api';
import { BU } from '../../data/bottles';
import type { Cat } from '../../data/bottles';
import type { Like } from '../../data/db';
import { displayName, matchesName } from '../../data/names';
import { locale, tr, useLang } from '../../i18n';
import type { Paged } from '../../lib/usePaged';
import { reviewErrorMessage } from '../../reviews/api';
import type { Review } from '../../reviews/api';
import type { Shelf, Tab } from '../../state/store';
import { C, CAT_INK, type as typography } from '../../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../../theme/useAtlasInsets';
import { SearchIcon, SortIcon } from '../Icons';
import { HeartMark } from '../Like';
import { FadePresence, Hideable, Leaving, Press, PressScale, Reveal, RowIn, Swap, Tone, ease, motionReduced, play } from '../Motion';
import { Btn, CLOSE_BAR_H, Chip, CloseBar, RoundBtn, T, useBarScroll } from '../ui';
import { Empty, Failed } from './Notes';
import { COLS, GAP, Pic, SIDE, cellOf } from './Pic';
import { ReviewRow, namesOf } from './ReviewRow';
import { shelfName, totalOf } from './useLog';
import type { Log, Mine } from './useLog';

const CATS = Object.keys(CAT_INK) as Cat[]; // 다른 화면과 같은 순서로
const HEAD_H = 61; // 제목 두 줄의 높이 — 검색 칸이 그 자리에 들어와도 아래의 목록이 움직이지 않게
type Item = { id: string; cells: Mine[] } | { id: string; review: Review };

// seek 은 첫 화면의 검색 버튼으로 열었을 때 — 검색부터 열려 있고, 취소하면 첫 화면으로 돌아간다. back 은 왼쪽 위의 돌아가는 버튼에 적는 말
interface Props { at: Shelf; liking: boolean; seek: boolean; log: Log; back: string; onBack: () => void; onTab: (tab: Tab, shelf?: Shelf) => void }
export function LogShelf({ at, liking, seek, log, back, onBack, onTab }: Props) {
  const insets = useAtlasInsets(), lang = useLang(), cell = cellOf(useScreenWidth()), bar = useBarScroll();
  const { records, counts, likes, wants, wanted, saved, reviews, wrote, covered } = log, n = at === 'likes' ? log.liked.length : records.length;
  const [query, setQuery] = useState(''), [searching, setSearching] = useState<false | 'home' | 'here'>(seek && 'home'), [pick, setPick] = useState<Cat | null>(null), [byName, setByName] = useState(false);
  const [held] = useState(likes); // 하트를 꺼도 목록을 다시 열기 전에는 그 자리에 둔다 — 잘못 눌렀으면 바로 되돌릴 수 있게
  const turned = useRef(0), turn = (change: () => void) => { turned.current = Date.now(); change(); }; // turned 는 목록을 바꾼 때 — 그 직후에 놓이는 것만 차례로 떠오른다

  const cat = at === 'book' && pick && counts.has(pick) ? pick : null, q = query.trim(), hearts = at === 'likes' ? likes : null;
  const items = useMemo((): Item[] => {
    if (at === 'reviews') return reviews.items.filter((r) => !q || matchesName(namesOf(r), q)).map((review) => ({ id: review.id, review }));
    const list = (at === 'wants' ? wants : records).filter((r) => (!cat || r.cat === cat) && (!hearts || hearts[r.id] || held[r.id]) && (!q || matchesName(r, q, r.meta))); // 관심은 서버가 준 순서 그대로
    if (byName) { const by = new Intl.Collator(locale(), { numeric: true }); list.sort((a, b) => by.compare(displayName(a), displayName(b))); }
    return Array.from({ length: Math.ceil(list.length / COLS) }, (_, i) => { const cells = list.slice(i * COLS, (i + 1) * COLS); return { id: cells[0].id, cells }; });
  }, [at, records, reviews.items, wants, cat, hearts, held, q, byName, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = at === 'reviews' ? reviews.loaded : at !== 'wants' || saved.loaded, had = useRef(here); // 서버에서 받는 목록은 도착한 때부터 센다
  if (had.current !== here) { had.current = here; if (here) turned.current = Date.now(); }
  const showAll = () => { Keyboard.dismiss(); setQuery(''); setSearching(false); setPick(null); };
  const leave = () => { Keyboard.dismiss(); onBack(); };
  const stopSearch = searching === 'home' ? leave : () => { Keyboard.dismiss(); setQuery(''); setSearching(false); };
  // Android 뒤로가기 — 검색 칸이 열려 있으면 그것부터 닫는다(위에 다른 화면이 있으면 그 화면이 먼저다. 물러나는 중이면 받지 않는다)
  const leaving = useContext(Leaving);
  useEffect(() => {
    if (!searching || covered || leaving) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { stopSearch(); return true; });
    return () => sub.remove();
  }, [searching, covered, leaving]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = liking ? tr('Tap every bottle you liked', '마음에 든 술을 모두 눌러 주세요') + (log.liked.length ? tr(` · ${log.liked.length}`, ` · ${log.liked.length}개`) : '')
    : at === 'reviews' ? (wrote ? tr(`${wrote} you wrote`, `내가 쓴 리뷰 ${wrote}개`) : tr('Reviews you wrote', '내가 쓴 리뷰'))
    : at === 'wants' ? (wanted ? tr(`${wanted} you want to try`, `마셔 보고 싶은 술 ${wanted}개`) : tr('Bottles you want to try', '마셔 보고 싶은 술'))
    : (at === 'likes' ? tr(`${n} you liked`, `좋아요한 술 ${n}개`) : totalOf(log)) + (byName ? ' · ' + tr('A–Z', '이름순') : '');
  const tasted = at === 'book' || at === 'likes', findable = !liking && (tasted ? n > 0 : at === 'reviews' ? reviews.items.length > 0 : wants.length > 0);
  const header = (
    <>
      {/* 검색 칸은 제목 자리에 겹쳐 들어온다. 제목은 자리를 지킨 채 흐려져 아래의 목록이 움직이지 않는다 */}
      <View style={{ minHeight: HEAD_H }}>
        <Hideable hidden={!!searching} out={140} back={260} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flexShrink: 1 }}>
            <T sb accessibilityRole="header" style={typography.title}>{liking ? tr('Pick favorites', '좋아요 고르기') : shelfName(at)}</T>
            <View accessibilityLiveRegion="polite"><Tone on={words}>{(say) => <T style={{ ...typography.sub, color: C.muted }}>{say}</T>}</Tone></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
            <FadePresence show={!liking && tasted && n > 1} duration={180}>
              <RoundBtn label={byName ? tr('Sort by newest', '최신순으로 보기') : tr('Sort by name', '이름순으로 보기')} on={byName} onPress={() => turn(() => setByName((v) => !v))}>{(on) => <SortIcon size={19} color={on ? C.night : C.text} />}</RoundBtn>
            </FadePresence>
            <FadePresence show={findable} duration={180}>
              <RoundBtn label={tr('Search log', '기록 검색')} onPress={() => setSearching('here')}>{() => <SearchIcon size={18} color={C.text} />}</RoundBtn>
            </FadePresence>
          </View>
        </Hideable>
        <Swap id={searching ? 'search' : null} enter={false} sink={0} out={160} style={[StyleSheet.absoluteFill, { justifyContent: 'center' }]}>
          <SearchBar value={query} onChange={setQuery} onCancel={stopSearch} />
        </Swap>
      </View>
      {at === 'reviews' && <View style={{ height: 6 }} />}
      {at === 'book' && counts.size > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} scrollsToTop={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ gap: 8, paddingTop: 18, paddingHorizontal: SIDE }}>
          {[null, ...CATS.filter((k) => counts.has(k))].map((k) => (
            <Chip key={k ?? 'all'} label={k ? `${BU.cats[k].ko} ${counts.get(k)}` : tr('All', '전체')} on={k === cat} color={k ? CAT_INK[k] : undefined} onPress={() => turn(() => setPick(k === cat ? null : k))} />
          ))}
        </ScrollView>
      )}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={items} keyExtractor={(x) => x.id} ListHeaderComponent={header} showsVerticalScrollIndicator={false} scrollsToTop={!covered}
        initialNumToRender={6} maxToRenderPerBatch={3} updateCellsBatchingPeriod={16} windowSize={5} // 기본값은 위아래로 열 화면씩 그려 둔다 — 기록이 많으면 무엇이 바뀔 때마다 수천 개의 뷰를 살피느라 스크롤이 끊긴다
        onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingTop: CLOSE_BAR_H - 4, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}
        renderItem={({ item, index }) => (
          <RowIn index={index} since={turned}>
            {'review' in item ? <ReviewRow r={item.review} onOpen={log.showReview} /> : (
              <View style={{ flexDirection: 'row', gap: GAP, marginTop: 16 }}>
                {item.cells.map((r) => <Shot key={r.id} r={r} w={cell.w} h={cell.h} liking={liking} now={likes[r.id]} onOpen={tasted ? log.show : log.showWant} onHeart={tasted ? log.like : undefined} />)}
              </View>
            )}
          </RowIn>
        )}
        ListEmptyComponent={
          q ? <Empty title={tr('No matches', '검색 결과가 없어요')} action={at === 'book' ? tr('Show all bottles', '모든 바틀 보기') : tr('Clear search', '검색 지우기')} onAction={showAll} />
            : at === 'reviews' ? <Waiting list={reviews} say={reviewErrorMessage}><Empty title={tr('No reviews yet', '아직 쓴 리뷰가 없어요')} text={tr('Open a bottle you’ve tasted and tell how it was', '마신 바틀을 열어 어떤 맛이었는지 남겨 보세요')} /></Waiting>
            : at === 'wants' ? <Waiting list={saved} say={collectionErrorMessage}><Empty title={tr('Nothing saved yet', '아직 관심에 담은 술이 없어요')} text={tr('Tap ☆ on a bottle you want to try', '마셔 보고 싶은 술을 열고 ☆을 눌러 보세요')} action={tr('Browse bottles', '바틀 둘러보기')} onAction={() => onTab('find')} /></Waiting>
            : at === 'likes' ? <Empty title={tr('No liked bottles yet', '아직 좋아요한 술이 없어요')} text={tr('Tap the heart on a bottle you’ve tasted', '마신 술 사진의 하트를 눌러 보세요')} action={records.length ? tr('See what I’ve tasted', '마신 술 보기') : undefined} onAction={() => onTab('atlas', 'book')} />
            : <Empty title={tr('No tastings yet', '아직 시음한 바틀이 없어요')} />
        }
        ListFooterComponent={at === 'reviews' && reviews.items.length ? <More list={reviews} say={reviewErrorMessage} /> : at === 'wants' && wants.length ? <More list={saved} say={collectionErrorMessage} /> : undefined} />
      <CloseBar label={back} onPress={leave} scrolled={bar.scrolled} />
    </View>
  );
}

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

// 사진 한 칸. 귀퉁이의 하트는 상세를 열지 않고 바로 누른다. 좋아요를 고르는 중(liking)에는 어디를 눌러도 하트다. 관심 바틀은 아직 마시지 않아 하트가 없다(onHeart 없음)
interface ShotProps { r: Mine; w: number; h: number; liking: boolean; now?: Like; onOpen: (id: string) => void; onHeart?: (id: string) => void }
const Shot = React.memo(function Shot({ r, w, h, liking, now, onOpen, onHeart }: ShotProps) {
  const name = displayName(r), like = now === 'like';
  return (
    <View style={{ width: w }}>
      <PressScale accessibilityRole={liking ? 'checkbox' : 'button'} accessibilityLabel={`${name}, ${r.meta}`} accessibilityState={liking ? { checked: like } : undefined} onPress={() => (liking && onHeart ? onHeart : onOpen)(r.id)}><Pic r={r} h={h} /></PressScale>
      {liking ? <View pointerEvents="none" style={{ position: 'absolute', top: 7, right: 7 }}><HeartMark on={like} /></View> : onHeart && (
        <Press accessibilityRole="button" accessibilityLabel={tr(`Like ${name}`, `${name} 좋아요`)} accessibilityState={{ selected: like }} onPress={() => onHeart(r.id)} scaleTo={0.86} style={{ position: 'absolute', top: 0, right: 0, padding: 7 }}><HeartMark on={like} /></Press>
      )}
    </View>
  );
}, (a, b) => a.r === b.r && a.w === b.w && a.liking === b.liking && a.now === b.now && !a.onHeart === !b.onHeart);

// 서버에서 받는 목록(관심·리뷰)의 아래쪽 — 오류와 더 보기
type Listed = Pick<Paged<unknown>, 'loaded' | 'error' | 'more' | 'loadMore' | 'retry'>;
function More({ list, say }: { list: Listed; say: (e: unknown) => string }) {
  if (list.error) return <Failed say={say(list.error)} onRetry={list.retry} />;
  return list.more ? <Btn kind="secondary" label={tr('Load more', '더 보기')} onPress={list.loadMore} style={{ alignSelf: 'flex-start', marginTop: 14 }} /> : null;
}
// 보여 줄 것이 없을 때 — 받지 못했으면 오류를, 받는 중이면 그렇다고(금방 오면 스치지 않게 조금 있다가), 정말 비었으면 children
function Waiting({ list, say, children }: { list: Listed; say: (e: unknown) => string; children: React.ReactNode }) {
  if (list.error) return <Failed say={say(list.error)} onRetry={list.retry} />;
  if (!list.loaded || list.more) return <Reveal dy={0} delay={180}><T style={{ fontSize: 13, color: C.muted, marginTop: 24 }}>{tr('Loading…', '불러오는 중…')}</T></Reveal>;
  return <>{children}</>;
}
