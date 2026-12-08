// 계정 탭 — 비로그인 폼 / 프로필 + 통계(CMYK) + 취향 프로필 + 획득 배지
// 통계·배지는 QuestsScreen의 computeQuestData(QDEF 달성 계산)와 동일 로직 공유
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BU, Cat, TastedRecord } from '../data/bottles';
import { C, ink, radius } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, CmykNumber, NewsRule, Overline, T, TableRow } from '../components/ui';
import StarField from '../components/StarField';
import { BadgeStarIcon } from '../components/Icons';
import { computeQuestData } from './QuestsScreen';
import { buildDemoRecords } from '../data/demo';
import { seedSampleEvents } from '../analytics/events';
import { topLabel } from '../analytics/taste';
import LoginScreen from './LoginScreen';
import SignUpScreen from './SignUpScreen';
import SocialNicknameScreen from './SocialNicknameScreen';
import { SavedBottles, ServerSummaryLine } from './AccountCollection';
import { isFavorite } from '../collection/favorites';
import { Lang, locale, setLang, tr, useLang } from '../i18n';

// 마젠타 틴트 배지 태그 (별 아이콘 포함)
function BadgeTag({ name }: { name: string }) {
  return (
    <View style={{ backgroundColor: C.accent2_100, borderRadius: radius, paddingHorizontal: 7, paddingVertical: 2.5, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <BadgeStarIcon size={10} color={C.accent2_800} />
      <T sb style={{ fontSize: 10.5, letterSpacing: 0.3, color: C.accent2_800 }}>{name}</T>
    </View>
  );
}

// 언어 설정 — 영어 / 한국어. 서버에서 받은 상품명·설명 등은 바뀌지 않는다.
function LanguageSetting() {
  const lang = useLang();
  const opts: { k: Lang; label: string }[] = [{ k: 'en', label: 'English' }, { k: 'ko', label: '한국어' }];
  return (
    <View style={{ marginTop: 30 }}>
      <NewsRule left={tr('Language', '언어')} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        {opts.map((o) => {
          const on = lang === o.k;
          return (
            <Pressable
              key={o.k}
              onPress={() => setLang(o.k)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [
                { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius, borderWidth: 1,
                  borderColor: on ? C.accent : C.neutral300, backgroundColor: on ? C.accent100 : C.card },
                pressed && { opacity: 0.7 },
              ]}
            >
              <T sb={on} style={{ fontSize: 13, color: on ? C.accent800 : ink(70) }}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
      <T style={{ fontSize: 10, color: ink(45), marginTop: 8, lineHeight: 15 }}>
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
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: ink(8) },
        pressed && { opacity: 0.6 },
      ]}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: BU.cats[r.cat].color }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb style={{ fontSize: 13 }} numberOfLines={1}>{isFavorite(r.id) && <T style={{ color: C.accent700 }}>★ </T>}{r.n}</T>
        <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>{meta}</T>
      </View>
      <T style={{ fontSize: 11, color: C.accent700 }}>{tr('View →', '보기 →')}</T>
    </Pressable>
  );
}

const TASTED_PREVIEW = 5; // "Bottles tasted"는 처음엔 최신 5개만 — 나머지는 "View all"로 펼침

export default function AccountScreen() {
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
  const badges = quests.filter((q) => q.done).map((q) => q.badge || q.t);
  const sortedTasted = useMemo(() => [...drunkArr].sort((a, b) => (b.at || 0) - (a.at || 0)), [drunkArr]);
  const visibleTasted = showAllTasted ? sortedTasted : sortedTasted.slice(0, TASTED_PREVIEW);

  const joined = prof ? new Date(prof.joined) : null;
  const joinedF = joined ? tr('Joined ', '가입일 ') + joined.toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  const profMeta = prof ? [prof.ghost ? tr('Demo ghost account', '데모 고스트 계정') : '', prof.email, joinedF].filter(Boolean).join(' · ') : '';
  const profName = prof ? (prof.ghost && prof.name === 'Ghost Explorer' ? tr('Ghost Explorer', '고스트 탐험가') : prof.name) : '';
  const profInitial = prof ? prof.name.trim()[0] || '?' : '';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: 64, paddingHorizontal: 22, paddingBottom: 116 }}
      keyboardShouldPersistTaps="handled"
    >
      <StarField seed={4} />
      <Overline>Bottle Universe</Overline>
      <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>{tr('Account', '계정')}</T>

      {!prof ? (
        // ── 비로그인 — 소셜 닉네임 설정 / Login / SignUp(이메일 전용) 화면 전환 ──
        st.socialNicknamePrompt ? <SocialNicknameScreen />
        : st.authView === 'signup' ? <SignUpScreen /> : <LoginScreen />
      ) : (
        // ── 로그인 ──
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20 }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: C.accent100, alignItems: 'center', justifyContent: 'center' }}>
              <T sb style={{ fontSize: 22, color: C.accent800 }}>{profInitial}</T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T sb style={{ fontSize: 19, lineHeight: 22.8 }}>{profName}</T>
              <T style={{ fontSize: 11, color: ink(55), marginTop: 3 }}>{profMeta}</T>
            </View>
          </View>

          {/* 통계 3열 — CMYK 판 어긋남 숫자 (카드 + 구분선) */}
          <View style={{ flexDirection: 'row', marginTop: 24, borderWidth: 1, borderColor: C.neutral200, borderRadius: radius, backgroundColor: C.card, paddingVertical: 16 }}>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <CmykNumber value={drunkArr.length} size={26} />
              <T style={{ fontSize: 10.5, color: ink(55), marginTop: 6 }}>{tr('Bottles tasted', '시음한 바틀')}</T>
            </View>
            <View style={{ width: 1, backgroundColor: C.neutral200 }} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <CmykNumber value={drunkCtry.length} size={26} />
              <T style={{ fontSize: 10.5, color: ink(55), marginTop: 6 }}>{tr('Countries', '국가')}</T>
            </View>
            <View style={{ width: 1, backgroundColor: C.neutral200 }} />
            <View style={{ flex: 1, alignItems: 'center' }}>
              <CmykNumber value={questDone} size={26} />
              <T style={{ fontSize: 10.5, color: ink(55), marginTop: 6 }}>{tr('Badges', '배지')}</T>
            </View>
          </View>
          {/* 서버 보관함 요약 — 로그인 계정만 */}
          <ServerSummaryLine />

          {/* 취향 프로필 — 시음 기록 기반 */}
          <View style={{ marginTop: 30 }}>
            <NewsRule left={tr('Taste profile — from your tastings', '취향 프로필 — 내 시음 기록 기준')} />
          </View>
          {tasteRows.length ? (
            <View style={{ marginTop: 2 }}>
              {tasteRows.map((row) => (
                <TableRow key={row.k} k={row.k} v={row.v} />
              ))}
            </View>
          ) : (
            <T style={{ fontSize: 11.5, lineHeight: 17, color: ink(55), marginTop: 10 }}>
              {tr('No tastings yet — scan and register your first bottle to see your taste analyzed', '아직 시음 기록이 없어요 — 첫 바틀을 스캔해 등록하면 취향을 분석해 드려요')}
            </T>
          )}

          {/* 획득 배지 */}
          <View style={{ marginTop: 30 }}>
            <NewsRule left={tr('Badges earned', '획득한 배지')} />
          </View>
          {badges.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
              {badges.map((name) => (
                <BadgeTag key={name} name={name} />
              ))}
            </View>
          ) : (
            <T style={{ fontSize: 11.5, color: ink(55), marginTop: 8 }}>{tr('None yet — start a challenge in the Quests tab', '아직 없어요 — 도전과제 탭에서 도전을 시작해 보세요')}</T>
          )}

          {/* 시음한 술 — 최신순, 탭하면 상세 */}
          <View style={{ marginTop: 30 }}>
            <NewsRule left={tr('Bottles tasted', '시음한 바틀')} right={drunkArr.length ? drunkArr.length + '' : undefined} />
          </View>
          {drunkArr.length ? (
            <View style={{ marginTop: 2 }}>
              {visibleTasted.map((r) => (
                <TastedRow key={r.id} r={r} onPress={() => goBottle(r.id)} />
              ))}
              {sortedTasted.length > TASTED_PREVIEW && (
                <Btn
                  kind="ghost"
                  label={showAllTasted ? tr('Show less', '접기') : tr(`View all ${sortedTasted.length}`, `${sortedTasted.length}개 모두 보기`)}
                  onPress={() => setShowAllTasted((v) => !v)}
                  style={{ marginTop: 8, alignSelf: 'flex-start', marginLeft: -5 }}
                  textStyle={{ fontSize: 12 }}
                />
              )}
            </View>
          ) : (
            <T style={{ fontSize: 11.5, color: ink(55), marginTop: 8 }}>{tr('None yet — register your first bottle from Scan or the atlas', '아직 없어요 — 스캔이나 도감에서 첫 바틀을 등록해 보세요')}</T>
          )}

          {/* 관심 바틀 — 서버 보관함(로그인 계정만) */}
          <SavedBottles />

          {/* 내 취향 — U1 취향 리포트 / U2 추천 */}
          <View style={{ marginTop: 30 }}>
            <NewsRule left={tr('My taste', '내 취향')} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
            <Btn kind="secondary" label={tr('Taste report', '취향 리포트')} onPress={() => set({ page: 'report' })} textStyle={{ fontSize: 12.5 }} />
            <Btn kind="secondary" label={tr('Recommended', '추천')} onPress={() => set({ page: 'reco' })} textStyle={{ fontSize: 12.5 }} />
            {!prof.ghost && (
              <>
                <Btn kind="secondary" label={tr('My reviews', '내 리뷰')} onPress={() => set({ page: 'myreviews' })} textStyle={{ fontSize: 12.5 }} />
                <Btn kind="secondary" label={tr('Scan history', '스캔 기록')} onPress={() => set({ page: 'scans' })} textStyle={{ fontSize: 12.5 }} />
              </>
            )}
          </View>

          {/* 관리자·분석가 — 인사이트 콘솔 진입 (MVP: 데모 노출. Phase 2에서 RBAC 게이트) */}
          <View style={{ marginTop: 30 }}>
            <NewsRule left={tr('Admin · analyst', '관리자 · 분석가')} />
          </View>
          <Btn
            kind="secondary"
            label={tr('Open insights console', '인사이트 콘솔 열기')}
            onPress={() => set({ page: 'insights' })}
            style={{ marginTop: 12, alignSelf: 'flex-start' }}
            textStyle={{ fontSize: 12.5 }}
          />
          <T style={{ fontSize: 10, color: ink(45), marginTop: 8, lineHeight: 15 }}>
            {tr('Insights from aggregate data · no personal identification (k-anonymous)', '집계 데이터 기반 인사이트 · 개인 식별 없음 (k-익명성)')}
          </T>

          {/* PPT 시연용 — 실데이터 주종별 10개(총 ~40종, 7개국) 시음 등록 + 인사이트 데모 이벤트 */}
          <Btn
            kind="secondary"
            label={demoState === 'loading' ? tr('Loading demo…', '데모 불러오는 중…') : typeof demoState === 'number' ? tr(`Demo loaded · ${demoState} bottles`, `데모 불러옴 · ${demoState}개 바틀`) : demoState === 'failed' ? tr('Couldn’t load demo — try again', '데모를 불러오지 못했어요 — 다시 시도') : tr('Load demo tastings (PPT)', '데모 시음 기록 불러오기 (PPT)')}
            onPress={loadDemo}
            disabled={demoState === 'loading' || typeof demoState === 'number'}
            style={{ marginTop: 10, alignSelf: 'flex-start' }}
            textStyle={{ fontSize: 12.5 }}
          />
          <T style={{ fontSize: 10, color: ink(45), marginTop: 6, lineHeight: 15 }}>
            {tr('Registers 10 real bottles per category (whisky · wine · beer · sake, 22 countries) for the demo', '시연용으로 주종별 실제 바틀 10개씩 등록해요 (위스키 · 와인 · 맥주 · 사케, 22개국)')}
          </T>

          <Btn
            kind="ghost"
            label={prof.ghost ? tr('Switch account', '계정 전환') : tr('Log out', '로그아웃')}
            onPress={logout}
            style={{ marginTop: 30, marginLeft: -5, alignSelf: 'flex-start' }}
            textStyle={{ fontSize: 12 }}
          />
        </View>
      )}

      {/* 언어 설정 — 로그인 여부와 무관하게 항상 */}
      <LanguageSetting />
    </ScrollView>
  );
}
