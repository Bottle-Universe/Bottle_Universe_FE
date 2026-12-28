// 설정 — 나 탭 머리의 톱니 버튼으로 여는 풀스크린 화면.
// 계정(로그인·로그아웃), 앱(언어), 데모·관리 도구(인사이트 콘솔·데모 시음 기록)를 한곳에 모은다.
import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, View } from 'react-native';
import { Cosmos } from '../components/Cosmos';
import { Card, CLOSE_BAR_H, CloseBar, Divider, Overline, SectionHeader, T, useBarScroll } from '../components/ui';
import { ListRow, RowIcon } from '../components/ListRow';
import { buildDemoRecords } from '../data/demo';
import { seedSampleEvents } from '../analytics/events';
import { isMember, useBU } from '../state/store';
import { isSignedIn, openAuthPatch } from '../state/authNav';
import { openPrivacyPolicy, openSupportPage } from '../legal/privacy';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';
import { AiConsentModal } from '../components/AiConsentModal';
import * as auth from '../auth';
import { PRODUCT_DESCRIPTION_ENABLED, PUBLIC_REVIEWS_ENABLED } from '../auth/features';
import { C, ink } from '../theme/tokens';
import { Lang, setLang, tr, useLang } from '../i18n';

function serverLanguageNotice(): string {
  const names = tr(
    'Bottle names appear in English when available; otherwise you see the original name.',
    '바틀 이름은 한국어 이름이 있으면 한국어로, 없으면 원래 이름으로 보여요.',
  );
  if (PRODUCT_DESCRIPTION_ENABLED && PUBLIC_REVIEWS_ENABLED) {
    return names + tr(' Descriptions and reviews stay as they are.', ' 설명·리뷰는 원문 그대로 보여요.');
  }
  if (PRODUCT_DESCRIPTION_ENABLED) return names + tr(' Descriptions stay as they are.', ' 설명은 원문 그대로 보여요.');
  if (PUBLIC_REVIEWS_ENABLED) return names + tr(' Reviews stay as they are.', ' 리뷰는 원문 그대로 보여요.');
  return names;
}

// 언어 — 세그먼트 컨트롤. 바틀 이름은 서버가 준 언어별 이름으로 바뀌고, 설명·리뷰 원문은 바뀌지 않는다.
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
        {serverLanguageNotice()}
      </T>
    </View>
  );
}

// 계정 줄의 이니셜 원 — 나 탭 프로필 사진과 같은 글자
function Initial({ name }: { name: string }) {
  return (
    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.accent100, alignItems: 'center', justifyContent: 'center' }}>
      <T sb style={{ fontSize: 14, color: C.accent800 }}>{name.trim()[0] || '?'}</T>
    </View>
  );
}

export default function SettingsScreen() {
  const { st, set, logout, deleteAccount, discardLocalAccountData, markTasted } = useBU();
  // 닫기 막대는 화면 위에 떠 있고, 내용이 밑으로 들어가면 흐려진다
  const bar = useBarScroll();
  useLang(); // 언어를 바꾸면 이 화면 문구도 바로 바뀐다
  const prof = st.profile;
  const signedIn = isSignedIn(prof);
  const [deleting, setDeleting] = useState(false);
  const aiConsent = useAiConsent();
  const [aiConsentOpen, setAiConsentOpen] = useState(false);
  const aiConsentSub = aiConsent === 'granted'
    ? tr('Allowed · Label scan & written review analysis', '동의함 · 라벨 스캔 및 글 리뷰 AI 분석')
    : aiConsent === 'denied'
      ? tr('Declined · Data is not sent to external AI', '거부함 · 외부 AI로 데이터를 전송하지 않아요')
      : tr('Not set yet · Tap to review details', '미설정 · 눌러서 내용을 확인하세요');

  // PPT 시연용 데모 시음 데이터 로드 상태 — null=미실행, 'loading', 숫자=등록 개수, failed=다시 누를 수 있음
  const [demoState, setDemoState] = useState<null | 'loading' | 'failed' | number>(null);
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
      setDemoState('failed');
    }
  };
  const demoLabel = demoState === 'loading' ? tr('Loading demo…', '데모 불러오는 중…')
    : typeof demoState === 'number' ? tr(`Demo loaded · ${demoState} bottles`, `데모 불러옴 · ${demoState}개 바틀`)
    : demoState === 'failed' ? tr('Couldn’t load demo — try again', '데모를 불러오지 못했어요 — 다시 시도')
    : tr('Load demo tastings', '데모 시음 기록 불러오기');

  // 로그아웃은 되돌리기 번거로워 한 번 묻는다. 웹은 확인 창이 없어 바로 진행한다.
  const confirmLogout = () => {
    if (Platform.OS === 'web') { logout(); return; }
    Alert.alert(tr('Log out?', '로그아웃할까요?'), tr('Your tastings stay saved in your account.', '시음 기록은 계정에 그대로 남아 있어요.'), [
      { text: tr('Cancel', '취소'), style: 'cancel' },
      { text: tr('Log out', '로그아웃'), style: 'destructive', onPress: logout },
    ]);
  };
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
  // 서버 계정(sub)이면 로그인 수단, 아니면 이 기기에만 있는 로컬 계정
  const via = prof?.provider === 'apple' ? 'Apple' : prof?.provider === 'google' ? 'Google' : prof?.provider === 'kakao' ? tr('Kakao', '카카오') : tr('email', '이메일');
  const accountSub = prof?.sub ? tr(`Signed in with ${via}`, `${via}로 로그인됨`) : tr('Saved on this device only', '이 기기에만 저장되는 계정');

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <ScrollView style={{ flex: 1 }} onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} contentContainerStyle={{ paddingTop: CLOSE_BAR_H, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>Bottle Universe</Overline>
        <T sb style={{ fontSize: 28, letterSpacing: -0.6, marginTop: 4 }}>{tr('Settings', '설정')}</T>

        <SectionHeader title={tr('Account', '계정')} style={{ marginTop: 26 }} />
        <Card>
          {signedIn && prof ? (
            <>
              <ListRow icon={<Initial name={prof.name} />} title={prof.name}
                sub={[prof.email, accountSub].filter(Boolean).join(' · ')} />
              <Divider inset={16} />
              <ListRow tone="danger" title={tr('Log out', '로그아웃')} disabled={deleting} onPress={confirmLogout} />
              <Divider inset={16} />
              <ListRow
                tone="danger"
                title={deleting ? tr('Deleting account…', '탈퇴 처리 중…') : tr('Delete account', '회원 탈퇴')}
                sub={tr('Permanently delete your account and all data', '계정과 모든 기록을 영구 삭제해요')}
                disabled={deleting}
                onPress={confirmDelete}
              />
            </>
          ) : (
            <ListRow icon={<RowIcon ic="flag" />} title={tr('Log in', '로그인')}
              sub={tr('Keep your tastings, badges and taste profile in your account', '시음 기록·배지·취향 프로필을 내 계정에 저장해요')}
              onPress={() => set(openAuthPatch)} />
          )}
        </Card>

        <SectionHeader title={tr('App', '앱')} />
        <Card>
          <LanguageRow />
          <Divider inset={16} />
          <ListRow
            title={tr('Third-party AI data sharing', '외부 AI 데이터 전송')}
            sub={aiConsentSub}
            onPress={() => setAiConsentOpen(true)}
          />
          <Divider inset={16} />
          <ListRow title={tr('Privacy policy', '개인정보처리방침')} onPress={openPrivacyPolicy} />
          <Divider inset={16} />
          <ListRow title={tr('Support & contact', '지원 및 문의')} onPress={openSupportPage} />
        </Card>

        {prof && (
          <>
            <SectionHeader title={tr('Demo & tools', '데모·관리 도구')} />
            <Card>
              <ListRow icon={<RowIcon ic="gauge" />} title={tr('Insights console', '인사이트 콘솔')}
                sub={tr('Aggregate data · no personal identification', '집계 데이터 기반 · 개인 식별 없음 (k-익명성)')} onPress={() => set({ page: 'insights' })} />
              {/* 시음 기록은 로그인한 회원만 남길 수 있다 */}
              {isMember(prof) && (
                <>
                  <Divider inset={61} />
                  <ListRow icon={<RowIcon ic="plates" />} title={demoLabel}
                    sub={tr('Registers 10 real bottles per category for the demo (PPT)', '시연용으로 주종별 실제 바틀 10개씩 등록해요 (PPT)')}
                    onPress={loadDemo} disabled={demoState === 'loading' || typeof demoState === 'number'} />
                </>
              )}
            </Card>
          </>
        )}
      </ScrollView>
      <CloseBar onPress={() => set({ page: null })} scrolled={bar.scrolled} />
      <AiConsentModal
        visible={aiConsentOpen}
        context="settings"
        onAgree={() => { setAiConsentOpen(false); void setAiConsent('granted'); }}
        onDecline={() => { setAiConsentOpen(false); void setAiConsent('denied'); }}
        onClose={() => setAiConsentOpen(false)}
      />
    </View>
  );
}
