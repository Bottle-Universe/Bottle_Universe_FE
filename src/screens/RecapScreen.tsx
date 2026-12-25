// 내 우주 영상 — 고르기(우주가 비치는 아래 시트) → 만드는 중 → 미리보기(저장·공유).
// 영상과 별 지도는 이 기기에서 만들고, 사용자가 저장하거나 공유할 때만 앱 밖으로 나간다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, AppState, Easing, FlatList, Image, Linking, Pressable, ScrollView, Share, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useVideoPlayer, VideoView } from 'expo-video';
import BuVideo from '../../modules/bu-video';
import { Btn, CLOSE_BAR_H, CloseBar, T } from '../components/ui';
import { BadgeStarIcon, PlayIcon } from '../components/Icons';
import { Cosmos } from '../components/Cosmos';
import { ease, motionReduced, Reveal } from '../components/Motion';
import { isFavorite } from '../collection/favorites';
import { BU } from '../data/bottles';
import type { TastedRecord } from '../data/bottles';
import { clearRecap, makeRecap } from '../recap/make';
import type { Recap } from '../recap/make';
import { byCare, kind, LOVED_MAX, short } from '../recap/names';
import { useBU } from '../state/store';
import { C, CAT_INK, ink, paper, radius, shadow } from '../theme/tokens';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { tr } from '../i18n';

type Step = 'setup' | 'making' | 'ready' | 'failed';

export default function RecapScreen() {
  const { st, set } = useBU();
  const records = useMemo(() => BU.tastedList(), [st.dataVersion]);
  const [step, setStep] = useState<Step>('setup');
  const [names, setNames] = useState(true);
  const [picked, setPicked] = useState(() => byCare(records).slice(0, LOVED_MAX).map((r) => r.id));
  const [progress, setProgress] = useState(0);
  const [recap, setRecap] = useState<Recap | null>(null);
  const job = useRef<ReturnType<typeof makeRecap> | null>(null);
  const loved = picked.map((id) => records.find((r) => r.id === id)).filter((r): r is TastedRecord => !!r);

  const stop = () => { job.current?.cancel(); job.current = null; };
  useEffect(() => () => { stop(); clearRecap(); }, []);
  const close = () => set({ page: null });

  const make = () => {
    setProgress(0);
    setStep('making');
    const mine = job.current = makeRecap({ records, loved: loved.map((r) => r.id), names, onProgress: setProgress });
    mine.done.then((made) => {
      if (job.current !== mine || !made) return; // 취소했거나 화면을 닫았다
      setRecap(made);
      setStep('ready');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, () => { if (job.current === mine) setStep('failed'); });
  };

  // 시트는 뒤에 그대로 둔다 — 밤하늘이 그 위로 덮였다가, 취소하면 고르던 상태로 돌아온다
  return (
    <>
      <Setup records={records} names={names} onNames={setNames} loved={loved} onLoved={setPicked} onClose={close} onMake={make} />
      {step !== 'setup' && (
        <Stage>
          {step === 'making' && <Making progress={progress} onCancel={() => { stop(); setStep('setup'); }} />}
          {step === 'ready' && recap && <Ready recap={recap} onClose={close} onEdit={() => setStep('setup')} />}
          {step === 'failed' && (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 }}>
              <T sb style={{ fontSize: 20 }}>{tr('Could not make the video', '영상을 만들지 못했어요')}</T>
              <T style={{ fontSize: 14, color: C.muted, marginBottom: 14 }}>{tr('Please try again in a moment.', '잠시 뒤 다시 시도해 주세요.')}</T>
              <Btn label={tr('Try again', '다시 시도')} onPress={make} />
              <Btn kind="ghost" label={tr('Close', '닫기')} onPress={close} />
            </View>
          )}
        </Stage>
      )}
    </>
  );
}

// 화면 전체를 덮는 밤하늘. 만들기부터 미리보기까지 배경을 그대로 이어 간다
function Stage({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: 320, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: C.night, opacity: v }]}>
      <Cosmos />
      {children}
    </Animated.View>
  );
}

// ── 고르기 ──────────────────────────────────────────────

function Setup({ records, names, onNames, loved, onLoved, onClose, onMake }: {
  records: TastedRecord[]; names: boolean; onNames: (v: boolean) => void;
  loved: TastedRecord[]; onLoved: (ids: string[]) => void; onClose: () => void; onMake: () => void;
}) {
  const { bottom } = useAtlasInsets();
  const [picking, setPicking] = useState(false);
  const back = picking ? () => setPicking(false) : onClose;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: 260, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <View accessibilityViewIsModal style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paper(50), opacity: v }]}>
        <Pressable accessible={false} style={{ flex: 1 }} onPress={back} />
      </Animated.View>
      <Animated.View style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '80%', paddingBottom: bottom + 6,
        backgroundColor: C.sheet, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderBottomWidth: 0, borderColor: C.neutral200, ...shadow.lg,
        opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [motionReduced() ? 0 : 40, 0] }) }],
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 20, paddingRight: 12, paddingTop: 12, paddingBottom: 6 }}>
          <T sb style={{ flex: 1, fontSize: 17 }}>{picking ? tr(`Stars I treasure ${loved.length}/${LOVED_MAX}`, `내가 아끼는 별 ${loved.length}/${LOVED_MAX}`) : tr('My universe video', '내 우주 영상')}</T>
          <Btn kind="ghost" label={picking ? tr('Done', '완료') : tr('Close', '닫기')} onPress={back} />
        </View>
        {picking ? <Picker records={records} loved={loved} onLoved={onLoved} /> : (
          <View style={{ paddingHorizontal: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
              <View style={{ flex: 1 }}>
                <T sb style={{ fontSize: 15 }}>{tr('Show drink names', '술 이름 보이기')}</T>
                <T style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>
                  {names ? tr('Also makes a star map with every name', '모든 이름을 담은 별 지도도 함께 만들어요') : tr('Shows only types and countries', '주종과 나라만 보여요')}
                </T>
              </View>
              <Switch value={names} onValueChange={onNames} trackColor={{ false: C.neutral300, true: C.gold }} style={{ alignSelf: 'center' }} accessibilityLabel={tr('Show drink names', '술 이름 보이기')} />
            </View>
            {names && (
              <View style={{ marginTop: 14, borderRadius: radius, backgroundColor: C.card, paddingVertical: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8 }}>
                  <T sb style={{ flex: 1, fontSize: 14, color: C.gold }}>{tr('Stars I treasure', '내가 아끼는 별')}</T>
                  <Btn kind="ghost" label={tr('Change', '바꾸기')} onPress={() => setPicking(true)} textStyle={{ fontSize: 13 }} />
                </View>
                {loved.map((r) => <View key={r.id} style={{ flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 7 }}><Name r={r} /></View>)}
                {!loved.length && <T style={{ fontSize: 13, color: C.muted, paddingHorizontal: 16, paddingBottom: 8 }}>{tr('Pick none to skip this scene', '고르지 않으면 이 장면은 빠져요')}</T>}
              </View>
            )}
            <Btn block label={tr('Make my video', '영상 만들기')} onPress={onMake} style={{ marginTop: 18 }} />
            <T style={{ fontSize: 12, color: C.muted, textAlign: 'center', marginTop: 10 }}>{tr('Made entirely on this iPhone', '이 아이폰 안에서만 만들어져요')}</T>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

// 술 한 줄 — 영상에 나올 짧은 이름 그대로 보여 준다
function Name({ r }: { r: TastedRecord }) {
  return (
    <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: CAT_INK[r.cat] }} />
      <T sb numberOfLines={1} style={{ flex: 1, fontSize: 14.5 }}>{short(r.n, r.cat)}</T>
      {isFavorite(r.id) && <BadgeStarIcon size={12} color={C.gold} />}
      <T numberOfLines={1} style={{ fontSize: 12.5, color: C.muted }}>{kind(r)}</T>
    </View>
  );
}

function Picker({ records, loved, onLoved }: { records: TastedRecord[]; loved: TastedRecord[]; onLoved: (ids: string[]) => void }) {
  const sorted = useMemo(() => byCare(records), [records]);
  const ids = loved.map((r) => r.id);
  return (
    <FlatList data={sorted} keyExtractor={(r) => r.id} extraData={loved} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }} initialNumToRender={14}
      renderItem={({ item }) => {
        const at = ids.indexOf(item.id), on = at >= 0, full = !on && ids.length >= LOVED_MAX;
        return (
          <Pressable disabled={full} onPress={() => onLoved(on ? ids.filter((id) => id !== item.id) : [...ids, item.id])}
            accessibilityRole="checkbox" accessibilityLabel={short(item.n, item.cat)} accessibilityState={{ checked: on, disabled: full }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 50, paddingHorizontal: 20, opacity: full ? 0.38 : pressed ? 0.7 : 1 })}>
            <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 1.5, borderColor: ink(35), backgroundColor: on ? C.gold : 'transparent' }}>
              {on && <T sb style={{ fontSize: 12.5, color: C.night }}>{at + 1}</T>}
            </View>
            <Name r={item} />
          </Pressable>
        );
      }} />
  );
}

// ── 만드는 중 ────────────────────────────────────────────

function Making({ progress, onCancel }: { progress: number; onCancel: () => void }) {
  const { bottom } = useAtlasInsets();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: progress, duration: 300, easing: Easing.linear, useNativeDriver: true }).start(); }, [v, progress]);
  const pct = Math.floor(progress * 100);
  return (
    <>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={tr('Making the video', '영상 만드는 중')} accessibilityValue={{ min: 0, max: 100, now: pct }}
          style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center', marginBottom: 30 }}>
          <Ring v={v} />
          <T sb style={{ fontSize: 32, fontVariant: ['tabular-nums'] }}>{`${pct}%`}</T>
        </View>
        <T sb style={{ fontSize: 21 }}>{tr('Capturing your universe', '우주를 담는 중')}</T>
        <T style={{ fontSize: 14, color: C.muted, marginTop: 8 }}>{tr('Keep this screen open for a moment', '잠시만 이 화면을 켜 두세요')}</T>
      </View>
      <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={onCancel} style={{ alignSelf: 'center', marginBottom: bottom + 18 }} />
    </>
  );
}

// 진행 링 — 반원 두 개를 돌려 채운다. 회전은 네이티브가 맡아, JS 가 영상을 그리느라 바빠도 끊기지 않는다.
const RING = 156;
function Ring({ v }: { v: Animated.Value }) {
  const half = (side: 'left' | 'right') => {
    const rotate = v.interpolate({ inputRange: [0, 0.5, 1], outputRange: side === 'right' ? ['-180deg', '0deg', '0deg'] : ['-180deg', '-180deg', '0deg'] });
    const clip = { position: 'absolute', top: 0, [side]: 0, width: RING / 2, height: RING, overflow: 'hidden' } as const;
    return (
      <View style={clip}>
        <Animated.View style={{ position: 'absolute', top: 0, [side]: 0, width: RING, height: RING, transform: [{ rotate }] }}>
          <View style={clip}>
            <View style={{ position: 'absolute', top: 0, [side]: 0, width: RING, height: RING, borderRadius: RING / 2, borderWidth: 5, borderColor: C.gold }} />
          </View>
        </Animated.View>
      </View>
    );
  };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: RING / 2, borderWidth: 5, borderColor: C.neutral200 }]} />
      {half('right')}
      {half('left')}
    </View>
  );
}

// ── 미리보기 ─────────────────────────────────────────────

function Ready({ recap, onClose, onEdit }: { recap: Recap; onClose: () => void; onEdit: () => void }) {
  const { bottom } = useAtlasInsets();
  const { width, height } = useWindowDimensions();
  const [map, setMap] = useState(false); // 영상 | 별 지도
  const [page, setPage] = useState(0);
  const [saved, setSaved] = useState({ video: false, map: false });
  const [busy, setBusy] = useState(false);
  const { video, posters } = recap;
  const tabs = posters.length > 0;
  const h = Math.min(height - CLOSE_BAR_H - (tabs ? 56 : 0) - (bottom + 90), ((width - 44) * 16) / 9), w = (h * 9) / 16;
  const done = map ? saved.map : saved.video;

  const save = async () => {
    setBusy(true);
    try {
      for (const uri of map ? posters : [video]) await BuVideo!.save(uri, !map);
      setSaved((s) => ({ ...s, [map ? 'map' : 'video']: true }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      if ((e as { code?: string }).code === 'ERR_PHOTOS_DENIED') {
        Alert.alert(tr('Allow access to Photos', '사진 접근을 허용해 주세요'), tr('Turn on Photos for Bottle Universe in Settings to save.', '설정에서 사진 추가를 허용하면 저장할 수 있어요.'), [
          { text: tr('Cancel', '취소'), style: 'cancel' },
          { text: tr('Open Settings', '설정 열기'), onPress: () => { Linking.openSettings().catch(() => {}); } },
        ]);
      } else Alert.alert(tr('Could not save', '저장하지 못했어요'), tr('Check your storage and try again.', '저장 공간을 확인하고 다시 시도해 주세요.'));
    } finally { setBusy(false); }
  };

  return (
    <Reveal style={{ flex: 1 }}>
      <CloseBar onPress={busy ? () => {} : onClose} right={<Btn kind="ghost" label={tr('Change', '바꾸기')} disabled={busy} onPress={onEdit} />} />
      {tabs && (
        <View accessibilityRole="tablist" style={{ alignSelf: 'center', flexDirection: 'row', padding: 3, borderRadius: radius, backgroundColor: C.card, marginTop: 4, marginBottom: 12 }}>
          {[false, true].map((v) => (
            <Pressable key={String(v)} onPress={() => setMap(v)} accessibilityRole="tab" accessibilityState={{ selected: map === v }}
              style={{ minWidth: 104, minHeight: 37, alignItems: 'center', justifyContent: 'center', borderRadius: radius - 3, backgroundColor: map === v ? C.accent100 : 'transparent' }}>
              <T sb style={{ fontSize: 14, color: map === v ? C.accent800 : ink(60) }}>{v ? tr('Star map', '별 지도') : tr('Video', '영상')}</T>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ width: w, height: h, borderRadius: 18, borderWidth: 1, borderColor: C.neutral200, overflow: 'hidden', backgroundColor: C.night }}>
          {/* 영상은 별 지도를 보는 동안에도 남겨 둔다 — 돌아왔을 때 검은 화면이 스치지 않게 */}
          <Player uri={video} on={!map} />
          {map && (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={StyleSheet.absoluteFill}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / w))}>
              {posters.map((uri) => <Image key={uri} source={{ uri }} fadeDuration={0} style={{ width: w, height: h }} accessibilityLabel={tr('My Star Map', '나의 별 지도')} />)}
            </ScrollView>
          )}
          {map && posters.length > 1 && (
            <View pointerEvents="none" style={{ position: 'absolute', bottom: 10, alignSelf: 'center', flexDirection: 'row', gap: 6 }}>
              {posters.map((uri, i) => <View key={uri} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink(i === page ? 95 : 35) }} />)}
            </View>
          )}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 22, paddingBottom: bottom + 14 }}>
        <Btn kind="secondary" block disabled={busy || done} onPress={save} style={{ flex: 1 }}
          label={done ? tr('Saved', '저장됨') : map && posters.length > 1 ? tr('Save all', '모두 저장') : tr('Save', '저장')} />
        <Btn block onPress={() => { Share.share({ url: map ? posters[page] : video }).catch(() => {}); }} style={{ flex: 1.5 }} label={tr('Share', '공유하기')} />
      </View>
    </Reveal>
  );
}

function Player({ uri, on }: { uri: string; on: boolean }) {
  const [paused, setPaused] = useState(motionReduced);
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = true; p.keepScreenOnWhilePlaying = false; });
  useEffect(() => {
    const sync = () => { if (on && !paused && AppState.currentState === 'active') player.play(); else player.pause(); };
    sync();
    const app = AppState.addEventListener('change', sync); // 공유하러 다른 앱에 다녀오면 이어서 재생한다
    return () => app.remove();
  }, [player, on, paused]);
  return (
    <Pressable onPress={() => setPaused((p) => !p)} accessibilityRole="button" accessibilityLabel={paused ? tr('Play', '재생') : tr('Pause', '일시정지')}
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} playsInline allowsVideoFrameAnalysis={false} />
      </View>
      {paused && (
        <View pointerEvents="none" style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: paper(60) }}>
          <PlayIcon size={28} color={C.text} />
        </View>
      )}
    </Pressable>
  );
}
