// Bottle Universe — 앱 셸: 폰트 로드 + 레이어 구조 (우주 3D 최하층 상시 마운트)
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { C, paper, radius } from './src/theme/tokens';
import { T } from './src/components/ui';
import { BUProvider, useBU } from './src/state/store';
import AtlasScreen from './src/screens/AtlasScreen';
import { Cosmos } from './src/components/Cosmos';
import TabBar from './src/components/TabBar';
import { ListBuddy } from './src/components/buddy/ListBuddy';
import { loadPlace } from './src/components/buddy/place';
import { isCropping } from './src/scan/crop';
import UniverseScreen from './src/screens/UniverseScreen';
import ScannerScreen from './src/screens/ScannerScreen';
import QuestsScreen from './src/screens/QuestsScreen';
import AccountScreen from './src/screens/AccountScreen';
import ScanResult from './src/screens/ScanResult';
import { ScanReadyToast, showScanReady } from './src/components/ScanReadyToast';
import DetailScreen from './src/screens/DetailScreen';
import BottleGuideScreen from './src/screens/BottleGuideScreen';
import InsightsScreen from './src/screens/InsightsScreen';
import RecapScreen from './src/screens/RecapScreen';
import ReportScreen from './src/screens/ReportScreen';
import ScansScreen from './src/screens/ScansScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { useHardwareBack } from './src/state/useHardwareBack';
import MyReviewsScreen from './src/screens/MyReviewsScreen';
import AuthScreen from './src/screens/AuthScreen';
import IntroScreen from './src/screens/IntroScreen';
import WelcomeScreen from './src/screens/WelcomeScreen';
import EmailVerifyScreen from './src/screens/EmailVerifyScreen';
import { EMAIL_AUTH_ENABLED } from './src/auth/features';
import { loadLang, tr, useLang } from './src/i18n';
import { loadAiConsent } from './src/legal/aiConsent';
import { FadePresence, SheetIn, SheetPresence, ease, motionReduced } from './src/components/Motion';
import type { Tab } from './src/state/store';
import { isSignedIn } from './src/state/authNav';

// 실행 화면(병 로고, app.json expo-splash-screen)이 뚝 끊기지 않고 같은 배경색(C.bg) 위에서 서서히 사라지게 한다.
SplashScreen.setOptions({ fade: true, duration: 400 });
const INTRO_FADE = 520, SEA_MS = 2100; // 인트로, 온보딩의 바다가 다 나타나기까지

function Shell() {
  const { st, set, cancelSocialNickname } = useBU();
  useLang(); // 언어를 바꾸면 화면 전체를 다시 그린다
  // 이미 로그인돼 있으면(저장된 세션·계정) 인트로를 건너뛰고 바로 앱으로 들어간다.
  useEffect(() => {
    if (st.introOn && st.authReady && isSignedIn(st.profile)) set({ introOn: false });
  }, [st.introOn, st.authReady, st.profile, set]);
  // 온보딩이 화면을 덮고 있는 동안
  const welcoming = !!st.socialNicknamePrompt || st.welcome === 'sea';
  // 온보딩의 마지막 장면 — 하늘은 보이지만 탭 바는 아직 나오지 않는다
  const arriving = st.welcome === 'sky' || (st.welcome === 'gather' && !st.page);
  // 앱을 켠 직후 — 세션 확인이 끝나고 첫 화면(인트로, 또는 지난번에 하다 만 온보딩)이 다 나타날 때까지 어두운 바탕으로 덮어, 뒤의 우주 화면이 스치지 않게 한다.
  const [bootCover, setBootCover] = useState(true);
  useEffect(() => {
    if (!st.authReady) return;
    const wait = st.introOn ? INTRO_FADE : welcoming ? SEA_MS : 0;
    if (!wait) { setBootCover(false); return; }
    const t = setTimeout(() => setBootCover(false), wait);
    return () => clearTimeout(t);
  }, [st.authReady, st.introOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useHardwareBack(st, set, cancelSocialNickname); // Android 뒤로가기 — 열린 것부터 닫고, 마지막엔 두 번 눌러 종료
  const uniVisible = st.tab === 'universe' && !st.page && !st.scanResultOn && !welcoming;

  // 안드로이드(갤럭시 등): 시스템 내비게이션 하단 바를 immersive로 숨김 — 스와이프하면 잠깐 나타났다 자동 숨김.
  // dynamic import + catch: 모듈이 포함 안 된 구버전 dev-client APK에서도 크래시 없이 무시되도록.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    import('expo-navigation-bar')
      .then((NavigationBar) => NavigationBar.setVisibilityAsync('hidden'))
      .catch(() => { /* 모듈 미포함 빌드 — 시스템 바 유지 */ });
  }, []);
  const body = (
    <View style={{ flex: 1, backgroundColor: C.bg, overflow: 'hidden' }}>
      <StatusBar style="light" />

      {/* z1 — 향미 우주 (3D 컨텍스트 유지를 위해 항상 마운트, 다른 탭이 위에 덮임) */}
      <View accessibilityElementsHidden={!uniVisible || st.introOn || !!st.emailVerify} importantForAccessibility={uniVisible && !st.introOn && !st.emailVerify ? 'auto' : 'no-hide-descendants'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1 }}>
        <UniverseScreen />
      </View>

      {/* z2 — 보조 탭. 같은 배경을 유지한 채 화면만 전환한다. */}
      <SecondaryStage tab={st.tab} />

      {/* z3 — 플로팅 탭 바 */}
      {st.authReady && !st.introOn && st.welcome !== 'sea' && !arriving && !isCropping(st) && <TabBar />}

      {/* z4 — 스캔 결과(후보 확인) 팝업 */}
      {st.scanResultOn && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 4 }}>
          <ScanResult />
        </SheetIn>
      )}

      {/* z5 — 바틀 길잡이 (추천 리스트, 풀스크린 push). 여기서 연 상세의 뒤에도 남겨 두어, 닫으면 보던 자리로 돌아온다 */}
      <SheetPresence show={st.page === 'bottleguide' || (st.page === 'detail' && st.backTo === 'bottleguide')} top={st.page === 'bottleguide'}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
        <BottleGuideScreen />
      </SheetPresence>
      <ListBuddy />

      {/* z5 — 바틀 상세 (풀스크린 push) */}
      {st.page === 'detail' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <DetailScreen />
        </SheetIn>
      )}

      {/* z5 — 관리자·분석가 인사이트 콘솔 (풀스크린 push) */}
      {st.page === 'insights' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <InsightsScreen />
        </SheetIn>
      )}

      {/* z5 — U1 취향 리포트 (풀스크린 push). 추천(U2)은 도감 탭에 들어 있다. */}
      {st.page === 'report' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <ReportScreen />
        </SheetIn>
      )}
      {st.page === 'scans' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <ScansScreen />
        </SheetIn>
      )}
      {st.page === 'myreviews' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <MyReviewsScreen />
        </SheetIn>
      )}

      {/* z5 — 설정 (나 탭의 톱니 버튼, 풀스크린 push) */}
      {st.page === 'settings' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <SettingsScreen />
        </SheetIn>
      )}

      {/* z5 — 내 우주 영상. 처음엔 우주가 비치는 아래 시트라, 등장 움직임은 화면이 직접 맡는다 */}
      {st.page === 'recap' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <RecapScreen />
        </View>
      )}

      {/* z5 — 로그인·회원가입 전용 화면 (풀스크린 push) */}
      {st.page === 'auth' && (
        <SheetIn style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <AuthScreen />
        </SheetIn>
      )}

      {/* z5 — 다른 화면에 있는 동안 끝난 스캔 알림 (서브 화면 위에도 보이게 마지막에 그린다) */}
      {showScanReady(st) && <ScanReadyToast />}

      {/* z6 — 앱을 켠 직후 덮는 어두운 바탕. 인트로보다 먼저 그려 인트로 아래에 깔린다 */}
      <FadePresence show={bootCover} duration={1} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 6 }}>
        <View pointerEvents="none" style={{ flex: 1, backgroundColor: C.bg }} />
      </FadePresence>

      {/* z6 — 첫 진입 랜딩(로고·로그인) — 세션 확인(authReady) 완료 후 비로그인일 때만 표시해 로그인 화면 스침 방지 */}
      <FadePresence show={st.authReady && st.introOn} duration={INTRO_FADE} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 6 }}>
        <IntroScreen />
      </FadePresence>

      {/* z6 — 가입 직후 온보딩(닉네임 → 첫 별 또는 좋아하는 맛 셋 → 내 우주). 인트로·로그인 화면 위에서 같은 바다로 이어진다 */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 6 }}>
        <WelcomeScreen />
      </View>

      {/* z7 — 이메일 인증 딥링크 결과 — 언제 열려도(인트로 위에도) 보이도록 최상위 */}
      {EMAIL_AUTH_ENABLED && st.emailVerify && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 7 }}>
          <EmailVerifyScreen />
        </View>
      )}

      {/* z8 — 회원 탈퇴·기기 데이터 정리 진행 중 전체 화면 조작 차단 오버레이(원칙 B) */}
      <Modal visible={st.accountDeleting} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={{ flex: 1, backgroundColor: paper(82), alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <View
            style={{
              backgroundColor: C.sheet,
              borderRadius: radius,
              borderWidth: 1,
              borderColor: C.neutral200,
              paddingHorizontal: 24,
              paddingVertical: 22,
              alignItems: 'center',
              gap: 12,
              minWidth: 220,
            }}
          >
            <ActivityIndicator size="large" color={C.accent} />
            <T sb style={{ fontSize: 15, textAlign: 'center' }}>
              {tr('Processing account deletion…', '회원 탈퇴를 처리하고 있어요…')}
            </T>
            <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>
              {tr('Please wait until this finishes.', '완료될 때까지 잠시만 기다려 주세요.')}
            </T>
          </View>
        </View>
      </Modal>
    </View>
  );

  // 웹(데스크톱)에선 402pt 기준 디자인을 폰 너비로 중앙 고정 — 전폭 늘어짐·거대 canvas 방지
  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1, alignItems: 'center', backgroundColor: '#080a14' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 402, ...WEB_FRAME_SHADOW }}>{body}</View>
      </View>
    );
  }
  return body;
}

const TAB_ORDER: Tab[] = ['universe', 'atlas', 'scan', 'quests', 'acct'];

// 보조 탭 무대 — 우주 탭과는 레이어 전체를 크로스페이드하고,
// 보조 탭끼리는 탭바에서 이동한 방향으로 화면이 살짝 밀려 들어온다.
function SecondaryStage({ tab }: { tab: Tab }) {
  const target = tab === 'universe' ? null : tab;
  const [shown, setShown] = useState<Tab | null>(target);
  const layer = useRef(new Animated.Value(target ? 1 : 0)).current;
  const scene = useRef(new Animated.Value(1)).current;
  const dir = useRef(1);
  const prev = useRef(tab);
  useEffect(() => {
    if (prev.current === tab) return;
    dir.current = Math.sign(TAB_ORDER.indexOf(tab) - TAB_ORDER.indexOf(prev.current)) || 1;
    const fromUniverse = prev.current === 'universe';
    prev.current = tab;
    const quick = motionReduced();
    if (target) {
      scene.setValue(0);
      setShown(target);
      Animated.parallel([
        Animated.timing(layer, { toValue: 1, duration: quick ? 120 : 300, easing: ease.out, useNativeDriver: true }),
        Animated.timing(scene, { toValue: 1, duration: quick ? 120 : fromUniverse ? 460 : 380, easing: ease.out, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.timing(layer, { toValue: 0, duration: quick ? 120 : 320, easing: ease.inOut, useNativeDriver: true })
        .start(({ finished }) => { if (finished) setShown(null); });
    }
  }, [tab, target, layer, scene]);
  if (!shown) return null;
  const quick = motionReduced();
  return (
    <Animated.View pointerEvents={target ? 'auto' : 'none'} style={{ flex: 1, zIndex: 2, backgroundColor: C.bg, opacity: layer }}>
      <Cosmos />
      <Animated.View style={{
        flex: 1, opacity: scene,
        transform: quick ? [] : [
          { translateX: scene.interpolate({ inputRange: [0, 1], outputRange: [dir.current * 28, 0] }) },
          { scale: scene.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }) },
        ],
      }}>
        {shown === 'atlas' && <AtlasScreen />}
        {shown === 'scan' && <ScannerScreen />}
        {shown === 'quests' && <QuestsScreen />}
        {shown === 'acct' && <AccountScreen />}
      </Animated.View>
    </Animated.View>
  );
}

const WEB_FRAME_SHADOW = Platform.OS === 'web' ? { boxShadow: '0 0 40px rgba(32,30,29,0.18)' } as object : {};

export default function App() {
  const [loaded, fontError] = useFonts({
    PretendardRegular: require('pretendard/dist/public/static/Pretendard-Regular.otf'),
    PretendardSemiBold: require('pretendard/dist/public/static/Pretendard-SemiBold.otf'),
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
    BUSerifKR: require('./assets/fonts/BUSerifKR-Regular.ttf'),
  });
  const [langReady, setLangReady] = useState(false);
  useEffect(() => { Promise.all([loadLang(), loadAiConsent(), loadPlace()]).finally(() => setLangReady(true)); }, []);
  if ((!loaded && !fontError) || !langReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <BUProvider>
        <Shell />
      </BUProvider>
    </SafeAreaProvider>
  );
}
