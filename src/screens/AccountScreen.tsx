import { useAtlasInsets } from '../theme/useAtlasInsets';
// 나 탭 — 프로필(로그인 안내) + 통계, 내 활동 바로가기, 내 취향 요약, 배지, 관심 바틀.
// 앱 설정(언어·로그아웃·데모·관리 도구)은 머리의 톱니 버튼으로 여는 설정 화면(SettingsScreen)에 있다.
// 시음 목록은 도감 탭이 맡아서 여기서는 개수와 바로가기만 둔다.
// 통계·배지는 QuestsScreen의 computeQuestData(QDEF 달성 계산)와 같은 로직을 공유한다.
import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BU, Cat } from '../data/bottles';
import { C, CAT_INK, ink, shadow } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Card, Divider, Overline, SectionHeader, StatNumber, T } from '../components/ui';
import { Reveal } from '../components/Motion';
import { QuestIcon, SettingsIcon } from '../components/Icons';
import { ListRow, RowIcon } from '../components/ListRow';
import { computeQuestData } from './QuestsScreen';
import { topLabel } from '../analytics/taste';
import { isSignedIn, openAuthPatch } from '../state/authNav';
import { SavedBottles, ServerSummaryLine } from './AccountCollection';
import { UnconfirmedDeletionBanner } from '../components/UnconfirmedDeletionBanner';
import { openPrivacyPolicy, openSupportPage } from '../legal/privacy';
import * as auth from '../auth';
import { locale, tr, useLang } from '../i18n';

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

// 통계 한 칸 — 누르면 해당 화면(도감·지구본·과제)으로 이동
function Stat({ value, label, onPress }: { value: number; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label} ${value}`} style={{ flex: 1 }}>
      {({ pressed }) => (
        <View style={{ alignItems: 'center', paddingVertical: 4, opacity: pressed ? 0.6 : 1 }}>
          <StatNumber value={value} size={24} />
          <T style={{ fontSize: 11.5, color: C.muted, marginTop: 4 }}>{label}</T>
        </View>
      )}
    </Pressable>
  );
}

export default function AccountScreen() {
  const insets = useAtlasInsets();
  const { st, set, deleteAccount, discardLocalAccountData } = useBU();
  const [deleting, setDeleting] = useState(false);
  // st.dataVersion — BU.drunk 변경(스캔 등록) 시 재계산 트리거
  const lang = useLang(); // 배지 이름이 언어에 따라 달라 다시 계산
  const qd = useMemo(() => computeQuestData(st.registered), [st.registered, st.dataVersion, lang]);
  const { drunkArr, ctryKeys, drunkCtry, catCnt, clCnt, quests, questDone } = qd;
  const prof = st.profile;
  const signedIn = isSignedIn(prof); // 고스트(데모)는 로그인 안 된 상태로 본다

  // 취향 요약 — 시음 기록 파생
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

  const joined = prof ? new Date(prof.joined) : null;
  const joinedF = joined ? tr('Joined ', '가입일 ') + joined.toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  const profInitial = prof ? prof.name.trim()[0] || '?' : '';

  const toAtlas = () => set({ tab: 'atlas', atlasView: 'mine' });
  const toGlobe = () => set({ tab: 'universe', uniMode: 'globe', sel: null, focus: null, filterOn: false, searchOn: false });
  const toQuests = () => set({ tab: 'quests' });

  const runDelete = async (target: auth.DeleteAccountTarget) => {
    if (deleting) return;
    setDeleting(true);
    let err: unknown = null;
    try {
      await deleteAccount(target);
    } catch (e) {
      err = e;
    } finally {
      setDeleting(false);
    }
    if (!err) return;
    const msg = auth.errorMessage(err);
    const action = auth.deleteAccountErrorAction(err);
    const title = tr('Couldn’t delete account', '회원 탈퇴에 실패했어요');
    if (Platform.OS === 'web') {
      if (action === 'retry') {
        if (window.confirm(`${title}\n\n${msg}\n\n${tr('Try again now?', '지금 다시 시도할까요?')}`)) void runDelete(target);
      } else if (action === 'support') {
        if (window.confirm(`${title}\n\n${msg}\n\n${tr('Open support page?', '고객센터 페이지를 열까요?')}`)) void openSupportPage();
      } else if (action === 'unconfirmed') {
        if (window.confirm(`${title}\n\n${msg}\n\n${tr('Clear data on this device now?', '이 기기의 데이터만 지금 지울까요?')}`)) {
          void discardLocalAccountData(target);
        }
      } else {
        window.alert(msg);
      }
      return;
    }
    if (action === 'retry') {
      Alert.alert(title, msg, [
        { text: tr('Cancel', '취소'), style: 'cancel' },
        { text: tr('Try again', '다시 시도'), onPress: () => { void runDelete(target); } },
      ]);
    } else if (action === 'support') {
      Alert.alert(title, msg, [
        { text: tr('Close', '닫기'), style: 'cancel' },
        { text: tr('Contact support', '고객센터 문의'), onPress: () => { void openSupportPage(); } },
      ]);
    } else if (action === 'unconfirmed') {
      Alert.alert(title, msg, [
        { text: tr('Keep & sign in later', '보관하고 나중에 확인'), style: 'cancel' },
        { text: tr('Clear device data', '기기 데이터 삭제'), style: 'destructive', onPress: () => { void discardLocalAccountData(target); } },
      ]);
    } else {
      Alert.alert(title, msg);
    }
  };
  const confirmDelete = () => {
    if (deleting) return;
    const snap = auth.getSessionSnapshot();
    // 화면 계정(prof.sub)과 현재 활성 세션(snap.userId)이 일치하지 않으면 탈퇴 확인을 열지 않는다.
    if (!snap || !prof?.sub || snap.userId !== prof.sub) {
      const msg = auth.errorMessage(new auth.AuthError('session_changed'));
      if (Platform.OS === 'web') window.alert(msg);
      else Alert.alert(tr('Couldn’t delete account', '회원 탈퇴에 실패했어요'), msg);
      return;
    }
    const target: auth.DeleteAccountTarget = { userId: snap.userId, epoch: snap.epoch };
    const title = tr('Delete account?', '회원 탈퇴할까요?');
    const body = tr(
      'This permanently deletes your account, tasting records, reviews, and scan history. This action cannot be undone.',
      '계정과 시음 기록, 리뷰, 스캔 기록이 모두 영구 삭제되며 되돌릴 수 없어요.',
    );
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n\n${body}`)) void runDelete(target);
      return;
    }
    Alert.alert(title, body, [
      { text: tr('Cancel', '취소'), style: 'cancel' },
      { text: tr('Delete account', '회원 탈퇴'), style: 'destructive', onPress: () => { void runDelete(target); } },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: insets.headerTop, paddingHorizontal: 22, paddingBottom: 130 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {st.unconfirmedDeletionUserId && (
        <View style={{ marginBottom: 16 }}>
          <UnconfirmedDeletionBanner onSignInToCheck={() => set(openAuthPatch)} />
        </View>
      )}
      <Reveal index={0}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flexShrink: 1 }}>
            <Overline>Bottle Universe</Overline>
            <T sb style={{ fontSize: 28, letterSpacing: -0.6, marginTop: 4, marginBottom: 3 }}>{tr('Me', '나')}</T>
          </View>
          <Pressable onPress={() => set({ page: 'settings' })} hitSlop={6}
            accessibilityRole="button" accessibilityLabel={tr('Settings', '설정')}
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, marginRight: insets.headerRight, marginBottom: 2,
              alignItems: 'center', justifyContent: 'center', backgroundColor: C.elevated, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
            <SettingsIcon size={20} color={C.text} />
          </Pressable>
        </View>
      </Reveal>

      {/* 프로필 — 로그인 계정은 이름·이메일, 아니면 로그인 안내(로그인 진입점은 이 카드 하나). 아래 통계는 공통 */}
      <Reveal index={1}>
        <Card pad={18} style={{ marginTop: 20 }}>
          {signedIn && prof ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <LinearGradient colors={['#fff4e6', '#f1b194']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={[{ width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#f1b194', shadowOpacity: 0.35, shadowRadius: 12 }]}>
                <T sb style={{ fontSize: 24, color: C.night }}>{profInitial}</T>
              </LinearGradient>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T sb numberOfLines={1} style={{ fontSize: 20, letterSpacing: -0.3 }}>{prof.name}</T>
                {!!prof.email && <T numberOfLines={1} style={{ fontSize: 12.5, color: C.muted, marginTop: 3 }}>{prof.email}</T>}
                <T style={{ fontSize: 11.5, color: ink(45), marginTop: 2 }}>{joinedF}</T>
              </View>
            </View>
          ) : (
            <View>
              <T sb style={{ fontSize: 18, letterSpacing: -0.3 }}>{tr('You’re not logged in', '로그인하지 않았어요')}</T>
              <T style={{ fontSize: 13.5, lineHeight: 20, color: C.muted, marginTop: 6 }}>
                {tr('Log in to keep your tastings, badges, and taste profile in your account.', '로그인하면 시음 기록·배지·취향 프로필을 내 계정에 저장하고 여러 기기에서 이어 볼 수 있어요.')}
              </T>
              <Btn block label={tr('Log in', '로그인하기')} onPress={() => set(openAuthPatch)} style={{ marginTop: 16 }} />
            </View>
          )}
          <View style={{ height: 1, backgroundColor: ink(10), marginTop: 18, marginBottom: 12 }} />
          <View style={{ flexDirection: 'row' }}>
            <Stat value={drunkArr.length} label={tr('Tasted', '시음')} onPress={toAtlas} />
            <View style={{ width: 1, backgroundColor: ink(10) }} />
            <Stat value={drunkCtry.length} label={tr('Countries', '국가')} onPress={toGlobe} />
            <View style={{ width: 1, backgroundColor: ink(10) }} />
            <Stat value={questDone} label={tr('Badges', '배지')} onPress={toQuests} />
          </View>
        </Card>
        {/* 서버 보관함 요약 — 로그인 계정만 */}
        <ServerSummaryLine />
      </Reveal>

      {/* 내 활동 — 내가 남긴 기록으로 가는 바로가기. 리뷰·스캔 기록은 서버 계정에 있어 로그인 계정만 */}
      <Reveal index={2}>
        <SectionHeader title={tr('My activity', '내 활동')} />
        <Card>
          <ListRow icon={<RowIcon ic="plates" />} title={tr('My atlas', '내 도감')}
            sub={drunkArr.length ? tr(`${drunkArr.length} bottles tasted`, `시음한 바틀 ${drunkArr.length}개`) : tr('Bottles you taste gather here', '시음한 바틀이 여기에 모여요')}
            onPress={toAtlas} />
          {signedIn && (
            <>
              <Divider inset={61} />
              <ListRow icon={<RowIcon ic="news" />} title={tr('My reviews', '내 리뷰')} sub={tr('Notes you wrote', '내가 쓴 노트')} onPress={() => set({ page: 'myreviews' })} />
              <Divider inset={61} />
              <ListRow icon={<RowIcon ic="scan" />} title={tr('Scan history', '스캔 기록')} sub={tr('Labels you scanned', '스캔한 라벨')} onPress={() => set({ page: 'scans' })} />
            </>
          )}
        </Card>
      </Reveal>

      {/* 내 취향 — 요약만 두고 자세한 분석은 취향 리포트로 */}
      <Reveal index={3}>
        <SectionHeader title={tr('My taste', '내 취향')} right={tr('Full report', '리포트 보기') + ' ›'} onRight={() => set({ page: 'report' })} />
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
        <SectionHeader title={tr('Badges', '배지')} right={tr('All quests', '모든 과제') + ' ›'} onRight={toQuests} />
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
            <T style={{ fontSize: 13.5, color: C.muted }}>{tr('None yet — start a challenge in the Quests tab', '아직 없어요 — 과제 탭에서 도전을 시작해 보세요')}</T>
          </Card>
        )}
      </Reveal>

      {/* 관심 바틀 — 서버 보관함(로그인 계정만) */}
      <SavedBottles />

      {/* 정보 및 계정 관리 — 개인정보처리방침 · 지원 · 회원 탈퇴 (App Store 5.1.1) */}
      <Reveal index={5}>
        <SectionHeader title={tr('Info & account', '정보 및 계정')} />
        <Card>
          <ListRow title={tr('Privacy policy', '개인정보처리방침')} onPress={openPrivacyPolicy} />
          <Divider inset={16} />
          <ListRow title={tr('Support & contact', '지원 및 문의')} onPress={openSupportPage} />
          {signedIn && (
            <>
              <Divider inset={16} />
              <ListRow
                tone="danger"
                title={deleting ? tr('Deleting account…', '탈퇴 처리 중…') : tr('Delete account', '회원 탈퇴')}
                sub={tr('Permanently delete your account and all data', '계정과 모든 기록을 영구 삭제해요')}
                disabled={deleting}
                onPress={confirmDelete}
              />
            </>
          )}
        </Card>
      </Reveal>
    </ScrollView>
  );
}
