// ReviewSheet — 바틀 상세의 "리뷰 작성" 팝업. 짧은 리뷰(향미 점수) | 긴 리뷰(본문 → LLM 분석) 중 택1.
// 대표 리뷰 1개 정책: 수정 시 방식 변경 가능, 저장하면 서버가 기존 점수를 새 점수로 교체한다.
// 방식 선택 화면은 두지 않는다 — 위쪽 탭이 같은 선택을 하므로, 열면 바로 점수 탭(기존 리뷰면 그 방식)으로 시작한다.
// 어두운 막이 짙어지고 옅어지는 것은 부르는 쪽의 Swap 이, 시트가 오르내리는 것은 Panel 이 맡는다.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Keyboard, KeyboardAvoidingView, LayoutAnimation, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { C, font, ink, paper, radius, shadow } from '../theme/tokens';
import type { Cat } from '../data/bottles';
import { Btn, FormNotice, Segmented, T } from '../components/ui';
import { Leaving, Panel, Press, Veil, motionReduced, useSquish } from '../components/Motion';
import { IntensitySlider } from '../components/IntensitySlider';
import { AXIS_INFO, FlavorAxis, FlavorScores, SCORE_MAX, SCORE_MIN, emptyScores, ratedCount } from '../reviews/axes';
import { SHORT_MIN_RATED, intensityWord, orderedAxes } from '../reviews/focus';
import { LONG_MAX, LONG_MIN, Review, ReviewType, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';
import { tr } from '../i18n';

export default function ReviewSheet({
  productId, name, cat, existing, sure, onClose, onSaved,
}: {
  productId: string;
  name: string;
  cat?: Cat | null;
  existing: Review | null;
  sure: boolean; // 내 리뷰가 있는지 없는지 서버의 답을 들었는지
  onClose: () => void;
  onSaved: (r: Review) => void;
}) {
  const [step, setStep] = useState<ReviewType>(existing ? existing.type : 'short');
  // 짧은 리뷰 초안 — 기존 짧은 리뷰면 그 점수, 아니면 전부 null(슬라이더 기본값 자동 제출 금지)
  const [scores, setScores] = useState<FlavorScores>(() =>
    existing && existing.type === 'short' ? { ...existing.scores } : emptyScores());
  const [body, setBody] = useState(existing && existing.type === 'long' ? existing.body || '' : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const aiConsent = useAiConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  // 창을 연 다음에 내 리뷰가 도착하기도 한다(다른 기기에서 쓴 것). 아직 손대지 않았으면 그 내용을 이어서 고치게 하고, 적던 중이면 적던 것을 두되 저장하면 바뀐다고 알린다(over)
  const [known, setKnown] = useState(existing), [over, setOver] = useState(false);
  if (existing && !known) {
    setKnown(existing);
    if (step === 'long' || body || ratedCount(scores)) setOver(true);
    else { setStep(existing.type); if (existing.type === 'short') setScores({ ...existing.scores }); else setBody(existing.body || ''); }
  }
  // 슬라이더를 끄는 동안 시트 스크롤을 잠근다 — 손가락이 살짝 위아래로 흔들려도 점수 대신 화면이 움직이지 않게
  const [sliding, setSliding] = useState(false);

  // 탭 전환 — 시트 높이는 LayoutAnimation 으로 이어 바꾸고, 내용은 TabSwap 이 고른 탭 쪽에서 밀려 들어오게 한다
  const switched = useRef(false); // 처음 열 때는 시트 등장 애니메이션만, 탭을 바꿨을 때만 밀려 들어온다
  const switchTo = (v: ReviewType) => {
    setErr(null);
    switched.current = true;
    if (!motionReduced()) LayoutAnimation.configureNext({ duration: 280, update: { type: LayoutAnimation.Types.easeInEaseOut } });
    setStep(v);
  };

  const rated = ratedCount(scores);
  const bodyLen = body.trim().length;
  const switching = !!known && (over || step !== known.type);
  const canSubmit = !busy && (step === 'short' ? rated >= SHORT_MIN_RATED : bodyLen >= LONG_MIN && bodyLen <= LONG_MAX);

  const setAxis = (ax: FlavorAxis, v: number | null) =>
    setScores((s) => ({ ...s, [ax]: v == null ? null : Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(v))) }));

  const saveReview = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setErr(null);
    try {
      // 쓴 리뷰가 있는지 아직 모르면(답이 늦거나 받지 못했다) 먼저 묻는다 — 모르는 채로 저장하면 다른 기기에서 쓴 리뷰를 말없이 덮어쓴다
      const had = known ?? (sure ? null : await reviewApi.getMine(productId));
      if (had && !known) {
        setKnown(had); setBusy(false);
        setErr(tr('You reviewed this on another device. Saving replaces it.', '다른 기기에서 쓴 리뷰가 있어요. 저장하면 그 리뷰를 대신해요.'));
        return;
      }
      // 기존 리뷰가 있으면 PUT(교체), 없으면 POST(작성)
      const r = await reviewApi.save(productId, step === 'short' ? { type: 'short', scores } : { type: 'long', body: body.trim() }, !!had);
      onSaved(r);
    } catch (e) {
      setErr(reviewErrorMessage(e));
      setBusy(false);
    }
  };

  const submit = () => {
    if (!canSubmit) return;
    if (step === 'long' && aiConsent !== 'granted') {
      setConsentOpen(true);
      return;
    }
    void saveReview();
  };

  const handleConsentAgree = async () => {
    setConsentOpen(false);
    await setAiConsent('granted');
    void saveReview();
  };

  const handleConsentDecline = async () => {
    setConsentOpen(false);
    // 거부하면 보내지 않고 그대로 둔다 — 다시 등록을 누르면 동의 창이 다시 뜬다
    await setAiConsent('denied');
  };

  // 닫기 요청 — 바깥 탭·닫기 버튼·Android 뒤로가기 공통. 묻지 않고 바로 닫는다(저장 중에만 막는다).
  const requestClose = () => {
    if (busy) return;
    Keyboard.dismiss();
    onClose();
  };

  // Android 뒤로가기 — 작성 창만 닫는다(저장 중엔 무시). 앱 전체 처리(useHardwareBack)보다 나중에 등록돼 먼저 받는다.
  const backRef = useRef({ consentOpen, requestClose }), leaving = useContext(Leaving);
  backRef.current = { consentOpen, requestClose };
  useEffect(() => {
    if (leaving) return; // 물러나는 동안에 한 번 더 누른 것은 뒤의 화면 몫이다
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backRef.current.consentOpen) { setConsentOpen(false); return true; }
      backRef.current.requestClose();
      return true;
    });
    return () => sub.remove();
  }, [leaving]);

  return (
    <View style={{ flex: 1 }}>
      {/* 배경 — 탭하면 닫기(저장 중엔 잠금) */}
      <Veil color={paper(72)} onPress={requestClose} label={tr('Close review', '리뷰 닫기')} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end' }}
        pointerEvents="box-none"
      >
        <Panel
          style={{
            maxHeight: '88%',
            backgroundColor: C.sheet,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: C.neutral200,
            ...shadow.lg,
          }}
        >
          {/* 헤더 */}
          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T sb numberOfLines={1} style={{ flex: 1, fontSize: 17 }}>{name}</T>
            <Btn kind="ghost" label={tr('Close', '닫기')} onPress={requestClose} textStyle={{ fontSize: 13 }} />
          </View>

          {/* 방식 전환 탭 */}
          <View style={{ paddingHorizontal: 20 }}>
            <Segmented value={step} options={[{ key: 'short', label: tr('Rate notes', '점수로 평가') }, { key: 'long', label: tr('Write', '글로 쓰기') }]} onChange={switchTo} disabled={busy} />
            {switching && (
              <T style={{ fontSize: 12, lineHeight: 17, color: ink(60), marginTop: 6 }}>
                {tr('Saving replaces your previous review.', '저장하면 이전 리뷰를 대신해요.')}
              </T>
            )}
          </View>

          <ScrollView
            style={{ flexGrow: 0 }}
            scrollEnabled={!sliding}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <TabSwap key={step} from={step === 'long' ? 1 : -1} animate={switched.current}>
              {step === 'short' && (
                <ShortStep cat={cat} scores={scores} setAxis={setAxis} disabled={busy} onSlidingChange={setSliding} />
              )}
              {step === 'long' && (
                <LongStep body={body} setBody={setBody} disabled={busy} />
              )}
            </TabSwap>
          </ScrollView>

          {/* 하단 액션 */}
          <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 26, borderTopWidth: 1, borderTopColor: C.neutral200, gap: 8 }}>
            {!!err && <FormNotice tone="error">{err}</FormNotice>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {/* 글 탭만 글자 수 안내. 점수 탭은 위 안내 한 줄로 충분하다 */}
              <T style={{ flex: 1, fontSize: 12, lineHeight: 17, color: ink(60) }}>
                {step === 'long'
                  ? (bodyLen < LONG_MIN ? tr(`${LONG_MIN - bodyLen} more characters`, `${LONG_MIN - bodyLen}자 더`) : `${bodyLen} / ${LONG_MAX}`)
                  : ''}
              </T>
              <Btn kind="primary" label={busy ? tr('Saving…', '저장 중…') : known ? tr('Save changes', '변경 저장') : tr('Submit', '등록')} disabled={!canSubmit} onPress={submit} />
            </View>
          </View>
        </Panel>
      </KeyboardAvoidingView>
      <AiConsentModal
        visible={consentOpen}
        context="review"
        onAgree={() => { void handleConsentAgree(); }}
        onDecline={() => { void handleConsentDecline(); }}
        onClose={() => setConsentOpen(false)}
      />
    </View>
  );
}

// 탭 내용 등장 — 탭마다 key 로 새로 마운트돼 자기 값으로 한 번만 움직인다.
// (값 하나를 0으로 되돌려 다시 돌리면 전환 중 다시 그려질 때 네이티브 쪽 값과 어긋나 내용이 안 보인 채 남을 수 있다)
function TabSwap({ from, animate, children }: { from: 1 | -1; animate: boolean; children: React.ReactNode }) {
  const on = animate && !motionReduced();
  const v = useRef(new Animated.Value(on ? 0 : 1)).current;
  useEffect(() => {
    if (!on) return;
    const t = Animated.timing(v, { toValue: 1, duration: 280, easing: EASE, useNativeDriver: true });
    t.start();
    return () => t.stop();
  }, [on, v]);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [24 * from, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

// 짧은 리뷰 — 처음에는 향미를 버블로만 보여 주고, 버블을 누르면 그 버블이 제자리에서 한 줄 너비로 늘어나 슬라이더 카드가 된다.
// 한 번에 하나만 열린다. 15개를 모두 보여 주고, 주종별 주요 6개를 앞에 둔다.
// 버블을 열기만 해서는 점수가 들어가지 않는다 — 슬라이더를 누르거나 끌어야 평가된다(null=평가 안 함 유지).
const EASE = Easing.bezier(0.2, 0.7, 0.2, 1);

// 다음 화면 배치 변화를 부드럽게 잇는다 — 버블이 카드로 늘어나고 옆 버블이 비켜 가는 움직임, 시트 높이 변화까지 한 번에.
// 같은 네이티브 뷰의 크기·위치가 바뀌는 것이라 버블이 카드로 '변하는' 것처럼 보인다. 동작 줄이기 설정이면 건너뛴다.
function morphNext() {
  if (motionReduced()) return;
  LayoutAnimation.configureNext({
    duration: 360,
    update: { type: LayoutAnimation.Types.spring, springDamping: 0.82 },
    create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity, duration: 220 },
    delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity, duration: 140 },
  });
}

function ShortStep({
  cat, scores, setAxis, disabled, onSlidingChange,
}: {
  cat?: Cat | null;
  scores: FlavorScores;
  setAxis: (ax: FlavorAxis, v: number | null) => void;
  disabled?: boolean;
  onSlidingChange: (sliding: boolean) => void;
}) {
  const [active, setActive] = useState<FlavorAxis | null>(null); // 펼친 향미
  const open = (ax: FlavorAxis | null) => {
    morphNext();
    setActive(ax);
  };
  return (
    <View>
      <T style={{ fontSize: 13, color: ink(60), marginBottom: 12 }}>
        {tr(`What did you taste? Pick at least ${SHORT_MIN_RATED}.`, `어떤 맛을 느꼈나요? ${SHORT_MIN_RATED}개 이상 골라 주세요.`)}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {orderedAxes(cat).map((ax) => (
          <FlavorBubble
            key={ax}
            ax={ax}
            v={scores[ax]}
            open={active === ax}
            onToggle={() => open(active === ax ? null : ax)}
            onDone={() => open(null)}
            setAxis={setAxis}
            disabled={disabled}
            onSlidingChange={onSlidingChange}
          />
        ))}
      </View>
    </View>
  );
}

// 향미 버블 ↔ 슬라이더 카드. 바깥 뷰 하나가 닫힘/열림 모양을 오가야 LayoutAnimation 이 크기를 이어서 늘린다
// (뷰를 갈아 끼우면 사라졌다 나타나는 전환이 된다). 이름 줄은 두 상태에서 같은 자리·크기라 그대로 남고, 슬라이더만 뒤따라 떠오른다.
function FlavorBubble({
  ax, v, open, onToggle, onDone, setAxis, disabled, onSlidingChange,
}: {
  ax: FlavorAxis;
  v: number | null;
  open: boolean;
  onToggle: () => void;
  /** 확인 — 카드를 접어 버블로 되돌린다 */
  onDone: () => void;
  setAxis: (ax: FlavorAxis, v: number | null) => void;
  disabled?: boolean;
  onSlidingChange: (sliding: boolean) => void;
}) {
  const { scale, fade, down, up } = useSquish(0.94);
  const enter = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    if (!open) { enter.setValue(0); return; }
    // 모양이 먼저 늘어나고 슬라이더는 살짝 뒤에 떠오른다
    const t = Animated.timing(enter, { toValue: 1, duration: 260, delay: motionReduced() ? 0 : 120, easing: EASE, useNativeDriver: true });
    t.start();
    return () => t.stop();
  }, [open, enter]);
  const on = v != null;
  const info = AXIS_INFO[ax];
  const word = on ? intensityWord(ax, v as number) : '';
  const valueText = on ? `${word} (${v})` : '';
  return (
    <Animated.View
      style={[
        { borderRadius: 20, borderWidth: 1.5, opacity: motionReduced() ? fade : 1, transform: [{ scale }] },
        open
          ? { width: '100%', borderColor: C.accent, backgroundColor: C.card, paddingHorizontal: 15, paddingBottom: 12 }
          : { borderColor: on ? 'transparent' : C.neutral300, backgroundColor: on ? C.accent100 : 'transparent', paddingHorizontal: 15 },
      ]}
    >
      {/* 이름 줄 — 닫혀 있으면 버블 전체, 열려 있으면 카드 머리. 누르면 열고 닫는다 */}
      <Pressable
        onPress={onToggle}
        onPressIn={open ? undefined : down}
        // 누르는 동안 카드로 바뀌어도 크기가 줄어든 채 남지 않도록 놓을 때는 항상 되돌린다
        onPressOut={up}
        style={{ minHeight: 37, flexDirection: 'row', alignItems: 'center', gap: 8 }}
        accessibilityRole="button"
        accessibilityLabel={`${info.label}, ${on ? valueText : tr('not rated', '평가 안 함')}`}
        accessibilityState={{ expanded: open }}
      >
        <T sb style={{ fontSize: 14, color: open || on ? C.accent800 : ink(85), flex: open ? 1 : undefined }}>{info.label}</T>
        {/* 닫힌 버블의 세기 — 숫자 대신 작은 막대라 카드를 닫아도 항목끼리 한눈에 비교된다 */}
        {!open && on && (
          <View style={{ width: 26, height: 4, borderRadius: 2, backgroundColor: C.neutral300, overflow: 'hidden' }}>
            <View style={{ width: `${((v as number) - SCORE_MIN) / (SCORE_MAX - SCORE_MIN) * 100}%`, height: '100%', borderRadius: 2, backgroundColor: C.gold }} />
          </View>
        )}
        {/* 세기 표현과 점수 — 슬라이더를 움직이면 같이 바뀐다(예: 살짝 달콤 (3) → 꽤 달콤 (7)) */}
        {open && (on
          ? <T sb style={{ fontSize: 14, color: C.gold }}>{valueText}</T>
          : <T style={{ fontSize: 13, color: ink(50) }}>{tr('Drag or tap to set', '끌거나 눌러서 정하기')}</T>)}
      </Pressable>
      {open && (
        <Animated.View style={{ opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
          <IntensitySlider
            value={v}
            onChange={(x) => setAxis(ax, x)}
            valueText={valueText}
            label={tr(`${info.label} intensity`, `${info.label} 세기`)}
            disabled={disabled}
            onSlidingChange={onSlidingChange}
          />
          {/* 0과 10이 무슨 뜻인지(예: 드라이 ↔ 아주 달콤) */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: -8 }}>
            <T numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: ink(45) }}>{info.lo}</T>
            <T numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: ink(45), textAlign: 'right' }}>{info.hi}</T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, minHeight: 34 }}>
            {/* 지우기 = 평가 안 함(null)으로 되돌림. 0(느끼지 못함)과 다르다 */}
            {on && !disabled ? (
              <Pressable
                onPress={() => setAxis(ax, null)}
                hitSlop={10}
                style={{ minHeight: 34, justifyContent: 'center', paddingRight: 12 }}
                accessibilityRole="button"
                accessibilityLabel={tr(`Clear ${info.label}`, `${info.label} 지우기`)}
              >
                <T style={{ fontSize: 13, color: ink(55) }}>{tr('Clear', '지우기')}</T>
              </Pressable>
            ) : <View />}
            {/* 확인 — 카드를 접는다. 점수는 끄는 순간 이미 들어가 있어 여기서 따로 저장하지 않는다 */}
            <Press
              onPress={onDone}
              disabled={disabled}
              style={{ minHeight: 34, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center', backgroundColor: C.accent }}
              accessibilityRole="button"
            >
              <T sb style={{ fontSize: 13, color: C.bg }}>{tr('Done', '확인')}</T>
            </Press>
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

// 긴 리뷰 — 본문 입력. 분석은 저장 후 서버에서 비동기로 진행(외부 AI 전송 동의는 등록할 때 AiConsentModal 이 받는다).
function LongStep({ body, setBody, disabled }: { body: string; setBody: (s: string) => void; disabled?: boolean }) {
  return (
    <View style={{ paddingBottom: 6, gap: 10 }}>
      <T style={{ fontSize: 13, color: ink(60) }}>
        {tr('Write about the aroma, taste and finish.', '향, 맛, 여운을 자유롭게 적어 주세요.')}
      </T>
      <TextInput
        value={body}
        onChangeText={(t) => setBody(t.slice(0, LONG_MAX))}
        editable={!disabled}
        multiline
        textAlignVertical="top"
        placeholder={tr('e.g. Dried fruit and toffee, a hint of smoke, a long finish', '예: 말린 과일과 토피 향, 은은한 스모크, 긴 여운')}
        placeholderTextColor={ink(40)}
        maxLength={LONG_MAX}
        style={{
          minHeight: 160, maxHeight: 280,
          fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: C.text,
          borderWidth: 1, borderColor: C.neutral300, borderRadius: radius,
          paddingVertical: 10, paddingHorizontal: 12, backgroundColor: C.bg,
        }}
      />
    </View>
  );
}
