import { useAtlasInsets } from '../theme/useAtlasInsets';
// 라벨 스캐너 — 실시간 카메라(expo-camera) / 업로드 사진 / 모의 바틀 폴백 + 스캔 진행 UI
// 레퍼런스: dc.html data-screen-label="스캐너" (192–264행) + renderVals() 스캐너 값들
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Easing, Image, Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { AvailableLenses, LensInfo } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { C, ink, paper, radius, shadow } from '../theme/tokens';
import { Btn, Overline, RoundBtn, T } from '../components/ui';
import { PhotoCropper } from '../components/PhotoCropper';
import { CheckIcon, HistoryIcon } from '../components/Icons';
import { useBU } from '../state/store';
import { NO_PHOTO, isSignedIn, openAuthPatch } from '../state/authNav';
import { canSync } from '../collection/api';
import { BU } from '../data/bottles';
import { accountId } from '../data/db';
import { cleanupTempFileUri, deleteAppCacheFileUri, getSessionEpoch, isAppCacheFileUri, trackTempFileUri } from '../auth';
import { preparePhotoCopy, prepareScanImage, ScanImagePrepareError } from '../scan/prepareImage';
import { cropToPixels, FULL_CROP, isCropping, isFullCrop } from '../scan/crop';
import { AiConsentModal } from '../components/AiConsentModal';
import { getAiConsent, setAiConsent, useAiConsent } from '../legal/aiConsent';
import { tr } from '../i18n';

const SLOW_SCAN_MS = 8000; // 보통 2~4초 걸린다(운영 서버 실측) — 이보다 길면 지연 안내로 바꾼다

// bu-rise 등장 — translateY 16→0 + opacity 0→1
function Rise({ children, duration = 300, style }: { children: React.ReactNode; duration?: number; style?: ViewStyle }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
  }, [v, duration]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// 진행 중 시안 점 — bu-blink 0.7s 무한
function BlinkDot() {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.2, duration: 350, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: 350, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: C.accent, opacity: v }} />;
}

// 시안 스캔라인 — top 8%↔90% 1.5s ease-in-out 왕복 무한 + 글로우
function ScanLine() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
        Animated.timing(v, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', left: '9%', right: '9%', height: 2, backgroundColor: C.accent,
        top: v.interpolate({ inputRange: [0, 1], outputRange: ['8%', '90%'] }),
        shadowColor: C.accent, shadowOpacity: 0.65, shadowRadius: 7, shadowOffset: { width: 0, height: 0 }, elevation: 6,
      }}
    />
  );
}

// 중앙 프레임 가이드 198×254 — 시안 2px 코너 브래킷 4개
function FrameGuide() {
  const c: ViewStyle = { position: 'absolute', width: 24, height: 24, borderColor: C.accent };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: '50%', width: 198, height: 254, marginLeft: -99, marginTop: -127 }}>
      <View style={[c, { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2 }]} />
      <View style={[c, { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2 }]} />
      <View style={[c, { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2 }]} />
      <View style={[c, { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2 }]} />
    </View>
  );
}

// 카메라 폴백 — 모의 위스키 바틀 목업 (KAVALAN SOLIST 라벨)
function MockBottle() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', transform: [{ translateY: -8 }] }]}>
      {/* 캡 */}
      <View style={{ width: 26, height: 16, backgroundColor: '#453a2e', borderRadius: 2 }} />
      {/* 넥 */}
      <LinearGradient colors={['#241e18', '#332a20', '#1d1712']} locations={[0, 0.6, 1]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ width: 30, height: 50 }} />
      {/* 바디 */}
      <LinearGradient
        colors={['#472611', '#995521', '#2e190f']} locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0.41 }} end={{ x: 1, y: 0.59 }}
        style={{ width: 118, height: 210, borderTopLeftRadius: 40, borderTopRightRadius: 40, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, alignItems: 'center', paddingTop: 36, overflow: 'hidden' }}
      >
        {/* inset 하이라이트 근사 */}
        <LinearGradient colors={['rgba(255,255,255,0.05)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 26 }} />
        {/* 흰 라벨 */}
        <View
          style={{
            width: 92, backgroundColor: '#ecdfc4', borderRadius: 1, paddingTop: 9, paddingHorizontal: 8, paddingBottom: 11, alignItems: 'center',
            shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 5, shadowOffset: { width: 0, height: 1 }, elevation: 3,
          }}
        >
          <T sb style={{ color: C.unkInk, fontSize: 11, letterSpacing: 11 * 0.14 }}>KAVALAN</T>
          <T sb style={{ color: C.unkInk, fontSize: 16, letterSpacing: 16 * 0.04, marginTop: 2 }}>SOLIST</T>
          <T it style={{ color: C.unkInk, fontSize: 9.5, marginTop: 2 }}>Vinho Barrique</T>
          <View style={{ height: 1, backgroundColor: C.unkInk, opacity: 0.45, alignSelf: 'stretch', marginVertical: 7, marginHorizontal: 12 }} />
          <T style={{ color: C.unkInk, fontSize: 6.3, letterSpacing: 6.3 * 0.13 }}>SINGLE CASK STRENGTH</T>
          <T style={{ color: C.unkInk, fontSize: 6.9, marginTop: 5 }}>Cask No. W120217045A</T>
          <T style={{ color: C.unkInk, fontSize: 6.9, marginTop: 2, opacity: 0.6 }}>58.6% vol · 2020</T>
        </View>
      </LinearGradient>
    </View>
  );
}

// 뷰파인더 위 반투명 액션 버튼 (카메라 다시 연결 / 사진으로 스캔)
function CamBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button" hitSlop={10}
      onPress={onPress}
      style={({ pressed }) => [
        { paddingVertical: 6, paddingHorizontal: 13, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(246,244,240,0.55)', backgroundColor: 'rgba(0,0,0,0.35)' },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <T style={{ fontSize: 11, letterSpacing: 11 * 0.03, color: '#f6f4f0' }}>{label}</T>
    </Pressable>
  );
}

// iOS 물리 후면 렌즈 — 기본값은 1× 메인 광각(AVCaptureDeviceTypeBuiltInWideAngleCamera).
// virtual 듀얼/트리플 카메라의 초광각(0.5×) 기본 전환을 막고, 원할 때만 0.5×·1×·망원을 고르게 한다.
const MAIN_LENS = 'AVCaptureDeviceTypeBuiltInWideAngleCamera';
const LENS_META: Array<{ type: string; label: () => string }> = [
  { type: 'AVCaptureDeviceTypeBuiltInUltraWideCamera', label: () => '0.5×' },
  { type: MAIN_LENS, label: () => '1×' },
  { type: 'AVCaptureDeviceTypeBuiltInTelephotoCamera', label: () => tr('Tele', '망원') },
];

// 스캔 진행 — 판독과 바틀 찾기는 서버가 한 번에 처리해 중간 단계를 알 수 없으므로, 실제로 아는 상태만 보여 준다.
// 다른 탭에 다녀오면 이 화면이 새로 만들어지므로 지연 여부는 스캔을 시작한 시각으로 판단한다.
function ScanProgress({ startedAt, onCancel }: { startedAt: number; onCancel: () => void }) {
  const left = SLOW_SCAN_MS - (Date.now() - startedAt);
  const [slow, setSlow] = useState(left <= 0);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), Math.max(0, SLOW_SCAN_MS - (Date.now() - startedAt)));
    return () => clearTimeout(t);
  }, [startedAt]);
  return (
    <View style={[{ backgroundColor: paper(97), borderRadius: radius, paddingVertical: 10, paddingLeft: 14, paddingRight: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }, shadow.md]}>
      <View style={{ flex: 1, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 16, alignItems: 'center' }}><CheckIcon size={14} color={C.accent} /></View>
          <T sb style={{ fontSize: 12.5 }}>{tr('Photo ready', '사진 준비 완료')}</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 16, alignItems: 'center' }}><BlinkDot /></View>
          <View style={{ flex: 1 }}>
            <T sb style={{ fontSize: 12.5 }}>{tr('Reading label & finding bottle', '라벨 판독 · 바틀 찾는 중')}</T>
            <T accessibilityLiveRegion="polite" style={{ fontSize: 12, color: C.muted }}>
              {slow
                ? tr('Taking a while. You can use other tabs.', '오래 걸리고 있어요. 다른 탭을 봐도 돼요.')
                : tr('Usually takes a few seconds', '보통 몇 초면 끝나요')}
            </T>
          </View>
        </View>
      </View>
      <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={onCancel} textStyle={{ color: C.accent700 }} />
    </View>
  );
}

export default function ScannerScreen() {
  const insets = useAtlasInsets();
  const { st, set, startScan, cancelScan, discardScanPhoto } = useBU();
  // 라벨 스캔은 할 때마다 비용이 들어 로그인한 사람만 쓸 수 있다(서버가 계정별로 하루 횟수를 센다)
  const signedIn = !!st.profile && !st.profile.ghost && canSync();
  const camRef = useRef<CameraView>(null);
  const [, requestPermission] = useCameraPermissions();
  const camBusy = useRef(false); // startCam 중복 실행 가드
  const opSeqRef = useRef(0); // 촬영·사진 선택·리사이즈 작업 시퀀스
  const activeOpRef = useRef<number | null>(null); // 현재 활성 작업 ID (중복 촬영 방지)
  const mountedRef = useRef(true);
  const profileRef = useRef(st.profile);
  profileRef.current = st.profile;
  const photoRef = useRef(st.photo);
  photoRef.current = st.photo;
  const photoOwnerRef = useRef(st.photoOwner);
  photoOwnerRef.current = st.photoOwner;
  const captureRef = useRef(st.capture);
  captureRef.current = st.capture;
  const activeTabRef = useRef(st.tab);
  activeTabRef.current = st.tab;
  const scanVisitGenRef = useRef(0); // 스캔 탭을 떠날 때마다 증가해 진행 중 작업을 무효화
  const [availableLenses, setAvailableLenses] = useState<LensInfo[]>([]);
  const [selectedLens, setSelectedLens] = useState<string | undefined>(Platform.OS === 'ios' ? MAIN_LENS : undefined);
  const aiConsent = useAiConsent();
  const [pendingConsent, setPendingConsent] = useState<null | 'shutter' | 'photo'>(null);
  const [declinedBanner, setDeclinedBanner] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [loadingPhoto, setLoadingPhoto] = useState(false); // 앨범을 연 순간부터 자르기 화면이 뜰 때까지
  const [shot, setShot] = useState<string | null>(null); // 방금 촬영한 원본 — 전송용 사진이 준비되기 전부터 화면을 멈춰 보여 준다
  const [prepError, setPrepError] = useState<string | null>(null);

  useEffect(() => () => {
    mountedRef.current = false;
    scanVisitGenRef.current += 1;
    activeOpRef.current = null;
  }, []);

  // 탭 전환 애니메이션 동안 마운트가 유지되므로, 스캔 탭을 떠나는 즉시 진행 중 작업을 무효화한다.
  useEffect(() => {
    if (st.tab !== 'scan') {
      scanVisitGenRef.current += 1;
      activeOpRef.current = null;
      setPreparing(false);
      setLoadingPhoto(false);
      setPendingConsent(null);
    }
  }, [st.tab]);

  const goNameSearch = () => set({ tab: 'find', finding: 'name' }); // 탐색 탭의 이름 검색
  const goLogin = () => set(openAuthPatch);

  const lensOptions = useMemo(() => {
    if (Platform.OS !== 'ios' || !availableLenses.length) return [];
    const available = new Set(availableLenses.map((l) => l.deviceType));
    return LENS_META.filter((m) => available.has(m.type));
  }, [availableLenses]);

  const handleLensesChanged = (ev: AvailableLenses) => {
    const list = Array.isArray(ev?.lenses) ? ev.lenses : [];
    setAvailableLenses(list);
    if (list.length) {
      setSelectedLens((cur) => {
        if (cur && list.some((l) => l.deviceType === cur)) return cur;
        return list.some((l) => l.deviceType === MAIN_LENS) ? MAIN_LENS : undefined;
      });
    }
  };

  const handleCameraReady = () => {
    if (Platform.OS !== 'ios') return;
    camRef.current?.getAvailableLensesAsync().then((lenses) => {
      if (lenses.length) handleLensesChanged({ lenses });
    }).catch(() => {});
  };

  // 카메라 연결 — 권한 요청 후 camOn/camErr 갱신 (reference startCam)
  const startCam = async () => {
    if (!signedIn || camBusy.current || st.camOn || st.camErr === 'unsupported') return;
    camBusy.current = true;
    try {
      const res = await requestPermission();
      if (res.granted) set({ camOn: true, camErr: null });
      else set({ camOn: false, camErr: 'denied' });
    } catch {
      set({ camOn: false, camErr: 'nocam' });
    }
    camBusy.current = false;
  };

  // 스캔 화면에 들어왔을 때, 또는 로그인하고 돌아왔을 때 카메라를 한 번 연결한다.
  // 로그인하자마자 온보딩으로 넘어가는 새 계정이나 로그인 화면이 아직 덮여 있을 때 권한 창이 뜨지 않게 한다.
  const camAsked = useRef(false);
  const canAskCam = signedIn && st.tab === 'scan' && !st.page;
  useEffect(() => {
    if (!canAskCam || camAsked.current) return;
    camAsked.current = true;
    void startCam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAskCam]);

  // 계정이 바뀌면 이전 계정의 사진 준비 오류 배너를 비운다
  useEffect(() => {
    setPrepError(null);
  }, [st.profile]);

  // 사진 선택 — SDK 58: mediaTypes 배열형. 자르기 화면용 복사본을 만들어 보관하고, 전송은 영역을 정한 뒤 한다.
  // 폐기되는 결과물은 계정 목록에 등록하지 않고 즉시 캐시에서 지우며, 성공 시 불필요한 원본 캐시·교체 출력도 정리한다.
  // 리사이즈에 실패하면 원본을 조용히 보내지 않고 다시 시도 안내를 표시한다.
  const runPickPhoto = async () => {
    if (activeTabRef.current !== 'scan' || st.scanning || activeOpRef.current !== null) return;
    const opId = ++opSeqRef.current;
    activeOpRef.current = opId;
    setPrepError(null);
    // iCloud 사진은 앨범이 닫힌 뒤에도 내려받는 시간이 걸린다 — 앨범을 열 때부터 표시하고 취소할 수 있게 한다.
    setLoadingPhoto(true);
    const acct = accountId(profileRef.current);
    const startEpoch = getSessionEpoch();
    const startVisitGen = scanVisitGenRef.current;
    const isInvalidContext = () =>
      !mountedRef.current ||
      activeTabRef.current !== 'scan' ||
      scanVisitGenRef.current !== startVisitGen ||
      activeOpRef.current !== opId ||
      getSessionEpoch() !== startEpoch ||
      accountId(profileRef.current) !== acct;
    const isStale = () => isInvalidContext() || getAiConsent() !== 'granted';
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, base64: false });
      const a = !res.canceled && res.assets ? res.assets[0] : null;
      if (!a) return;
      if (isStale()) {
        void deleteAppCacheFileUri(a.uri);
        return;
      }

      try {
        const prepared = await preparePhotoCopy(a.uri, { width: a.width, height: a.height });
        const preparedIsCache = await isAppCacheFileUri(prepared.uri);
        // 모든 await 뒤 캐시 판정 결과와 무관하게 유효성을 먼저 확인한다. 무효면 기존 상태·파일을 보존하고 새 파일만 버린다.
        if (isStale()) {
          if (a.uri !== prepared.uri) void deleteAppCacheFileUri(a.uri);
          void deleteAppCacheFileUri(prepared.uri);
          return;
        }
        const prevPhoto = photoRef.current;
        const prevCapture = captureRef.current; // 이전 사진에서 보낸 조각
        set({
          photo: prepared.uri, photoOwner: { accountId: acct, epoch: startEpoch },
          photoSize: { width: prepared.width, height: prepared.height }, photoCrop: null, capture: null,
        });
        if (preparedIsCache) void trackTempFileUri(acct, prepared.uri);
        // 상태 교체 뒤 더 이상 참조하지 않는 원본 캐시와 이전 출력만 정리한다(삭제 성공 시에만 추적 해제).
        if (a.uri !== prepared.uri) void cleanupTempFileUri(acct, a.uri, { trackOnFailure: true });
        for (const old of new Set([prevPhoto, prevCapture])) {
          if (old && old !== prepared.uri && old !== a.uri) void cleanupTempFileUri(acct, old);
        }
      } catch (err) {
        if (isInvalidContext()) {
          void deleteAppCacheFileUri(a.uri);
          return;
        }
        if (err instanceof ScanImagePrepareError && err.orphanUri) {
          void trackTempFileUri(acct, err.orphanUri);
        }
        const prevPhoto = photoRef.current;
        set(NO_PHOTO);
        setPrepError(tr('Could not prepare the photo for scanning. Please try again.', '스캔할 사진을 준비하지 못했어요. 다시 시도해 주세요.'));
        if (a.uri !== captureRef.current) {
          void cleanupTempFileUri(acct, a.uri, { trackOnFailure: true });
        }
        if (prevPhoto && prevPhoto !== captureRef.current) {
          void cleanupTempFileUri(acct, prevPhoto);
        }
      }
    } catch {
      if (!isInvalidContext()) {
        setPrepError(tr('Could not open the photo. Please try again.', '사진을 불러오지 못했어요. 다시 시도해 주세요.'));
      }
    } finally {
      if (activeOpRef.current === opId) {
        activeOpRef.current = null;
        if (mountedRef.current) setLoadingPhoto(false);
      }
    }
  };

  // 사진 불러오기 취소 — 작업 번호를 비우면 늦게 도착한 사진은 위의 무효 검사에서 파일째 버려진다.
  const cancelPick = () => {
    activeOpRef.current = null;
    setLoadingPhoto(false);
  };

  const pickPhoto = () => {
    if (activeTabRef.current !== 'scan' || st.scanning || activeOpRef.current !== null) return;
    if (!signedIn) { goLogin(); return; }
    if (aiConsent !== 'granted') {
      setPendingConsent('photo');
      return;
    }
    void runPickPhoto();
  };

  // 셔터 — 촬영한 사진(또는 고른 사진의 선택 영역)을 긴 변 최대 1568px JPEG 0.8 로 준비한 뒤 스캔 시작.
  // 리사이즈 실패 시 원본을 조용히 전송하지 않고 다시 시도 안내를 띄운다.
  const runShutter = async () => {
    if (activeTabRef.current !== 'scan' || st.scanning || activeOpRef.current !== null) return;
    const opId = ++opSeqRef.current;
    activeOpRef.current = opId;
    setPrepError(null);
    const acct = accountId(profileRef.current);
    const startEpoch = getSessionEpoch();
    const startVisitGen = scanVisitGenRef.current;
    const isSessionOrTabInvalid = () =>
      !mountedRef.current ||
      activeTabRef.current !== 'scan' ||
      scanVisitGenRef.current !== startVisitGen ||
      getSessionEpoch() !== startEpoch ||
      accountId(profileRef.current) !== acct;
    const isInvalidContext = () => isSessionOrTabInvalid() || activeOpRef.current !== opId;
    const isStale = () => isInvalidContext() || getAiConsent() !== 'granted';
    let cap: string | null = null;
    let b64: string | null = null;
    let shouldStart = false;
    let cleanupAfterStart: (() => void) | null = null;
    try {
      if (st.camOn && !st.photo) {
        setShot(null);
        setPreparing(true);
        let p: { uri?: string; width?: number; height?: number } | undefined;
        try {
          p = await camRef.current?.takePictureAsync({ quality: 0.9, base64: false });
        } catch {
          p = undefined;
        }
        if (!p?.uri) {
          if (!isInvalidContext()) {
            setPrepError(tr('Could not capture the photo. Please try again.', '사진을 촬영하지 못했어요. 다시 시도해 주세요.'));
          }
          return;
        }
        if (isStale()) {
          void deleteAppCacheFileUri(p.uri);
          return;
        }

        setShot(p.uri);
        try {
          const prepared = await prepareScanImage(p.uri, { width: p.width, height: p.height });
          const preparedIsCache = await isAppCacheFileUri(prepared.uri);
          if (isStale()) {
            if (p.uri !== prepared.uri) void deleteAppCacheFileUri(p.uri);
            void deleteAppCacheFileUri(prepared.uri);
            return;
          }
          const prevCapture = captureRef.current;
          if (preparedIsCache) void trackTempFileUri(acct, prepared.uri);
          cap = prepared.uri;
          b64 = prepared.base64;
          shouldStart = true;
          const rawUri = p.uri;
          cleanupAfterStart = () => {
            if (rawUri !== prepared.uri) void cleanupTempFileUri(acct, rawUri, { trackOnFailure: true });
            if (prevCapture && prevCapture !== prepared.uri && prevCapture !== photoRef.current) {
              void cleanupTempFileUri(acct, prevCapture);
            }
          };
        } catch (err) {
          if (isInvalidContext()) {
            void deleteAppCacheFileUri(p.uri);
            return;
          }
          if (err instanceof ScanImagePrepareError && err.orphanUri) {
            void trackTempFileUri(acct, err.orphanUri);
          }
          void cleanupTempFileUri(acct, p.uri, { trackOnFailure: true });
          setPrepError(tr('Could not prepare the photo for scanning. Please try again.', '스캔할 사진을 준비하지 못했어요. 다시 시도해 주세요.'));
          return;
        }
      } else if (st.photo) {
        // 전송 직전 사진을 고른 계정·세션 epoch 가 현재와 일치하는지 확인해 다르면 보내지 않고 정리한다.
        const owner = photoOwnerRef.current;
        if (!owner || owner.accountId !== acct || owner.epoch !== startEpoch) {
          const stalePhoto = st.photo;
          set(NO_PHOTO);
          if (owner?.accountId) void cleanupTempFileUri(owner.accountId, stalePhoto);
          return;
        }
        const source = st.photo;
        const box = st.photoCrop;
        setPreparing(true);
        try {
          const prepared = await prepareScanImage(source, {
            ...st.photoSize,
            crop: st.photoSize && box && !isFullCrop(box) ? cropToPixels(box, st.photoSize) : null,
          });
          const preparedIsCache = await isAppCacheFileUri(prepared.uri);
          // 모든 await 뒤 캐시 판정 결과와 무관하게 유효성을 먼저 확인한다. 무효면 고른 사진은 보존하고 새 파일만 버린다.
          if (isStale()) {
            if (prepared.uri !== source) void deleteAppCacheFileUri(prepared.uri);
            return;
          }
          const prevCapture = captureRef.current;
          if (preparedIsCache) void trackTempFileUri(acct, prepared.uri);
          cap = prepared.uri;
          b64 = prepared.base64;
          shouldStart = true;
          // 고른 사진(source)은 영역을 다시 맞출 수 있게 남기고, 이전에 보낸 조각만 지운다.
          cleanupAfterStart = () => {
            if (prevCapture && prevCapture !== prepared.uri && prevCapture !== source) {
              void cleanupTempFileUri(acct, prevCapture);
            }
          };
        } catch (err) {
          if (isInvalidContext()) return;
          if (err instanceof ScanImagePrepareError && err.orphanUri) {
            void trackTempFileUri(acct, err.orphanUri);
          }
          setPrepError(tr('Could not prepare the photo for scanning. Please try again.', '스캔할 사진을 준비하지 못했어요. 다시 시도해 주세요.'));
          return;
        }
      } else {
        shouldStart = true;
      }
    } finally {
      if (activeOpRef.current === opId) {
        activeOpRef.current = null;
        if (mountedRef.current) setPreparing(false);
      }
    }
    if (shouldStart && !isSessionOrTabInvalid() && getAiConsent() === 'granted') {
      startScan(b64, cap);
      cleanupAfterStart?.();
    }
  };

  const onShutter = () => {
    if (activeTabRef.current !== 'scan' || st.scanning || activeOpRef.current !== null) return;
    if (!signedIn) { goLogin(); return; }
    if (aiConsent !== 'granted') {
      setPendingConsent('shutter');
      return;
    }
    void runShutter();
  };

  const backToCamera = () => {
    if (st.scanning || activeOpRef.current !== null) return;
    setPrepError(null);
    discardScanPhoto();
    void startCam();
  };

  // Android 뒤로가기 — 자르는 중에는 우주 탭 대신 카메라로 돌아간다(위에 다른 화면·결과창이 떠 있으면 그것부터 닫게 둔다)
  const cropping = isCropping(st) && !st.page && !st.scanResultOn && !st.emailVerify;
  const backRef = useRef(() => {});
  backRef.current = () => { if (loadingPhoto) cancelPick(); else backToCamera(); };
  useEffect(() => {
    if (Platform.OS !== 'android' || !cropping) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { backRef.current(); return true; });
    return () => sub.remove();
  }, [cropping]);

  // 결과창에서 고른 동작(다른 사진·같은 영역 재시도·카메라 켜기)을 스캔 화면이 떠 있을 때 이어서 실행한다.
  useEffect(() => {
    if (!st.scanIntent || st.tab !== 'scan') return;
    const intent = st.scanIntent;
    set({ scanIntent: null });
    if (intent === 'camera') void startCam();
    else if (intent === 'pick') pickPhoto();
    else onShutter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.scanIntent, st.tab]);

  const handleConsentAgree = async () => {
    const action = pendingConsent;
    setPendingConsent(null);
    setDeclinedBanner(false);
    setPrepError(null);
    await setAiConsent('granted');
    if (action === 'photo') void runPickPhoto();
    else if (action === 'shutter') void runShutter();
  };

  const handleConsentDecline = async () => {
    setPendingConsent(null);
    setPrepError(null);
    await setAiConsent('denied');
    setDeclinedBanner(true);
  };

  // 사진을 고르면 카메라 대신 자르기 화면을 보여 준다
  const photoMode = st.photo != null && st.photoSize != null;
  const showCam = signedIn && st.camOn && !photoMode;
  // 촬영한 뒤 결과창을 닫을 때까지 카메라 위에 덮어 둘 사진. 원본은 전송을 시작하면 파일이 지워지므로 전송한 사진(capture)을 그 위에 겹친다.
  const sent = st.scanning || st.scanReady || st.scanResultOn;
  const frozen = photoMode ? [] : [preparing || sent ? shot : null, sent ? st.capture : null].filter((u): u is string => !!u);
  const wholePhoto = isFullCrop(st.photoCrop);
  const busy = st.scanning || preparing || loadingPhoto;
  const captionText = showCam
    ? tr('Line the label up inside the frame', '라벨을 프레임 안에 맞춰 주세요')
    : st.camErr === 'denied'
      ? tr('Camera access is denied — allow camera permission in Settings', '카메라 접근이 거부되었어요 — 설정에서 카메라 권한을 허용해 주세요')
      : st.camErr === 'nocam'
        ? tr('No camera device found', '카메라를 찾을 수 없어요')
        : st.camErr === 'busy'
          ? tr('Another app is using the camera', '다른 앱이 카메라를 사용 중이에요')
          : st.camErr === 'unsupported'
            ? tr('This device does not support the camera', '이 기기는 카메라를 지원하지 않아요')
            : tr('Connecting to camera…', '카메라 연결 중…');
  const showCamActions = !st.camOn && !!st.camErr;
  const showRetry = !!st.camErr && st.camErr !== 'unsupported';
  // 준비 오류·AI 동의 거부 안내 — 카메라 화면에서는 뷰파인더 위, 자르기 화면에서는 버튼 위에 둔다(상자를 가리지 않게)
  const notices = (
    <>
      {prepError && (
        <View style={{ alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: 14, borderRadius: 14, backgroundColor: 'rgba(6,7,11,0.82)', borderWidth: 1, borderColor: 'rgba(248,247,255,0.18)' }}>
          <T style={{ fontSize: 12, color: '#f6f4f0', textAlign: 'center', lineHeight: 17 }}>
            {prepError}
          </T>
        </View>
      )}
      {(declinedBanner || aiConsent === 'denied') && (
        <View style={{ alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: 14, borderRadius: 14, backgroundColor: 'rgba(6,7,11,0.78)', borderWidth: 1, borderColor: 'rgba(248,247,255,0.14)' }}>
          <T style={{ fontSize: 12, color: C.muted, textAlign: 'center', lineHeight: 17 }}>
            {tr('AI label scan is off. Search for bottles by name instead.', '외부 AI 라벨 스캔을 거부해 사진을 전송하지 않아요. 이름 검색으로 바틀을 찾아보세요.')}
          </T>
          <CamBtn label={tr('Search by name', '이름으로 검색하기')} onPress={goNameSearch} />
        </View>
      )}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      {/* 헤더 — 자르는 중에는 한 줄로 줄여 사진을 크게 보여 준다 */}
      {photoMode ? (
        <View style={{ paddingTop: insets.headerTop - 8, paddingLeft: 10, paddingRight: 10 + insets.headerRight, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Btn kind="ghost" disabled={busy} label={tr('‹ Camera', '‹ 카메라')} onPress={backToCamera} />
          </View>
          <T sb accessibilityRole="header" style={{ fontSize: 16 }}>{tr('Select label', '라벨 선택')}</T>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Btn kind="ghost" disabled={busy || wholePhoto} label={tr('Reset', '초기화')} onPress={() => set({ photoCrop: null })} textStyle={{ color: C.accent700 }} />
          </View>
        </View>
      ) : (
      <View style={{ paddingTop: insets.headerTop, paddingLeft: 20, paddingRight: 20 + insets.headerRight, paddingBottom: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Overline>Bottle Universe</Overline>
          <T style={{ fontSize: 10, letterSpacing: 10 * 0.06, color: ink(55) }}>{frozen.length ? 'PHOTO' : showCam ? 'LIVE' : ''}</T>
        </View>
        <T sb style={{ fontSize: 28, letterSpacing: -0.6, marginTop: 9, marginBottom: 2 }}>{tr('Label Scanner', '라벨 스캐너')}</T>
        <T style={{ fontSize: 14, color: C.muted }}>
          {signedIn ? tr('Frame the label, then tap the shutter.', '라벨을 맞추고 촬영 버튼을 누르세요.') : tr('Take a photo of a label to find the bottle.', '라벨을 찍으면 어떤 바틀인지 찾아 줘요.')}
        </T>
        {/* 스캔 기록은 서버 계정에 있어 로그인한 계정만 */}
        {isSignedIn(st.profile) && (
          <RoundBtn label={tr('Scan history', '스캔 기록')} onPress={() => set({ page: 'scans' })} style={{ position: 'absolute', right: 20 + insets.headerRight, top: insets.headerTop + 24 }}>
            <HistoryIcon size={20} color={C.text} />
          </RoundBtn>
        )}
      </View>
      )}

      {/* 뷰파인더 */}
      <View style={{ flex: 1, marginTop: photoMode ? 6 : 12, marginHorizontal: photoMode ? 0 : 16, minHeight: 180, borderRadius: photoMode ? 0 : radius, overflow: 'hidden' }}>
        {!photoMode && <LinearGradient
          colors={['#101018', '#302833', '#0e0e14']} locations={[0, 0.55, 1]}
          start={{ x: 0.33, y: 0.03 }} end={{ x: 0.67, y: 0.97 }}
          style={StyleSheet.absoluteFill}
        />}
        {showCam && (
          <CameraView
            ref={camRef}
            facing="back"
            selectedLens={selectedLens}
            active={st.tab === 'scan' && showCam}
            style={StyleSheet.absoluteFill}
            onCameraReady={handleCameraReady}
            onAvailableLensesChanged={handleLensesChanged}
            onMountError={() => set({ camOn: false, camErr: 'nocam' })}
          />
        )}
        {[...new Set(frozen)].map((uri) => (
          <Image key={uri} source={{ uri }} resizeMode="cover" fadeDuration={0} accessibilityLabel={tr('Captured photo', '촬영한 사진')} style={StyleSheet.absoluteFill} />
        ))}
        {photoMode && (
          <PhotoCropper
            uri={st.photo!} size={st.photoSize!} crop={st.photoCrop ?? FULL_CROP} disabled={busy}
            onChange={(box) => set({ photoCrop: isFullCrop(box) ? null : box })}
          />
        )}
        {!showCam && !photoMode && <MockBottle />}

        {!photoMode && <FrameGuide />}

        {st.scanning && <ScanLine />}
        {st.scanning && (
          <Rise duration={300} style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}>
            <ScanProgress startedAt={st.scanStartedAt} onCancel={cancelScan} />
          </Rise>
        )}

        {signedIn && !st.scanning && !photoMode && !loadingPhoto && !frozen.length && (
          <View style={{ position: 'absolute', bottom: 14, left: 0, right: 0, alignItems: 'center', gap: 10 }}>
            {showCam && lensOptions.length > 1 && (
              <View
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 4, padding: 3, borderRadius: 20,
                  backgroundColor: 'rgba(6,7,11,0.58)', borderWidth: 1, borderColor: 'rgba(248,247,255,0.16)',
                }}
              >
                {lensOptions.map((opt) => {
                  const active = selectedLens === opt.type;
                  const lbl = opt.label();
                  return (
                    <Pressable
                      key={opt.type}
                      accessibilityRole="button"
                      accessibilityLabel={lbl}
                      accessibilityState={{ selected: active }}
                      onPress={() => setSelectedLens(opt.type)}
                      style={({ pressed }) => [
                        {
                          minWidth: 40, height: 30, paddingHorizontal: 10, borderRadius: 15,
                          alignItems: 'center', justifyContent: 'center',
                          backgroundColor: active ? C.accent : 'transparent',
                        },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <T sb style={{ fontSize: 12, color: active ? C.night : '#f6f4f0' }}>{lbl}</T>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <T
              style={{
                textAlign: 'center', fontSize: 13, paddingHorizontal: 20,
                color: 'rgba(246,244,240,0.72)',
                textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
              }}
            >
              {captionText}
            </T>
            {notices}
            {showCamActions && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {showRetry && (
                  <CamBtn
                    label={tr('Reconnect camera', '카메라 다시 연결')}
                    onPress={() => {
                      set({ camErr: null });
                      void startCam();
                    }}
                  />
                )}
                <CamBtn label={tr('Scan from photo', '사진으로 스캔')} onPress={() => void pickPhoto()} />
              </View>
            )}
          </View>
        )}

        {loadingPhoto && (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: paper(72) }]}>
            <ActivityIndicator color={C.accent} />
            <T accessibilityLiveRegion="polite" style={{ fontSize: 14 }}>{tr('Loading photo…', '사진 불러오는 중…')}</T>
            <CamBtn label={tr('Cancel', '취소')} onPress={cancelPick} />
          </View>
        )}
      </View>

      {photoMode ? (
        // 자르기 화면 조작 — 셔터 대신 무엇을 보내는지 적힌 버튼. 스캔을 시작하면 이 자리에 탭 바가 다시 나오므로,
        // 사진 크기가 바뀌지 않게 자리는 그대로 두고 보이지만 않게 한다.
        <View
          pointerEvents={st.scanning ? 'none' : 'auto'} accessibilityElementsHidden={st.scanning} importantForAccessibility={st.scanning ? 'no-hide-descendants' : 'auto'}
          style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: insets.bottom + 6, gap: 4, opacity: st.scanning ? 0 : 1 }}
        >
          {!st.scanning && notices}
          <Btn
            block disabled={busy}
            label={preparing ? tr('Preparing photo…', '사진 준비 중…') : wholePhoto ? tr('Scan whole photo', '사진 전체 스캔') : tr('Scan this area', '이 부분 스캔')}
            onPress={onShutter}
          />
          <Btn kind="ghost" disabled={busy} label={tr('Choose another photo', '다른 사진 고르기')} onPress={pickPhoto} style={{ alignSelf: 'center' }} />
        </View>
      ) : !signedIn ? (
        // 로그인 전 — 셔터 자리에서 찍기 전에 먼저 알린다. 로그인하지 않아도 되는 이름 검색을 함께 둔다
        <View style={{ paddingTop: 16, paddingHorizontal: 22, paddingBottom: insets.bottom + 80, gap: 4 }}>
          <T style={{ fontSize: 14, lineHeight: 20, color: C.muted, textAlign: 'center', marginBottom: 10 }}>
            {tr('Log in to scan labels. You can search by name without logging in.', '라벨 스캔은 로그인하면 쓸 수 있어요.\n이름 검색은 로그인하지 않아도 돼요.')}
          </T>
          {!st.profile?.sub && BU.drunk.size > 0 && (
            <T style={{ fontSize: 12, lineHeight: 17, color: C.muted, textAlign: 'center', marginTop: -6, marginBottom: 10 }}>
              {tr('Tastings you logged before signing in don’t move to your account.', '로그인하기 전에 남긴 시음 기록은 계정으로 옮겨지지 않아요.')}
            </T>
          )}
          <Btn block label={tr('Log in', '로그인하기')} onPress={goLogin} />
          <Btn kind="ghost" label={tr('Search by name', '이름으로 검색하기')} onPress={goNameSearch} style={{ alignSelf: 'center' }} />
        </View>
      ) : (
      <>
      {/* 셔터 */}
      <View style={{ paddingTop: 16, paddingBottom: insets.bottom + 80, alignItems: 'center', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void pickPhoto()} style={{ flex: 1, alignItems: 'center', paddingVertical: 14 }}>
          <T style={{ color: C.accent700 }}>{tr('Photos', '사진첩')}</T>
        </Pressable>
        <Pressable
          accessibilityRole="button" accessibilityLabel={tr("Scan a label", "라벨 스캔")}
          onPress={() => void onShutter()}
          disabled={busy}
          style={({ pressed }) => [
            { width: 64, height: 64, borderRadius: 32, borderWidth: 2.5, borderColor: C.accent, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
            busy && { opacity: 0.45 },
            pressed && !busy && { transform: [{ scale: 0.94 }] },
          ]}
        >
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.accent }} />
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={goNameSearch} style={{ flex: 1, alignItems: 'center', paddingVertical: 14 }}>
          <T style={{ color: C.accent700 }}>{tr('Search', '이름 검색')}</T>
        </Pressable>
        </View>
        <T style={{ fontSize: 12, color: C.muted }}>
          {st.scanning ? tr('Recognizing…', '인식 중…') : preparing ? tr('Preparing photo…', '사진 준비 중…') : tr('Tap to identify label', '눌러서 라벨 인식')}
        </T>
      </View>
      </>
      )}

      <AiConsentModal
        visible={pendingConsent !== null}
        context="scan"
        onAgree={() => { void handleConsentAgree(); }}
        onDecline={() => { void handleConsentDecline(); }}
        onClose={() => setPendingConsent(null)}
      />
    </View>
  );
}
