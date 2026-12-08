// Bottle Universe — 앱 셸: 폰트 로드 + 레이어 구조 (우주 3D 최하층 상시 마운트)
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { C } from './src/theme/tokens';
import { BUProvider, useBU } from './src/state/store';
import TabBar from './src/components/TabBar';
import UniverseScreen from './src/screens/UniverseScreen';
import ScannerScreen from './src/screens/ScannerScreen';
import QuestsScreen from './src/screens/QuestsScreen';
import AccountScreen from './src/screens/AccountScreen';
import ScanResult from './src/screens/ScanResult';
import DetailScreen from './src/screens/DetailScreen';
import InsightsScreen from './src/screens/InsightsScreen';
import ReportScreen from './src/screens/ReportScreen';
import RecoScreen from './src/screens/RecoScreen';
import ScansScreen from './src/screens/ScansScreen';
import { useHardwareBack } from './src/state/useHardwareBack';
import MyReviewsScreen from './src/screens/MyReviewsScreen';
import IntroScreen from './src/screens/IntroScreen';
import EmailVerifyScreen from './src/screens/EmailVerifyScreen';
import { loadLang, useLang } from './src/i18n';

function Shell() {
  const { st, set, dark } = useBU();
  useLang(); // 언어를 바꾸면 화면 전체를 다시 그린다
  useHardwareBack(st, set); // Android 뒤로가기 — 열린 것부터 닫고, 마지막엔 두 번 눌러 종료
  const uniVisible = st.tab === 'universe' && !st.page && !st.scanResultOn;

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
      <StatusBar style={dark && uniVisible ? 'light' : 'dark'} />

      {/* z1 — 향미 우주 (3D 컨텍스트 유지를 위해 항상 마운트, 다른 탭이 위에 덮임) */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1 }}>
        <UniverseScreen />
      </View>

      {/* z2 — 스캐너 / 과제 / 계정 */}
      {st.tab === 'scan' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2, backgroundColor: C.bg }}>
          <ScannerScreen />
        </View>
      )}
      {st.tab === 'quests' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2, backgroundColor: C.bg }}>
          <QuestsScreen />
        </View>
      )}
      {st.tab === 'acct' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 2, backgroundColor: C.bg }}>
          <AccountScreen />
        </View>
      )}

      {/* z3 — 커스텀 탭바 (우주 다크 모드에서도 종이색). 인트로 랜딩에선 숨김 */}
      {!st.introOn && <TabBar />}

      {/* z4 — 스캔 결과(후보 확인) 팝업 */}
      {st.scanResultOn && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 4 }}>
          <ScanResult />
        </View>
      )}

      {/* z5 — 바틀 상세 (풀스크린 push) */}
      {st.page === 'detail' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <DetailScreen />
        </View>
      )}

      {/* z5 — 관리자·분석가 인사이트 콘솔 (풀스크린 push) */}
      {st.page === 'insights' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <InsightsScreen />
        </View>
      )}

      {/* z5 — U1 취향 리포트 / U2 추천 (풀스크린 push) */}
      {st.page === 'report' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <ReportScreen />
        </View>
      )}
      {st.page === 'reco' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <RecoScreen />
        </View>
      )}
      {st.page === 'scans' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <ScansScreen />
        </View>
      )}
      {st.page === 'myreviews' && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
          <MyReviewsScreen />
        </View>
      )}

      {/* z6 — 첫 진입 랜딩(로고) — '탐험 시작'으로 닫힘 */}
      {st.introOn && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 6 }}>
          <IntroScreen />
        </View>
      )}

      {/* z7 — 이메일 인증 딥링크 결과 — 언제 열려도(인트로 위에도) 보이도록 최상위 */}
      {st.emailVerify && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 7 }}>
          <EmailVerifyScreen />
        </View>
      )}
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

const WEB_FRAME_SHADOW = Platform.OS === 'web' ? { boxShadow: '0 0 40px rgba(32,30,29,0.18)' } as object : {};

export default function App() {
  const [loaded] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  const [langReady, setLangReady] = useState(false);
  useEffect(() => { loadLang().finally(() => setLangReady(true)); }, []);
  if (!loaded || !langReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <BUProvider>
      <Shell />
    </BUProvider>
  );
}
