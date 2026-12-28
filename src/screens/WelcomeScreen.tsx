// 가입 직후 온보딩 — 로그인 화면의 바다에서 그대로 이어진다.
//   이름 → 좋아하는 맛 셋 → 바다가 물러난 하늘에 세 별이 모여 바틀 길잡이가 태어나고, 우주 화면에서 추천을 건넨다(components/buddy)
// 건너뛰어도 빈 하늘에는 길잡이가 내려와 있어, 누구나 첫 별보다 길잡이를 먼저 만난다.
// 맛 고르기는 탐색 탭에서도 연다(welcome = 'taste'). 새로 고른 세 별은 그 머리에 앉아 있는 길잡이에게 모여든다.
// 바다와 별가루는 한 번만 깔고 글만 갈아 끼운다. 장면이 바뀌어도 화면이 끊기지 않게 하기 위해서다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useBU } from '../state/store';
import { useAtlasInsets, useScreenWidth } from '../theme/useAtlasInsets';
import { C } from '../theme/tokens';
import { Btn } from '../components/ui';
import { FadePresence, Reveal, ease, motionReduced } from '../components/Motion';
import { SeaScene } from '../components/welcome/SeaScene';
import { Dust } from '../components/welcome/Dust';
import { NameDissolve, NameField, RISE_MS, Serif, Soft, TopLink, useKeyboardLift } from '../components/welcome/parts';
import type { NameBox } from '../components/welcome/parts';
import { BURST_MS, TasteBurst, TasteStars } from '../components/welcome/TasteStars';
import { cheer, reach } from '../components/buddy/motion';
import { useSkySpot } from '../components/buddy/place';
import { seatOf } from '../components/buddy/spots';
import { curve } from '../components/welcome/light';
import { SCATTER_MS, makeMotes } from '../components/welcome/dustPath';
import type { Box } from '../components/welcome/dustPath';
import { NAME_NOTE, welcomeLayout } from '../components/welcome/layout';
import type { WelcomeLayout } from '../components/welcome/layout';
import { MEET_MS, tasteLayout } from '../components/welcome/tasteLayout';
import { isValidNickname, nicknameHint, nicknameRule } from '../auth/nickname';
import { PICKS, tasteColor, tasteHint } from '../data/tastes';
import type { Taste } from '../data/tastes';
import { tasteRows } from '../data/bottleGuide';
import { BU } from '../data/bottles';
import { photoOf } from '../catalog/photos';
import { track } from '../analytics/events';
import { openSupportPage } from '../legal/privacy';
import { tr } from '../i18n';

const MOTES = 110;
// 맛 고르기의 글과 별이 뜨기를 기다리는 시간 — 이름이 별가루로 흩어지고 바다가 물러나는 동안, 탐색 탭에서 열었으면 바다가 뒤의 화면을 덮는 동안
const WAIT_MS = { sea: 1500, list: 240 };
// 화면 밖까지 그리는 빛이 있다. 웹의 hidden 은 초점이 옮겨 갈 때 옆으로 밀릴 수 있어 clip 으로 막는다.
const CUT = (Platform.OS === 'web' ? { overflow: 'clip' } : { overflow: 'hidden' }) as ViewStyle;

type Step = 'name' | 'taste';

// 닉네임을 정할 때 나타나 하늘로 넘어갈 때(또는 취소·건너뛰기 때) 사라진다. 사라지는 동안에도 잠시 남아 있어야 해서 따로 지켜본다.
export default function WelcomeScreen() {
  const { st } = useBU();
  const show = st.authReady && (!!st.socialNicknamePrompt || st.welcome === 'sea' || st.welcome === 'taste');
  const [turn, setTurn] = useState(0); // 열 때마다 처음부터
  const [mounted, setMounted] = useState(show), [was, setWas] = useState(show);
  // 그리는 중에 바로 바꾼다 — 우주 탭의 별자리가 이 장면으로 이어질 때 한 프레임도 비지 않게
  if (show !== was) { setWas(show); if (show) { setTurn(turn + 1); setMounted(true); } }
  if (!mounted) return null;
  return <Scene key={turn} show={show} onGone={() => setMounted(false)} />;
}

function Scene({ show, onGone }: { show: boolean; onGone: () => void }) {
  const { st, set, setTastes, endWelcome, cancelSocialNickname } = useBU();
  const win = useWindowDimensions(), width = useScreenWidth(), insets = useAtlasInsets();
  // 키보드가 올라와 창 높이가 줄어도(Android) 장면은 처음 크기를 지킨다
  const [height, setHeight] = useState(win.height);
  if (win.height > height) setHeight(win.height);
  const L = useMemo(() => welcomeLayout(width, height, insets.headerTop, insets.bottom), [width, height, insets.headerTop, insets.bottom]);
  const TL = useMemo(() => tasteLayout(L), [L]);

  const alone = useRef(st.welcome === 'taste').current; // 탐색 탭에서 연 맛 고르기 — 이 장면만 보여 준다
  // 고른 맛 셋이 길잡이에게 모여드는 중. 모이면(met) 그 자리에서 빛이 번쩍 번진다
  const flying = !show && st.welcome === 'gather', [met, setMet] = useState(false);
  const { spot } = useSkySpot(true), to = alone ? seatOf(insets.headerTop) : spot;
  const [step, setStep] = useState<Step>(st.socialNicknamePrompt ? 'name' : 'taste');
  const [picks, setPicks] = useState<Taste[]>(alone ? st.tastes : []); // 고른 맛
  // 셋을 고르면 추천 첫머리의 사진을 미리 받아 둔다
  useEffect(() => {
    if (picks.length < PICKS) return;
    tasteRows(picks).slice(0, 5).forEach((r) => { photoOf(r.drink.id); });
  }, [picks]);
  const [from, setFrom] = useState<Box | 'sky' | null>(alone ? 'sky' : null); // 별가루가 시작하는 자리(이름 글자, 또는 처음부터 하늘)
  const [gone, setGone] = useState<{ name: string; box: NameBox } | null>(null); // 별가루로 흩어지는 이름
  const typed = useRef(''), box = useRef<NameBox | null>(null);
  if (st.authName.trim()) typed.current = st.authName.trim();
  const onBox = useCallback((b: NameBox) => { box.current = b; }, []);

  // 장면이 바뀌는 동안에는 글을 띄우지 않는다 — 두 화면의 글이 겹쳐 보이지 않게
  const still = motionReduced(), wait = alone ? WAIT_MS.list : still ? 0 : WAIT_MS.sea;
  const [open, setOpen] = useState(step === 'name' || !wait);
  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => { setOpen(true); setGone(null); }, wait);
    return () => clearTimeout(timer);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const enter = useRef(new Animated.Value(0)).current; // 바다가 나타난다(로그인 화면의 빛줄기가 잦아든다)
  const out = useRef(new Animated.Value(1)).current; // 취소·건너뛰기 때 통째로 사라진다
  const up = useRef(new Animated.Value(0)).current; // 하늘 올려다보기
  const fly = useRef(new Animated.Value(0)).current, burst = useRef(new Animated.Value(0)).current; // 고른 맛 셋이 길잡이에게 모인 정도, 그 자리에서 번진 빛
  const sink = useRef(new Animated.Value(alone ? 1 : 0)).current; // 맛을 고를 때 하늘을 넓히려고 바다가 물러난 정도
  const veil = useRef(new Animated.Value(alone ? 1 : 0)).current; // 별가루가 돋보이게 잔별을 가라앉힌 정도
  const t = useRef(new Animated.Value(alone ? 1 : 0)).current; // 별가루가 흩어진 정도

  useEffect(() => {
    const a = Animated.timing(enter, { toValue: 1, duration: still ? 200 : alone ? 300 : 1900, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [enter, still, alone]);

  // 하늘의 별가루가 떠 있을 자리 — 수평선에 닿지 않게
  const sky = useMemo(() => {
    const y = Math.max(insets.headerTop - 6, L.h * 0.055);
    return { x: 10, y, w: L.w - 20, h: L.sea.horizon - 44 - y };
  }, [L, insets.headerTop]);
  const motes = useMemo(() => from && makeMotes(MOTES, from === 'sky' ? sky : from, sky), [from, sky]);

  // 이름이 정해지면 별가루로 흩어지고, 바다가 물러나 넓어진 하늘에 맛의 별들이 뜬다
  const welcomed = st.welcome === 'sea';
  const asked = useRef(false);
  useEffect(() => {
    if (!welcomed || asked.current) return;
    asked.current = true;
    Keyboard.dismiss();
    track('onboarding', { step: 'taste' });
    const nb = step === 'name' ? box.current : null, name = typed.current;
    setFrom(nb ? { x: nb.x, y: L.name + L.nameLine * 0.22, w: nb.w, h: L.nameLine * 0.56 } : 'sky');
    Animated.timing(veil, { toValue: 1, duration: 1600, easing: ease.inOut, useNativeDriver: true }).start();
    Animated.timing(sink, { toValue: 1, duration: still ? 0 : 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    if (nb && !still) {
      setGone({ name, box: nb });
      Animated.timing(t, { toValue: 1, duration: SCATTER_MS, easing: Easing.linear, useNativeDriver: true }).start();
    } else t.setValue(1);
    if (!still) setOpen(false);
    setStep('taste');
  }, [welcomed]); // eslint-disable-line react-hooks/exhaustive-deps

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const skip = () => {
    if (alone) { set({ welcome: null }); return; } // 탐색 탭에서 열었으면 그 탭으로 돌아간다
    track('onboarding', { step: 'skip' });
    endWelcome();
  };

  const leaving = useRef(false);
  useEffect(() => {
    if (show || leaving.current) return;
    leaving.current = true;
    Keyboard.dismiss();
    const fade = (duration: number, delay: number) => Animated.timing(out, { toValue: 0, duration, delay, easing: ease.inOut, useNativeDriver: true });
    const end = ({ finished }: { finished: boolean }) => { if (finished) onGone(); };
    if (st.welcome === 'gather') {
      // 세 별이 한 점에 모이면 그 자리에서 길잡이가 태어난다(SkyBuddy). 탐색 탭에서는 앉아 있던 길잡이가 받아 들고 폴짝 뛴다
      const ms = alone ? MEET_MS.list : MEET_MS.sky;
      let done = false;
      const meet = () => {
        if (done) return;
        done = true;
        setMet(true); set({ welcome: null });
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        if (alone) cheer();
        Animated.timing(burst, { toValue: 1, duration: BURST_MS, easing: Easing.linear, useNativeDriver: true }).start(end);
      };
      if (alone) timers.current.push(setTimeout(() => reach(ms * 0.5), ms * 0.5)); // 바다가 걷히며 길잡이가 보일 때
      else Animated.timing(up, { toValue: 1, duration: ms * 1.18, easing: Easing.linear, useNativeDriver: true }).start();
      Animated.timing(fly, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => { if (finished) meet(); });
      timers.current.push(setTimeout(meet, ms + 800)); // 모였다는 답이 오지 않아도 이 화면에 갇히지 않게
    } else fade(480, 110).start(end);
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  // 맛 셋을 고르면 내 우주로 — 길잡이가 태어나 그 맛이 나는 바틀을 골라 뒀다고 말을 건다. 탐색 탭에서 열었으면 그 탭으로 돌아간다
  const toggle = (x: Taste) => {
    Haptics.selectionAsync().catch(() => {});
    setPicks((p) => (p.includes(x) ? p.filter((y) => y !== x) : p.length < PICKS ? [...p, x] : p));
  };
  const chosen = useRef(false); // 화면이 바뀌기 전에 또 눌러도(두 번 누름, 두 손가락) 한 번만
  const toGuide = () => {
    if (chosen.current || picks.length < PICKS) return;
    chosen.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    track('onboarding', alone ? { step: 'taste', again: true } : { step: 'done' });
    setTastes(picks);
    if (!alone) { endWelcome(); set({ newcomer: true }); }
    // 온보딩을 하다 말고 다른 기기에서 별을 띄운 계정이면 하늘에 길잡이가 없다. 모일 곳이 없으니 그대로 들어간다
    set({ welcome: still || (!alone && BU.drunk.size) ? null : 'gather' });
  };

  // Android 뒤로가기 — 탐색 탭에서 열었으면 닫는다. 세 별이 모여드는 동안에는 기다린다
  useEffect(() => {
    if (!flying && !(show && alone)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (!flying) skip(); return true; });
    return () => sub.remove();
  }, [show, flying]); // eslint-disable-line react-hooks/exhaustive-deps

  // 탐색 탭으로 돌아갈 때는 별이 거의 다 모인 뒤에 바다가 걷혀야 목록의 글자와 겹치지 않는다. 별과 같은 값에 묶어 어긋나지 않게 한다
  const seen = useMemo(() => (alone ? Animated.multiply(enter, curve(fly, [0.5, 0.92], [1, 0])) : enter), [alone, enter, fly]);
  const seaMove = useMemo(() => ({
    opacity: Animated.multiply(seen, curve(up, [0.34, 0.76], [1, 0])),
    transform: [{ translateY: Animated.add(curve(up, [0, 0.7], [0, L.h * 0.56]),
      sink.interpolate({ inputRange: [0, 1], outputRange: [0, TL.horizon - L.sea.horizon] })) }],
  }), [seen, up, sink, L, TL]);
  const dusty = useMemo(() => Animated.multiply(seen, curve(up, [0.1, 0.6], [1, 0])), [seen, up]);
  const on = (s: Step) => show && open && step === s;

  return (
    <Animated.View accessibilityViewIsModal={show} pointerEvents={show || flying ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, CUT, { opacity: out }]}>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, seaMove]}>
        <SeaScene layout={L} veil={veil} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: dusty }]}>{motes && <Dust motes={motes} t={t} sky={sky} />}</Animated.View>
      {gone && <NameDissolve layout={L} name={gone.name} box={gone.box} t={t} />}

      <FadePresence show={flying || on('taste')} through duration={met ? 90 : !show ? 160 : alone ? 420 : 620} style={StyleSheet.absoluteFill}>
        <TasteStars picks={picks} layout={TL} w={L.w} to={[to.x, to.y]} move={fly} flying={flying || met} onToggle={toggle} />
      </FadePresence>
      {met && <TasteBurst at={[to.x, to.y]} r={to.u} picks={picks} v={burst} />}

      <Stage on={on('name')} quick={!show || !!gone}><NameStep layout={L} onBox={onBox} onCancel={cancelSocialNickname} top={insets.headerTop} /></Stage>
      <Stage on={on('taste')} quick={!show}>
        <TasteStep layout={L} note={TL.note} picks={picks} next={alone ? tr('See my bottles', '추천 바틀 보기') : tr('Enter my universe', '내 우주로 들어가기')} onNext={toGuide} />
        <TopLink side="right" top={insets.headerTop} label={alone ? tr('Close', '닫기') : tr('Skip', '건너뛰기')} onPress={skip} />
      </Stage>
    </Animated.View>
  );
}

// 장면의 글 — 들어올 때는 저마다 떠오르고(Reveal), 나갈 때는 함께 사라진다. quick = 장면이 통째로 사라질 때는 글부터 지운다
function Stage({ on, quick, children }: { on: boolean; quick?: boolean; children: React.ReactNode }) {
  return <FadePresence show={on} through duration={on ? 1 : quick ? 120 : 380} style={StyleSheet.absoluteFill}>{children}</FadePresence>;
}

// 질문이 한가운데에 떠올라 머물다, 작아지며 위로 물러나고, 그 자리에 "누군가의 우주"가 켜진다
const ASK_MS = 2400;
function NameStep({ layout: L, top, onBox, onCancel }: { layout: WelcomeLayout; top: number; onBox: (b: NameBox) => void; onCancel: () => void }) {
  const { st, set, submitSocialNickname } = useBU();
  // 가입이 끝나거나 취소하면 입력값이 비워진다. 이 화면이 사라지는 동안에는 마지막에 쓴 이름을 그대로 보여 준다.
  const last = useRef(st.authName);
  if (st.socialNicknamePrompt) last.current = st.authName;
  const busy = !!st.authBusy, value = last.current, valid = isValidNickname(value);
  const [paused, setPaused] = useState(true); // 입력을 멈췄는지 — 쓰는 동안에는 재촉하지 않는다
  useEffect(() => {
    if (!value) { setPaused(true); return; }
    setPaused(false);
    const timer = setTimeout(() => setPaused(true), 550);
    return () => clearTimeout(timer);
  }, [value]);
  const hint = nicknameHint(value);
  const line = st.authError ?? (paused || hint.tone === 'ok' ? hint.text : nicknameRule());
  const tone = st.authError ? 'bad' : paused || hint.tone === 'ok' ? hint.tone : 'idle';
  const submit = () => { if (valid && !busy) { Keyboard.dismiss(); submitSocialNickname(); } };

  const still = useRef(motionReduced()).current;
  const [asked, setAsked] = useState(still); // 질문이 물러나기 시작했다 — 이제 이름을 쓸 차례. 기다리지 않고 화면을 눌러도 된다
  const rise = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (asked) return;
    const timer = setTimeout(() => setAsked(true), ASK_MS);
    return () => clearTimeout(timer);
  }, [asked]);
  useEffect(() => {
    if (asked && !still) Animated.timing(rise, { toValue: 1, duration: RISE_MS, easing: Easing.linear, useNativeDriver: true }).start();
  }, [asked, still, rise]);
  const move = useMemo(() => ({
    opacity: curve(rise, [0, 1], [1, 0.76]), transformOrigin: '50% 0px',
    transform: [{ translateY: curve(rise, [0, 1], [L.middle - L.question, 0]) }, { scale: curve(rise, [0, 1], [1, L.rest]) }],
  }), [rise, L]);
  const { lift, onLayout } = useKeyboardLift(L.bottom);
  const late = still ? 0 : RISE_MS; // 이름이 켜진 다음에
  return (
    <>
      {!asked && <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => setAsked(true)} />}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: L.question }, move]}>
        <Reveal delay={still ? 0 : 600} dy={16}><Serif accessibilityRole="header" size={L.asking} line={L.askingLine} style={{ textAlign: 'center' }}>{tr('Whose universe\nis this?', '이 우주의 주인은\n누구인가요?')}</Serif></Reveal>
      </Animated.View>
      <NameField layout={L} on={asked} value={value} locked={busy} onBox={onBox} onSubmit={submit}
        onChange={(v) => set({ authName: v, authError: null, authErrorCode: null, authErrorSupport: false })} />
      {asked && (
        <Reveal delay={late} dy={8} style={{ position: 'absolute', left: L.side, right: L.side, top: L.name + L.nameLine + NAME_NOTE, alignItems: 'center' }}>
          <Soft accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', color: tone === 'bad' ? C.accent2_700 : tone === 'ok' ? C.gold : C.neutral400 }}>{line}</Soft>
          {st.authErrorSupport && <Btn kind="ghost" label={tr('Contact support', '고객지원 문의')} onPress={openSupportPage} textStyle={{ fontSize: 13, color: C.accent700, textDecorationLine: 'underline' }} />}
        </Reveal>
      )}
      <View pointerEvents="box-none" onLayout={onLayout} style={StyleSheet.absoluteFill}>
        <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: L.side, right: L.side, bottom: L.bottom, transform: [{ translateY: lift }] }}>
          {asked && <Reveal guard delay={late + 220} dy={10}><Btn block label={busy ? tr('Connecting…', '연결 중…') : tr('This is my name', '이 이름으로 할게요')} disabled={!valid || busy} onPress={submit} /></Reveal>}
        </Animated.View>
      </View>
      <Reveal guard delay={still ? 0 : 1000} dy={0}><TopLink side="left" top={top} label={tr('Cancel', '취소')} disabled={busy} onPress={onCancel} /></Reveal>
    </>
  );
}

// 좋아하는 맛 셋 — 맛의 별은 TasteStars 가 그리고, 여기는 글과 버튼만.
// 효모·흙처럼 이름만으로는 떠오르지 않는 맛이 있어, 고르면 어떤 맛인지 쉬운 예를 잠시 보여 준 뒤 몇 가지 남았는지로 돌아간다
const HINT_MS = 3200;
function TasteStep({ layout: L, note, picks, next, onNext }: { layout: WelcomeLayout; note: number; picks: Taste[]; next: string; onNext: () => void }) {
  const [was, setWas] = useState(picks), [hint, setHint] = useState<Taste | null>(null), count = picks.length;
  if (picks !== was) { setWas(picks); setHint(count > was.length ? picks[count - 1] : null); }
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(null), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint, picks]);
  const lines = [tr('Pick three from the sky', '하늘에서 세 가지를 골라 주세요'), tr('Good. Two more to go', '좋아요. 두 가지 더 골라 주세요'),
    tr('One more to go', '하나만 더 골라 주세요'), tr('Your three are connected', '셋이 이어졌어요')];
  return (
    <>
      <Reveal dy={8} style={{ position: 'absolute', left: L.side, right: L.side, top: L.head }}>
        <Serif accessibilityRole="header" size={L.title} line={L.titleLine} style={{ textAlign: 'center' }}>{tr('No need to know drinks.\nWhat flavors do you like?', '술은 몰라도 괜찮아요.\n어떤 맛을 좋아하세요?')}</Serif>
      </Reveal>
      <Reveal index={2} dy={8} style={{ position: 'absolute', left: L.side, right: L.side, top: note }}>
        <View accessibilityLiveRegion="polite"><Reveal key={hint ?? count} dy={5}><Soft style={{ textAlign: 'center', ...(hint && { color: tasteColor(hint) }) }}>{hint ? tasteHint(hint) : lines[count]}</Soft></Reveal></View>
      </Reveal>
      <FadePresence show={count === PICKS} duration={260} style={{ position: 'absolute', left: L.side, right: L.side, bottom: L.bottom }}><Reveal dy={10}><Btn block label={next} onPress={onNext} /></Reveal></FadePresence>
    </>
  );
}
