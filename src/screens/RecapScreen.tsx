// 내 우주 영상 — 고르기(우주가 비치는 아래 시트) → 만드는 중 → 다 만들면 영상과 장면마다의 이미지를 보기(저장·공유).
// 모두 이 기기에서 만들고, 사용자가 저장하거나 공유할 때만 앱 밖으로 나간다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Btn, T } from '../components/ui';
import { Cosmos } from '../components/Cosmos';
import { motionReduced, Panel, Swap, Veil } from '../components/Motion';
import { Buddy } from '../components/buddy/Buddy';
import { cheer, march, useLife } from '../components/buddy/motion';
import { FOOT } from '../components/buddy/spots';
import type { Path } from '../components/buddy/spots';
import { sprinkle, Trail } from '../components/buddy/Trail';
import { HeroPicker, HeroRow } from '../components/recap/Heroes';
import { FilmViewer, SHOW_MS } from '../components/recap/FilmViewer';
import { getSession } from '../auth';
import { BU } from '../data/bottles';
import type { TastedRecord } from '../data/bottles';
import { heroesOf } from '../recap/heroes';
import { clearRecap, intact, makeRecap, prepare } from '../recap/make';
import type { Cast, Job, Recap } from '../recap/make';
import { useBU } from '../state/store';
import { C, paper, shadow } from '../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../theme/useAtlasInsets';
import { tr } from '../i18n';

type Step = 'setup' | 'making' | 'ready' | 'failed';
const CHOOSE = 3; // 술이 이보다 적으면 주인공을 고를 것이 없다

export default function RecapScreen() {
  const { st, set } = useBU(), { likes } = st;
  const records = useMemo(() => BU.tastedList(), [st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState<Step>('setup'), [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[] | null>(null); // 직접 고른 주인공. null 이면 알아서 고른다
  const heroes = useMemo(() => { const own = picked?.filter((id) => records.some((r) => r.id === id)); return own?.length ? own : heroesOf(records, likes); }, [picked, records, likes]);
  const [made, setMade] = useState<{ recap: Recap; of: Cast } | null>(null); // 다 만든 영상과, 그것을 만들 때 쓴 것
  const [saved, setSaved] = useState<string[]>([]); // 사진 앱에 넣은 것
  const [pct, setPct] = useState(0), v = useRef(new Animated.Value(0)).current, job = useRef<Job | null>(null); // 얼마나 만들었는지
  const ready = !!made && made.of.records === records && made.of.likes === likes && made.of.heroes.join() === heroes.join(); // 그사이 기록이나 좋아요, 주인공이 바뀌었으면 다시 만든다

  const stop = () => { job.current?.cancel(); job.current = null; };
  useEffect(() => { clearRecap(); return () => { stop(); clearRecap(); }; }, []); // 열 때도 지운다 — 보던 중에 앱을 끄면 파일이 남아 있다
  useEffect(() => { prepare({ records, likes, heroes }); }, [records, likes, heroes]); // 고르는 동안 사진을 미리 받아 둔다
  const close = () => set({ page: null });

  const make = () => {
    stop();
    const of: Cast = { records, likes, heroes };
    setMade(null); setPct(0); v.setValue(0); setStep('making');
    const mine: Job = job.current = makeRecap({
      ...of, nickname: getSession()?.user.nickname?.trim() || null,
      onProgress: (ratio) => {
        if (job.current !== mine) return;
        Animated.timing(v, { toValue: ratio, duration: 300, easing: Easing.linear, useNativeDriver: true }).start();
        setPct(Math.floor(ratio * 100));
      },
    });
    mine.done.then((recap) => {
      if (job.current !== mine || !recap) return; // 취소했거나 화면을 닫았으면 버린다
      setMade({ recap, of }); setStep('ready');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }, () => { if (job.current === mine) setStep('failed'); });
  };

  // 시트는 뒤에 그대로 둔다 — 밤하늘이 그 위로 덮였다가, 취소하면 고르던 상태로 돌아온다
  return (
    <>
      <Setup heroes={heroes.flatMap((id) => records.find((r) => r.id === id) ?? [])} onHeroes={records.length < CHOOSE ? undefined : () => { setPicked(heroes); setPicking(true); }} onClose={close} ready={ready} onMake={() => (ready && intact(made.recap) ? setStep('ready') : make())} />
      <Swap id={picking ? 'heroes' : null} modal dy={28} sink={20} ms={360} out={220} style={StyleSheet.absoluteFill}>
        <View style={{ flex: 1, backgroundColor: C.night }}>
          <Cosmos />
          <HeroPicker records={records} likes={likes} picked={picked ?? []} onPick={setPicked} onBack={() => setPicking(false)} />
        </View>
      </Swap>
      <Swap id={step === 'setup' ? null : 'stage'} modal dy={0} sink={0} ms={320} out={240} style={StyleSheet.absoluteFill}>
        {/* 화면 전체를 덮는 밤하늘. 만들기부터 보기까지 배경은 그대로 있고 내용만 넘어간다 */}
        <View style={{ flex: 1, backgroundColor: C.night }}>
          <Cosmos />
          <Swap id={step} dy={14} sink={0} ms={SHOW_MS} out={200} style={StyleSheet.absoluteFill}>
            {step === 'making' && <Making pct={pct} v={v} onCancel={() => { stop(); setStep('setup'); }} />}
            {step === 'ready' && made && <FilmViewer recap={made.recap} saved={saved} onSaved={(key) => setSaved((all) => [...all, key])} onClose={() => setStep('setup')} />}
            {step === 'failed' && (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 }}>
                <T sb style={{ fontSize: 20 }}>{tr('Could not make the video', '영상을 만들지 못했어요')}</T>
                <T style={{ fontSize: 14, color: C.muted, marginBottom: 14 }}>{tr('Please try again in a moment.', '잠시 뒤 다시 시도해 주세요.')}</T>
                <Btn label={tr('Try again', '다시 시도')} onPress={make} />
                <Btn kind="ghost" label={tr('Close', '닫기')} onPress={close} />
              </View>
            )}
          </Swap>
        </View>
      </Swap>
    </>
  );
}

// ── 고르기 ──────────────────────────────────────────────

// ready: 다 만들어 두어 바로 볼 수 있는지
function Setup({ heroes, onHeroes, onClose, ready, onMake }: { heroes: TastedRecord[]; onHeroes?: () => void; onClose: () => void; ready: boolean; onMake: () => void }) {
  const { bottom } = useAtlasInsets();
  return (
    <View style={StyleSheet.absoluteFill}>
      <Veil color={paper(50)} onPress={onClose} />
      <Panel style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: bottom + 6,
        backgroundColor: C.sheet, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderBottomWidth: 0, borderColor: C.neutral200, ...shadow.lg,
      }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 20, paddingRight: 12, paddingTop: 12, paddingBottom: 6 }}>
          <T sb style={{ flex: 1, fontSize: 17 }}>{tr('My universe video', '내 우주 영상')}</T>
          <Btn kind="ghost" label={tr('Close', '닫기')} onPress={onClose} />
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          {!!onHeroes && <HeroRow heroes={heroes} onPress={onHeroes} />}
          <Btn block label={ready ? tr('Watch my video', '영상 보기') : tr('Make my video', '영상 만들기')} onPress={onMake} style={{ marginTop: onHeroes ? 22 : 8 }} />
          <T style={{ fontSize: 12, color: C.muted, textAlign: 'center', marginTop: 10 }}>{Platform.OS === 'ios' ? tr('Made entirely on this iPhone', '이 아이폰 안에서만 만들어져요') : tr('Made entirely on this phone', '이 휴대폰 안에서만 만들어져요')}</T>
        </View>
      </Panel>
    </View>
  );
}

// ── 만드는 중 ──────────────────────────────────────────── 길잡이가 막대 위를 통통 뛰어간다. 발밑까지가 만든 만큼이다

const STAR = 46, BAR = 8, NEAR = 96; // 길잡이의 크기 · 막대의 굵기 · 거의 다 왔다고 기뻐하는 때(%)
function Making({ pct, v, onCancel }: { pct: number; v: Animated.Value; onCancel: () => void }) {
  const { bottom } = useAtlasInsets(), long = Math.min(280, useScreenWidth() - 112), near = pct >= NEAR;
  const way = useMemo<Path>(() => ({ at: [0, 1], x: [0, long], y: [0, 0], u: [STAR, STAR], turn: [4, 4] }), [long]);
  const here = useRef(0); here.current = (pct / 100) * long;
  useLife(true);
  useEffect(march, []);
  useEffect(() => { if (near) cheer(); }, [near]);
  useEffect(() => { if (motionReduced()) return; const timer = setInterval(() => sprinkle(here.current - 18, FOOT * STAR - 8, 8), 280); return () => clearInterval(timer); }, []); // 지나온 자리에 별가루가 남는다
  return (
    <>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <View accessible accessibilityRole="progressbar" accessibilityLabel={tr('Making the video', '영상 만드는 중')} accessibilityValue={{ min: 0, max: 100, now: pct }} style={{ width: long, marginTop: STAR * 2, marginBottom: 16 }}>
          {/* 길이를 늘이지 않고 다 찬 줄을 밀어 넣는다. 끝으로 갈수록 밝아 길잡이가 빛을 끌고 가는 듯하다 */}
          <View style={{ height: BAR, borderRadius: BAR / 2, overflow: 'hidden', backgroundColor: C.neutral300 }}>
            <Animated.View style={{ width: long, height: BAR, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-long, 0] }) }] }}>
              <LinearGradient colors={[C.goldSoft, C.gold]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, borderRadius: BAR / 2 }} />
            </Animated.View>
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 1 - FOOT * STAR }}><Trail /><Buddy path={way} go={v} /></View>
        </View>
        <T sb style={{ fontSize: 17, color: C.gold, fontVariant: ['tabular-nums'], marginBottom: 30 }}>{`${pct}%`}</T>
        <T sb style={{ fontSize: 21 }}>{tr('Capturing your universe', '우주를 담는 중')}</T>
        <T style={{ fontSize: 14, color: C.muted, marginTop: 8 }}>{tr('Keep this screen open for a moment', '잠시만 이 화면을 켜 두세요')}</T>
      </View>
      <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={onCancel} style={{ alignSelf: 'center', marginBottom: bottom + 18 }} />
    </>
  );
}
