import { useAtlasInsets } from '../theme/useAtlasInsets';
// 계정 탭 — 비로그인(고스트 포함) 안내 카드 하나(로그인은 별도 화면) / 로그인 시 프로필 + 통계(CMYK) + 취향 프로필 + 획득 배지
// 통계·배지는 QuestsScreen의 computeQuestData(QDEF 달성 계산)와 동일 로직 공유
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BU, Cat, TastedRecord } from '../data/bottles';
import { C, CAT_INK, ink, shadow } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Card, Divider, Overline, SectionHeader, StatNumber, T } from '../components/ui';
import { PressScale, Reveal } from '../components/Motion';
import { ChevronIcon, QuestIcon } from '../components/Icons';
import { computeQuestData } from './QuestsScreen';
import { buildDemoRecords } from '../data/demo';
import { seedSampleEvents } from '../analytics/events';
import { topLabel } from '../analytics/taste';
import { isSignedIn, openAuthPatch } from '../state/authNav';
import { SavedBottles, ServerSummaryLine } from './AccountCollection';
import { isFavorite } from '../collection/favorites';
import { Lang, locale, setLang, tr, useLang } from '../i18n';

// ── 그룹 목록 한 줄 — 아이콘 · 제목/설명 · 오른쪽 값 또는 화살표 ──
function ListRow({ icon, title, sub, right, onPress, tone, disabled }: {
  icon?: React.ReactNode; title: string; sub?: string; right?: React.ReactNode; onPress?: () => void; tone?: 'danger'; disabled?: boolean;
}) {
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 13, paddingHorizontal: 16, minHeight: 54,
      backgroundColor: pressed ? ink(6) : 'transparent', opacity: disabled ? 0.5 : 1 }}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb={!tone} numberOfLines={1} style={{ fontSize: 15, color: tone === 'danger' ? C.accent2_700 : C.text }}>{title}</T>
        {!!sub && <T numberOfLines={2} style={{ fontSize: 12, lineHeight: 17, color: C.muted, marginTop: 2 }}>{sub}</T>}
      </View>
      {right}
      {onPress && !tone && <ChevronIcon size={13} color={ink(45)} />}
    </View>
  );
  if (!onPress || disabled) return body(false);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

function RowIcon({ ic, color = C.accent800, bg = C.accent100 }: { ic: string; color?: string; bg?: string }) {
  return (
    <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <QuestIcon ic={ic} size={17} color={color} />
    </View>
  );
}

// 언어 — 세그먼트 컨트롤. 서버에서 받은 상품명·설명 등은 바뀌지 않는다.
function LanguageRow() {
  const lang = useLang();
  const opts: { k: Lang; label: string }[] = [{ k: 'en', label: 'English' }, { k: 'ko', label: '한국어' }];
  return (
    <View style={{ paddingVertical: 12, paddingHorizontal: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
        <RowIcon ic="globe" />
        <T sb style={{ flex: 1, fontSize: 15 }}>{tr('Language', '언어')}</T>
        <View style={{ flexDirection: 'row', padding: 3, borderRadius: 14, backgroundColor: ink(8) }}>
          {opts.map((o) => {
            const on = lang === o.k;
            return (
              <Pressable key={o.k} onPress={() => setLang(o.k)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 11, backgroundColor: on ? C.accent : 'transparent' }}>
                <T sb style={{ fontSize: 12.5, color: on ? C.night : ink(75) }}>{o.label}</T>
              </Pressable>
            );
          })}
        </View>
      </View>
      <T style={{ fontSize: 11, color: ink(45), lineHeight: 15, marginLeft: 45 }}>
        {tr('Product names, descriptions and reviews from the server stay as they are.', '서버에서 받은 상품명·설명·리뷰는 원문 그대로 보여요.')}
      </T>
    </View>
  );
}

// 시음한 술 한 줄 — 탭하면 상세로
function TastedRow({ r, onPress }: { r: TastedRecord; onPress: () => void }) {
  const clKo = BU.clusters[r.cl]?.ko || r.cl;
  const d = r.at ? new Date(r.at) : null;
  const dateStr = d ? d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate() : '';
  const meta = [BU.cats[r.cat].ko, clKo, dateStr].filter(Boolean).join(' · ');
  return (
    <ListRow
      onPress={onPress}
      title={(isFavorite(r.id) ? '★ ' : '') + r.n}
      sub={meta}
      icon={<View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: ink(6) }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: BU.cats[r.cat].color, shadowColor: BU.cats[r.cat].color, shadowOpacity: 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }} />
      </View>}
    />
  );
}

// 주종 비율 막대 — 시음 기록의 주종 분포
function CategoryBar({ catCnt, total }: { catCnt: Partial<Record<Cat, number>>; total: number }) {
  const cats = (Object.keys(CAT_INK) as Cat[]).filter((c) => catCnt[c]);
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14 }}>
      <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 }}>
        {cats.map((c) => <View key={c} style={{ flex: catCnt[c] || 0, backgroundColor: CAT_INK[c as keyof typeof CAT_INK] }} />)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6, marginTop: 11 }}>
        {cats.map((c) => (
          <View key={c} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: CAT_INK[c as keyof typeof CAT_INK] }} />
            <T style={{ fontSize: 12, color: ink(75) }}>{BU.cats[c].ko}</T>
            <T style={{ fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] }}>{Math.round(((catCnt[c] || 0) / total) * 100) + '%'}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <StatNumber value={value} size={24} />
      <T style={{ fontSize: 11.5, color: C.muted, marginTop: 4 }}>{label}</T>
    </View>
  );
}

const TASTED_PREVIEW = 5; // 처음엔 최신 5개만 — 나머지는 "모두 보기"로 펼침

export default function AccountScreen() {
  const insets = useAtlasInsets();
  const { st, set, logout, goBottle, markTasted } = useBU();
  // PPT 시연용 데모 시음 데이터 로드 상태 — null=미실행, 'loading', 숫자=등록 개수
  const [demoState, setDemoState] = useState<null | 'loading' | 'failed' | number>(null); // failed = 불러오기 실패(다시 누를 수 있음)
  const [showAllTasted, setShowAllTasted] = useState(false);
  const loadDemo = async () => {
    if (demoState === 'loading') return;
    setDemoState('loading');
    try {
      const recs = await buildDemoRecords();
      if (!recs.length) throw new Error('no demo records');
      recs.forEach(markTasted); // 실데이터 레코드 등록 → 별자리·지구본·과제·리포트 즉시 채워짐
      seedSampleEvents(); // 인사이트 콘솔 데모 이벤트(퍼널·KPI)도 함께
      setDemoState(recs.length);
    } catch {
      setDemoState('failed'); // "Loading demo…" 에 멈추지 않게 — 다시 누를 수 있다
    }
  };
  // st.dataVersion — BU.drunk 변경(스캔 등록) 시 재계산 트리거
  const lang = useLang(); // 배지 이름이 언어에 따라 달라 다시 계산
  const qd = useMemo(() => computeQuestData(st.registered), [st.registered, st.dataVersion, lang]);
  const { drunkArr, ctryKeys, drunkCtry, catCnt, clCnt, quests, questDone } = qd;
  const prof = st.profile;
  const signedIn = isSignedIn(prof); // 고스트(데모)는 로그인 안 된 상태로 본다

  // 취향 프로필 — 시음 기록 파생
  const withAbv = drunkArr.filter((b) => b.abv != null);
  const avgAbv = withAbv.length ? (withAbv.reduce((s, b) => s + (b.abv as number), 0) / withAbv.length).toFixed(1) + '%' : '—';
  const tasteRows = drunkArr.length
    ? [
        // 동점이면 한쪽만 고르지 않고 동점으로 표시 — 취향 리포트와 같은 규칙(analytics/taste.ts topLabel)
        { k: tr('Top category', '가장 많은 주종'), v: topLabel(catCnt, (c) => (BU.cats[c as Cat] ? BU.cats[c as Cat].ko : c), true) },
        { k: tr('Top flavor family', '가장 많은 향미 계열'), v: topLabel(clCnt, (cl) => (BU.clusters[cl] ? BU.clusters[cl].ko : cl)) },
        { k: tr('Avg. ABV', '평균 도수'), v: avgAbv },
        { k: tr('Countries', '국가'), v: tr(drunkCtry.length + ' / ' + ctryKeys.length + ' registered', '등록된 ' + ctryKeys.length + '개국 중 ' + drunkCtry.length + '개국') },
      ]
    : [];
  const earned = quests.filter((q) => q.done);
  const sortedTasted = useMemo(() => [...drunkArr].sort((a, b) => (b.at || 0) - (a.at || 0)), [drunkArr]);
  const visibleTasted = showAllTasted ? sortedTasted : sortedTasted.slice(0, TASTED_PREVIEW);

  const joined = prof ? new Date(prof.joined) : null;
  const joinedF = joined ? tr('Joined ', '가입일 ') + joined.toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  const profName = prof ? (prof.ghost && prof.name === 'Ghost Explorer' ? tr('Ghost Explorer', '고스트 탐험가') : prof.name) : '';
  const profInitial = prof ? prof.name.trim()[0] || '?' : '';
  const demoLabel = demoState === 'loading' ? tr('Loading demo…', '데모 불러오는 중…')
    : typeof demoState === 'number' ? tr(`Demo loaded · ${demoState} bottles`, `데모 불러옴 · ${demoState}개 바틀`)
    : demoState === 'failed' ? tr('Couldn’t load demo — try again', '데모를 불러오지 못했어요 — 다시 시도')
    : tr('Load demo tastings', '데모 시음 기록 불러오기');

  const openAuth = () => set(openAuthPatch);
  const settings = (
    <Card>
      <LanguageRow />
      {prof && (
        <>
          <Divider inset={61} />
          <ListRow icon={<RowIcon ic="gauge" />} title={tr('Insights console', '인사이트 콘솔')}
            sub={tr('Aggregate data · no personal identification', '집계 데이터 기반 · 개인 식별 없음 (k-익명성)')} onPress={() => set({ page: 'insights' })} />
          <Divider inset={61} />
          <ListRow icon={<RowIcon ic="plates" />} title={demoLabel}
            sub={tr('Registers 10 real bottles per category for the demo (PPT)', '시연용으로 주종별 실제 바틀 10개씩 등록해요 (PPT)')}
            onPress={loadDemo} disabled={demoState === 'loading' || typeof demoState === 'number'} />
          {signedIn && (
            <>
              <Divider inset={16} />
              <ListRow tone="danger" title={tr('Log out', '로그아웃')} onPress={logout} />
            </>
          )}
        </>
      )}
    </Card>
  );

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: insets.headerTop, paddingHorizontal: 22, paddingBottom: 130 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Overline>Bottle Universe</Overline>
        <T sb style={{ fontSize: 28, letterSpacing: -0.6, marginTop: 4, marginBottom: 3 }}>{tr('Account', '계정')}</T>
      </Reveal>

      {/* ── 비로그인(고스트 포함) — 로그인 진입점은 이 카드 하나. 로그인은 별도 화면(AuthScreen)에서 ── */}
      {!signedIn && (
        <Reveal index={1}>
          <Card pad={20} style={{ marginTop: 20 }}>
            <T sb style={{ fontSize: 18, letterSpacing: -0.3 }}>{tr('You’re not logged in', '로그인하지 않았어요')}</T>
            <T style={{ fontSize: 13.5, lineHeight: 20, color: C.muted, marginTop: 6 }}>
              {tr('Log in to keep your tastings, badges, and taste profile in your account.', '로그인하면 시음 기록·배지·취향 프로필을 내 계정에 저장하고 여러 기기에서 이어 볼 수 있어요.')}
            </T>
            <Btn block label={tr('Log in', '로그인하기')} onPress={openAuth} style={{ marginTop: 16 }} />
          </Card>
        </Reveal>
      )}
      {prof && (
        <View>
          {/* 프로필 + 통계 — 로그인 계정만 (고스트는 위 안내 카드) */}
          {signedIn && <Reveal index={1}>
            <Card pad={18} style={{ marginTop: 20 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <LinearGradient colors={['#fff4e6', '#f1b194']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={[{ width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#f1b194', shadowOpacity: 0.35, shadowRadius: 12 }]}>
                  <T sb style={{ fontSize: 24, color: C.night }}>{profInitial}</T>
                </LinearGradient>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T sb numberOfLines={1} style={{ fontSize: 20, letterSpacing: -0.3, flexShrink: 1 }}>{profName}</T>
                    {prof.ghost && (
                      <View style={{ paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 10, backgroundColor: C.accent2_100 }}>
                        <T sb style={{ fontSize: 10.5, color: C.accent2_800 }}>{tr('Demo', '데모')}</T>
                      </View>
                    )}
                  </View>
                  {!!prof.email && <T numberOfLines={1} style={{ fontSize: 12.5, color: C.muted, marginTop: 3 }}>{prof.email}</T>}
                  <T style={{ fontSize: 11.5, color: ink(45), marginTop: 2 }}>{joinedF}</T>
                </View>
              </View>
              <View style={{ height: 1, backgroundColor: ink(10), marginTop: 18, marginBottom: 16 }} />
              <View style={{ flexDirection: 'row' }}>
                <Stat value={drunkArr.length} label={tr('Tasted', '시음')} />
                <View style={{ width: 1, backgroundColor: ink(10) }} />
                <Stat value={drunkCtry.length} label={tr('Countries', '국가')} />
                <View style={{ width: 1, backgroundColor: ink(10) }} />
                <Stat value={questDone} label={tr('Badges', '배지')} />
              </View>
            </Card>
            {/* 서버 보관함 요약 — 로그인 계정만 */}
            <ServerSummaryLine />
          </Reveal>}

          {/* 내 취향 바로가기 */}
          <Reveal index={2}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
              {[
                { ic: 'flask', t: tr('Taste report', '취향 리포트'), s: tr('What you love', '내 취향 분석'), go: () => set({ page: 'report' }) },
                { ic: 'wine', t: tr('For you', '추천'), s: tr('Bottles to try next', '다음에 마실 바틀'), go: () => set({ page: 'reco' }) },
                ...(!prof.ghost ? [
                  { ic: 'news', t: tr('My reviews', '내 리뷰'), s: tr('Notes you wrote', '내가 쓴 노트'), go: () => set({ page: 'myreviews' }) },
                  { ic: 'scan', t: tr('Scan history', '스캔 기록'), s: tr('Labels you scanned', '스캔한 라벨'), go: () => set({ page: 'scans' }) },
                ] : []),
              ].map((a) => (
                <View key={a.t} style={{ flexBasis: '46%', flexGrow: 1 }}>
                  <PressScale onPress={a.go} accessibilityRole="button" accessibilityLabel={a.t}
                    style={{ backgroundColor: C.card, borderRadius: 20, padding: 15, gap: 12 }}>
                    <RowIcon ic={a.ic} />
                    <View>
                      <T sb style={{ fontSize: 15 }}>{a.t}</T>
                      <T style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{a.s}</T>
                    </View>
                  </PressScale>
                </View>
              ))}
            </View>
          </Reveal>

          {/* 취향 프로필 */}
          <Reveal index={3}>
            <SectionHeader title={tr('Taste profile', '취향 프로필')} right={drunkArr.length ? tr('from your tastings', '내 시음 기록 기준') : undefined} />
            {tasteRows.length ? (
              <Card>
                <CategoryBar catCnt={catCnt} total={drunkArr.length} />
                {tasteRows.map((row) => (
                  <View key={row.k}>
                    <Divider />
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 13, paddingHorizontal: 16 }}>
                      <T style={{ fontSize: 14, color: C.muted }}>{row.k}</T>
                      <T sb style={{ fontSize: 14, textAlign: 'right', flexShrink: 1 }}>{row.v}</T>
                    </View>
                  </View>
                ))}
              </Card>
            ) : (
              <Card pad={18}>
                <T style={{ fontSize: 13.5, lineHeight: 20, color: C.muted }}>
                  {tr('No tastings yet — scan and register your first bottle to see your taste analyzed', '아직 시음 기록이 없어요 — 첫 바틀을 스캔해 등록하면 취향을 분석해 드려요')}
                </T>
              </Card>
            )}
          </Reveal>

          {/* 획득 배지 */}
          <Reveal index={4}>
            <SectionHeader title={tr('Badges', '배지')} right={tr('All quests', '모든 과제') + ' ›'} onRight={() => set({ tab: 'quests' })} />
            {earned.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -22 }} contentContainerStyle={{ paddingHorizontal: 22, gap: 10 }}>
                {earned.map((q) => (
                  <View key={q.ic} style={{ width: 92, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6, borderRadius: 20, backgroundColor: C.card }}>
                    <View style={[{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#ffd9a8', shadowOpacity: 0.45, shadowRadius: 12 }]}>
                      <QuestIcon ic={q.ic} size={21} color={C.night} />
                    </View>
                    <T sb numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 15, textAlign: 'center', marginTop: 9 }}>{q.badge || q.t}</T>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <Card pad={18}>
                <T style={{ fontSize: 13.5, color: C.muted }}>{tr('None yet — start a challenge in the Quests tab', '아직 없어요 — 도전과제 탭에서 도전을 시작해 보세요')}</T>
              </Card>
            )}
          </Reveal>

          {/* 시음한 술 — 최신순, 탭하면 상세 */}
          <Reveal index={5}>
            <SectionHeader title={tr('Recently tasted', '최근 시음')} right={drunkArr.length ? tr(`${drunkArr.length} total`, `총 ${drunkArr.length}개`) : undefined} />
            {drunkArr.length ? (
              <Card>
                {visibleTasted.map((r, i) => (
                  <View key={r.id}>
                    {i > 0 && <Divider inset={61} />}
                    <TastedRow r={r} onPress={() => goBottle(r.id)} />
                  </View>
                ))}
                {sortedTasted.length > TASTED_PREVIEW && (
                  <>
                    <Divider inset={0} />
                    <Pressable onPress={() => setShowAllTasted((v) => !v)} accessibilityRole="button">
                      {({ pressed }) => (
                        <T sb style={{ fontSize: 13.5, textAlign: 'center', paddingVertical: 14, color: C.accent700, opacity: pressed ? 0.6 : 1 }}>
                          {showAllTasted ? tr('Show less', '접기') : tr(`View all ${sortedTasted.length}`, `${sortedTasted.length}개 모두 보기`)}
                        </T>
                      )}
                    </Pressable>
                  </>
                )}
              </Card>
            ) : (
              <Card pad={18}>
                <T style={{ fontSize: 13.5, color: C.muted }}>{tr('None yet — register your first bottle from Scan or the atlas', '아직 없어요 — 스캔이나 도감에서 첫 바틀을 등록해 보세요')}</T>
              </Card>
            )}
          </Reveal>

          {/* 관심 바틀 — 서버 보관함(로그인 계정만) */}
          <SavedBottles />
        </View>
      )}

      {/* 설정 — 언어는 로그인 여부와 무관하게 항상 */}
      <Reveal index={6}>
        <SectionHeader title={tr('Settings', '설정')} />
        {settings}
      </Reveal>
    </ScrollView>
  );
}
