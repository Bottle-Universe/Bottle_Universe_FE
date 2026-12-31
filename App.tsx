// Bottle Universe — 앱 셸: 폰트 로드 + 레이어 구조 (우주 3D 최하층 상시 마운트)
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { loadKept } from './src/catalog/kept';
import { C, paper, radius } from './src/theme/tokens';
import { T } from './src/components/ui';
import { BUProvider, Still, useBU } from './src/state/store';
import AtlasScreen from './src/screens/AtlasScreen';
import { Cosmos } from './src/components/Cosmos';
import TabBar from './src/components/TabBar';
import { ListBuddy } from './src/components/buddy/ListBuddy';
import { loadPlace } from './src/components/buddy/place';
import { isCropping } from './src/scan/crop';
import UniverseScreen from './src/screens/UniverseScreen';
import ScannerScreen from './src/screens/ScannerScreen';
import FindScreen from './src/screens/FindScreen';
import AccountScreen from './src/screens/AccountScreen';
import ScanResult from './src/screens/ScanResult';
import { ScanReadyToast, showScanReady } from './src/components/ScanReadyToast';
import Pages from './src/screens/Pages';
import { useHardwareBack } from './src/state/useHardwareBack';
import IntroScreen from './src/screens/IntroScreen';
import WelcomeScreen from './src/screens/WelcomeScreen';
import EmailVerifyScreen from './src/screens/EmailVerifyScreen';
import { EMAIL_AUTH_ENABLED } from './src/auth/features';
import { warmTaste } from './src/data/alike';
import { BU } from './src/data/bottles';
import { loadLang, tr, useLang } from './src/i18n';
import { littleByLittle } from './src/lib/idle';
import { loadAiConsent } from './src/legal/aiConsent';
import { FAINT, FadePresence, Leaving, Swap, afterDraw, ease, motionReduced } from './src/components/Motion';
import type { Tab } from './src/state/store';
import { isSignedIn } from './src/state/authNav';
import { ratings } from './src/reviews/mine';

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
  // 고른 맛 셋이 하늘에 모이는 동안 — 하늘은 보이지만 탭 바는 아직 나오지 않는다
  const arriving = st.welcome === 'gather' && st.tab === 'universe';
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
  // 무엇이든 탭 화면을 통째로 덮고 있는 동안 — 뒤에 깔린 것을 VoiceOver 가 읽지 않게 한다
  const covered = !!st.page || st.scanResultOn || welcoming || st.welcome === 'taste' || st.introOn || !!st.emailVerify, noSky = covered || st.tab !== 'universe';

  // 탐색과 프로필 탭을 열 때 기다리지 않게, 내 술의 맛과 추천에 드는 계산을 쉬는 틈에 미리 해 둔다. 기록이나 좋아요가 바뀌면 바뀐 만큼만 다시
  useEffect(() => (st.authReady ? littleByLittle(warmTaste(BU.tastedList(), { likes: st.likes, rated: ratings() })) : undefined), [st.authReady, st.dataVersion, st.likes]);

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
      <View accessibilityElementsHidden={noSky} importantForAccessibility={noSky ? 'no-hide-descendants' : 'auto'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1 }}>
        <UniverseScreen />
      </View>

      {/* z2 — 보조 탭. 같은 배경을 유지한 채 화면만 전환한다. */}
      <SecondaryStage tab={st.tab} covered={covered} />

      {/* z3 — 플로팅 탭 바 */}
      <TabBar covered={covered} show={st.authReady && !st.introOn && st.welcome !== 'sea' && !arriving && !isCropping(st)} />

      {/* z4 — 스캔 결과(후보 확인) 시트 */}
      <Swap id={st.scanResultOn ? 'result' : null} sheet style={[StyleSheet.absoluteFill, { zIndex: 4 }]}>
        <Still><ScanResult /></Still>
      </Swap>

      {/* z5 — 하늘과 찾기 탭을 오가는 바틀 길잡이. 탭 바 위로 뛰어 건넌다 */}
      <ListBuddy />

      {/* z5 — 서브 화면(상세, 배지, 설정, 로그인 …). 풀스크린으로 쌓인다 */}
      <Pages />

      {/* z5 — 다른 화면에 있는 동안 끝난 스캔 알림 (서브 화면 위에도 보이게 마지막에 그린다) */}
      <Swap id={showScanReady(st) ? 'ready' : null} dy={-16} sink={-14} ms={260} through style={[StyleSheet.absoluteFill, { zIndex: 5 }]}>
        <Still><ScanReadyToast /></Still>
      </Swap>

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

const TAB_ORDER: Tab[] = ['universe', 'atlas', 'scan', 'find', 'acct'];

// 보조 탭 무대 — 우주 탭과는 레이어 전체를 크로스페이드하고,
// 보조 탭끼리는 탭바에서 이동한 방향으로 앞 화면이 비켜나고 새 화면이 살짝 밀려 들어온다.
// 큰 화면이 놓이는 동안에는 애니메이션도 멈춘다. 그동안 앞 화면을 그대로 두었다가 다 놓인 다음에 시작해, 비거나 중간을 건너뛰지 않게 한다.
interface Scene { key: number; tab: Tab; v: Animated.Value; dir: number; ms: number } // v 는 이 화면이 나타난 정도. 물러나면 2 까지 간다
interface Scenes { now: Scene | null; old: Scene | null }
function SecondaryStage({ tab, covered }: { tab: Tab; covered: boolean }) {
  const target = tab === 'universe' ? null : tab, quiet = covered || !target;
  const [{ now, old }, setScenes] = useState<Scenes>(() => ({ now: target && { key: 0, tab: target, v: new Animated.Value(1), dir: 1, ms: 0 }, old: null }));
  const layer = useRef(new Animated.Value(target ? 1 : 0)).current;
  const prev = useRef(tab), count = useRef(0);
  useEffect(() => {
    const from = prev.current;
    if (from === tab) return;
    prev.current = tab;
    if (target) {
      const dir = Math.sign(TAB_ORDER.indexOf(tab) - TAB_ORDER.indexOf(from)) || 1, key = ++count.current;
      setScenes((s) => (s.now?.tab === target ? { ...s, old: null } : { now: { key, tab: target, v: new Animated.Value(0), dir, ms: from === 'universe' ? 460 : 380 }, old: s.now }));
    } else {
      Animated.timing(layer, { toValue: 0, duration: motionReduced() ? 120 : 320, easing: ease.inOut, useNativeDriver: true })
        .start(({ finished }) => { if (finished && prev.current === 'universe') setScenes({ now: null, old: null }); }); // 그새 다른 탭을 열었으면 비우지 않는다
    }
  }, [tab, target, layer]);
  useEffect(() => {
    if (!target || now?.tab !== target) return;
    const quick = motionReduced(), { v, ms } = now;
    return afterDraw(() => {
      Animated.timing(layer, { toValue: 1, duration: quick ? 120 : 300, easing: ease.out, useNativeDriver: true }).start();
      Animated.timing(v, { toValue: 1, duration: quick ? 120 : ms, easing: ease.out, useNativeDriver: true }).start();
      if (old) Animated.timing(old.v, { toValue: 2, duration: quick ? 80 : 130, easing: ease.out, useNativeDriver: true }).start(() => setScenes((s) => (s.old === old ? { ...s, old: null } : s)));
    });
  }, [target, now, layer]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!now) return null;
  return (
    <Animated.View pointerEvents={target ? 'auto' : 'none'} accessibilityElementsHidden={quiet} importantForAccessibility={quiet ? 'no-hide-descendants' : 'auto'} style={{ flex: 1, zIndex: 2, backgroundColor: C.bg, opacity: layer.interpolate(APPEAR) }}>
      <Cosmos />
      {[old, now].map((s) => s && (
        <Animated.View key={s.key} pointerEvents={s === old ? 'none' : 'auto'} accessibilityElementsHidden={s === old} importantForAccessibility={s === old ? 'no-hide-descendants' : 'auto'} style={[StyleSheet.absoluteFill, {
          opacity: s.v.interpolate({ inputRange: [0, 1, 2], outputRange: [FAINT, 1, 0] }),
          transform: motionReduced() ? [] : [
            { translateX: s.v.interpolate({ inputRange: [0, 1, 2], outputRange: [s.dir * 28, 0, now.dir * -22] }) },
            { scale: s.v.interpolate({ inputRange: [0, 1, 2], outputRange: [0.985, 1, 1] }) },
          ],
        }]}>
          {/* 비켜나는 화면은 마지막 모습 그대로. 스캔 화면만은 떠났다는 것을 바로 알아야 찍던 일을 멈춘다 */}
          <Still on={s === old && s.tab !== 'scan'}><Leaving.Provider value={s === old}><TabScreen tab={s.tab} /></Leaving.Provider></Still>
        </Animated.View>
      ))}
    </Animated.View>
  );
}
const APPEAR = { inputRange: [0, 1], outputRange: [FAINT, 1] };
// 무대가 다시 그려져도(새 화면이 들어오고, 다 비켜난 화면을 치울 때) 탭 화면까지 처음부터 다시 그리지는 않게 한다. 탭 화면은 저마다 필요한 상태를 스스로 읽는다
const TabScreen = React.memo(({ tab }: { tab: Tab }) => (tab === 'atlas' ? <AtlasScreen /> : tab === 'scan' ? <ScannerScreen /> : tab === 'find' ? <FindScreen /> : <AccountScreen />));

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
  useEffect(() => { Promise.all([loadLang(), loadAiConsent(), loadPlace(), loadKept()]).finally(() => setLangReady(true)); }, []);
  if ((!loaded && !fontError) || !langReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <BUProvider>
        <Shell />
      </BUProvider>
    </SafeAreaProvider>
  );
}
