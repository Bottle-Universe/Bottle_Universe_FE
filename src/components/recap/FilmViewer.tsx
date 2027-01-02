// 다 만든 영상 보기 — 한 편을 처음부터 끝까지 이어서 되풀이해 보여 준다. 누르면 멈추고, 다시 누르면 이어진다.
// 위에서 이미지로 바꾸면 장면마다 남겨 둔 한 장을 넘겨 본다. 아래에 떠 있는 버튼은 지금 보이는 것을 저장하고 공유한다.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Alert, Animated, AppState, Easing, Linking, PanResponder, Platform, Pressable, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { PanResponderGestureState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BuVideo from '../../../modules/bu-video';
import { tr } from '../../i18n';
import { silence } from '../../recap/make';
import type { Recap } from '../../recap/make';
import { C, paper } from '../../theme/tokens';
import { CheckIcon, CloseIcon, PlayIcon, SaveIcon, ShareIcon, SoundIcon } from '../Icons';
import { FadePresence, Hideable, Leaving, motionReduced, Tone } from '../Motion';
import { T } from '../ui';
import { GLASS_H, GlassBtn } from './GlassBtn';

export const SHOW_MS = 460; // 만드는 중에서 여기로 넘어오는 시간
const FOOT = GLASS_H + 12, SIDE = 12, EDGE = 20; // 아래 버튼과 그 밑의 여백 · 양옆의 여백 · 버튼의 양옆
const TAIL = 0.05; // 아래로 이어 붙이는 영상의 맨 끝(높이에 견준 비율) — 이름표는 들어가지 않는다
const FADE = 260, TICK = 0.25; // 영상과 이미지가 바뀌는 시간(ms) · 어디까지 보았는지 듣는 간격(초)

interface Props {
  recap: Recap;
  saved: string[]; onSaved: (key: string) => void; // 사진 앱에 넣은 것
  onClose: () => void;
}
export function FilmViewer({ recap: { film, long, stills }, saved, onSaved, onClose }: Props) {
  const { top, bottom } = useSafeAreaInsets(), { width, height } = useWindowDimensions(), below = Math.max(10, bottom);
  // 화면 폭을 채우고, 버튼 놓을 자리가 모자라면 줄인다. 조금 모자랄 때는 줄이지 않고 위아래 끝을 살짝 자른다
  const tall = (width * 16) / 9, h = Math.min(height - top - FOOT - below, tall), w = h < tall * 0.975 ? (h * 9) / 16 : width, line = w - SIDE * 2;
  const one = Platform.OS === 'android', head = top + (one ? Math.max(0, height - top - h - FOOT - below) / 2 : 0); // head: 영상이 시작하는 자리. 세로로 긴 Android 화면에서는 남는 자리를 위아래로 나누어 맨 위에 붙지 않게 한다
  const [still, setStill] = useState(false), [at, setAt] = useState(0); // 영상 대신 이미지를 보는지 · 보고 있는 이미지
  const [paused, setPaused] = useState(motionReduced), [muted, setMuted] = useState(false); // 소리를 끄면 저장하고 공유하는 영상에도 소리가 없다
  const [work, setWork] = useState<'save' | 'share' | null>(null), [open, setOpen] = useState(false); // 파일을 다루는 중 · 공유 창이 떠 있는지
  const [settled, setSettled] = useState(false), [front, setFront] = useState(AppState.currentState === 'active');
  const leaving = useContext(Leaving), silent = useRef<Promise<string> | null>(null); // silent: 소리 없는 영상. 처음 쓸 때 한 번만 만든다
  useEffect(() => { const t = setTimeout(() => setSettled(true), SHOW_MS), app = AppState.addEventListener('change', (s) => setFront(s === 'active')); return () => { clearTimeout(t); app.remove(); }; }, []); // 다 떠오른 다음에 재생해 전환이 끊기지 않게 한다

  const player = useVideoPlayer(film, (p) => { p.loop = true; p.muted = muted; p.timeUpdateEventInterval = TICK; });
  const play = settled && front && !leaving && !still && !paused && !open; // 닫아도 화면은 다 물러날 때까지 남아 있다. 소리까지 남지 않게 누른 순간 멈춘다
  useEffect(() => { if (play) player.play(); else player.pause(); }, [player, play]);
  useEffect(() => { player.muted = muted; }, [player, muted]);

  // Android 에서는 재생기 하나가 한 곳에만 그린다. 아래로 이어 붙이는 자리에는 영상 대신 그 장면의 이미지를 놓는다
  const sceneAt = (t: number) => Math.max(0, stills.filter((s) => s.from <= t + 0.01).length - 1), [scene, setScene] = useState(0); // 그때 보이는 장면의 이미지 · 지금 재생하는 장면(Android 에서만 쓴다)
  const clock = useRef(new Animated.Value(0)).current, now = useRef(0); // 얼마나 보았는지(초)
  useEffect(() => {
    const sub = player.addListener('timeUpdate', ({ currentTime: t }) => {
      if (t < now.current) clock.setValue(t); else Animated.timing(clock, { toValue: t, duration: TICK * 1000, easing: Easing.linear, useNativeDriver: true }).start(); // 처음으로 돌아갈 때는 바로 옮긴다
      now.current = t; if (one) setScene(sceneAt(t));
    });
    return () => sub.remove();
  }, [player, clock]);

  const turn = (to: boolean) => { // 영상 ↔ 이미지. 이미지는 보던 장면의 것부터 보여 준다
    if (to === still) return;
    if (to) setAt(sceneAt(now.current));
    setStill(to);
  };
  const step = (by: 1 | -1) => setAt((i) => (i + by + stills.length) % stills.length);
  const swipe = useRef((_g: PanResponderGestureState) => {}); swipe.current = ({ dx, dy }) => { if (dy > 70 && dy > Math.abs(dx)) close(); else if (still && Math.abs(dx) > 36) step(dx < 0 ? 1 : -1); };
  const pan = useRef(PanResponder.create({ onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 16 || g.dy > 16, onPanResponderRelease: (_e, g) => swipe.current(g) })).current;
  const close = () => { if (!work) onClose(); }; // 파일을 다루는 동안 닫아 지워지지 않게 한다

  const file = still ? stills[at].uri : film, key = muted && !still ? `${film}#silent` : file, had = saved.includes(key); // 지금 보이고 들리는 대로 저장하고 공유한다
  const output = async () => {
    if (still || !muted) return file;
    try { return await (silent.current ??= silence(film)); } catch (e) { silent.current = null; throw e; }
  };
  const save = async () => {
    setWork('save');
    try {
      await BuVideo!.save(await output());
      onSaved(key);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_PHOTOS_DENIED') {
        Alert.alert(tr('Allow access to Photos', '사진 접근을 허용해 주세요'), tr('Turn on Photos for Bottle Universe in Settings to save.', '설정에서 사진 추가를 허용하면 저장할 수 있어요.'), [
          { text: tr('Cancel', '취소'), style: 'cancel' },
          { text: tr('Open Settings', '설정 열기'), onPress: () => { Linking.openSettings().catch(() => {}); } },
        ]);
      } else Alert.alert(tr('Could not save', '저장하지 못했어요'), tr('Check your storage and try again.', '저장 공간을 확인하고 다시 시도해 주세요.'));
    } finally { setWork(null); }
  };
  const share = async () => {
    setWork('share');
    const url = await output().catch(() => null);
    setWork(null);
    if (!url) { Alert.alert(tr('Could not share', '공유하지 못했어요'), tr('Check your storage and try again.', '저장 공간을 확인하고 다시 시도해 주세요.')); return; }
    setOpen(true); // 공유 창 뒤에서 소리가 이어지지 않게 멈춰 둔다
    await (BuVideo!.share ? BuVideo!.share(url) : Share.share({ url })).catch(() => { Alert.alert(tr('Could not share', '공유하지 못했어요'), tr('Please try again in a moment.', '잠시 뒤 다시 시도해 주세요.')); }); // 창을 그냥 닫은 것은 실패가 아니다
    setOpen(false);
  };

  const unseen = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
  const picture = ( // 지금 보이는 것
    <>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} playsInline allowsVideoFrameAnalysis={false} surfaceType={one ? 'textureView' : undefined} />
      <FadePresence show={still} duration={FADE} style={StyleSheet.absoluteFill}>
        {/* 화면을 닫으면 지우는 파일이라 디스크에 사본을 남기지 않는다 */}
        <Image source={stills[at].uri} cachePolicy="memory" transition={motionReduced() ? 0 : FADE} contentFit="cover" style={StyleSheet.absoluteFill} />
      </FadePresence>
    </>
  );
  return (
    <View onAccessibilityEscape={close} style={{ flex: 1, paddingTop: head, backgroundColor: C.night, overflow: 'hidden' }}>
      <View style={{ width: w, height: h, alignSelf: 'center', borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: 'hidden' }}>
        <View {...unseen} style={StyleSheet.absoluteFill}>{picture}</View>
        <View {...pan.panHandlers} style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {still ? ([[-1, tr('Previous image', '이전 이미지')], [1, tr('Next image', '다음 이미지')]] as const).map(([by, label]) => (
            <Pressable key={by} onPress={() => step(by)} accessibilityRole="button" accessibilityLabel={label} style={{ flex: by > 0 ? 2 : 1 }} />
          )) : (
            <Pressable onPress={() => setPaused(!paused)} accessibilityRole="button" accessibilityLabel={paused ? tr('Play', '재생') : tr('Pause', '일시정지')} style={{ flex: 1 }} />
          )}
        </View>
        <FadePresence show={paused && !still} duration={160} through style={[StyleSheet.absoluteFill, s.middle]}>
          <View pointerEvents="none" style={[s.middle, { width: 64, height: 64, borderRadius: 32, backgroundColor: paper(60) }]}><PlayIcon size={28} color={C.text} /></View>
        </FadePresence>
        {/* 영상의 맨 위는 늘 비어 있어(scenes.ts) 글자를 가리지 않는다 */}
        <LinearGradient pointerEvents="none" colors={['rgba(6,7,11,0.62)', 'rgba(6,7,11,0)']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 96 }} />
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 4, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingLeft: SIDE - 8, paddingRight: 6 }}>
          <View pointerEvents="box-none" accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row' }}>
            {([[false, tr('Video', '영상')], [true, tr('Images', '이미지')]] as const).map(([k, label]) => (
              <Pressable key={label} onPress={() => turn(k)} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: k === still }} style={s.icon}>
                <Tone on={k === still}>{(on) => <T sb style={{ fontSize: 16, color: on ? C.text : 'rgba(255,255,255,0.56)' }}>{label}</T>}</Tone>
              </Pressable>
            ))}
          </View>
          <View>
            <Hideable hidden={still} out={160} back={200} through>
              <Pressable onPress={() => { setMuted(!muted); if (muted) setPaused(false); }} accessibilityRole="button" accessibilityLabel={muted ? tr('Unmute', '소리 켜기') : tr('Mute', '소리 끄기')}
                accessibilityHint={muted ? undefined : tr('Saves and shares the video without sound', '소리 없는 영상으로 저장하고 공유해요')} style={[s.icon, { flexDirection: 'row', gap: 6 }]}>
                {muted && <T sb style={{ fontSize: 13 }}>{tr('No sound', '소리 없는 영상')}</T>}
                <SoundIcon size={21} color={C.text} off={muted} />
              </Pressable>
            </Hideable>
            <FadePresence show={still} duration={200} through style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'flex-end', paddingRight: 8 }]}>
              <T sb accessibilityLabel={`${stills[at].title}, ${at + 1} / ${stills.length}`} numberOfLines={1} style={{ fontSize: 14, fontVariant: ['tabular-nums'] }}>{`${at + 1} / ${stills.length}`}</T>
            </FadePresence>
          </View>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={tr('Close', '닫기')} style={s.icon}><CloseIcon size={24} color={C.text} /></Pressable>
        </View>
        {/* 얼마나 보았는지 — 맨 위에 두어 아래에는 버튼만 떠 있다. 길이를 늘이지 않고 다 찬 줄을 밀어 넣는다 */}
        <Hideable hidden={still} out={160} back={200} through style={{ position: 'absolute', left: SIDE, right: SIDE, top: 7, height: 2.5, borderRadius: 1.25, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.24)' }}>
          <Animated.View style={{ width: line, height: 2.5, borderRadius: 1.25, backgroundColor: 'rgba(255,255,255,0.88)', transform: [{ translateX: clock.interpolate({ inputRange: [0, long], outputRange: [-line, 0], extrapolate: 'clamp' }) }] }} />
        </Hideable>
      </View>
      {/* 아래쪽 — 영상의 맨 끝을 뒤집어 화면 끝까지 이어 붙이고 서서히 어두워지게 한다. 나뉜 자리 없이 영상 위에 버튼만 떠 있다 */}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginHorizontal: (width - w) / 2, paddingHorizontal: EDGE }}>
        <View {...unseen} style={{ position: 'absolute', left: 0, top: -h, width: w, height: h, transformOrigin: 'bottom', transform: [{ scaleY: -Math.max(1, (height - head - h) / (h * TAIL)) }] }}>
          {one ? <Image source={stills[still ? at : scene].uri} cachePolicy="memory" transition={motionReduced() ? 0 : FADE} contentFit="cover" style={StyleSheet.absoluteFill} /> : picture}
        </View>
        <LinearGradient pointerEvents="none" colors={['rgba(6,7,11,0)', 'rgba(6,7,11,0.3)', 'rgba(6,7,11,0.66)']} locations={[0, 0.45, 1]} style={[StyleSheet.absoluteFill, { top: -h * TAIL }]} />
        <GlassBtn disabled={!!work || had} onPress={save} Icon={had ? CheckIcon : SaveIcon} label={had ? tr('Saved', '저장됨') : still ? tr('Save image', '이미지 저장') : tr('Save video', '영상 저장')} />
        <GlassBtn disabled={!!work} onPress={share} Icon={ShareIcon} label={tr('Share', '공유하기')} />
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  icon: { height: 46, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' }, middle: { alignItems: 'center', justifyContent: 'center' },
});
