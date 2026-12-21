// ReviewSheet — 바틀 상세의 "리뷰 작성" 팝업. 짧은 리뷰(향미 점수) | 긴 리뷰(본문 → LLM 분석) 중 택1.
// 대표 리뷰 1개 정책: 수정 시 방식 변경 가능, 저장하면 서버가 기존 점수를 새 점수로 교체한다.
// 방식 선택 화면은 두지 않는다 — 위쪽 탭이 같은 선택을 하므로, 열면 바로 점수 탭(기존 리뷰면 그 방식)으로 시작한다.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, KeyboardAvoidingView, LayoutAnimation, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { C, font, ink, paper, radius, shadow } from '../theme/tokens';
import type { Cat } from '../data/bottles';
import { Btn, FormNotice, T } from '../components/ui';
import { motionReduced } from '../components/Motion';
import { IntensitySlider } from '../components/IntensitySlider';
import { AXIS_INFO, FlavorAxis, FlavorScores, SCORE_MAX, SCORE_MIN, emptyScores, ratedCount } from '../reviews/axes';
import { intensityWord, isDraftDirty, nextUnrated, restHasScore, splitAxes } from '../reviews/focus';
import { LONG_MAX, LONG_MIN, Review, ReviewType, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';
import { tr } from '../i18n';

export default function ReviewSheet({
  productId, name, cat, existing, onClose, onSaved,
}: {
  productId: string;
  name: string;
  cat?: Cat | null;
  existing: Review | null;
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
  const [confirmClose, setConfirmClose] = useState(false);
  // 처음 연 상태 — 여기서 달라졌을 때만 닫기 전에 확인한다(탭만 바꾼 건 입력이 아님)
  const initial = useRef({ scores, body }).current;
  const dirty = isDraftDirty(initial, { scores, body });
  // 나머지 항목 — 이미 점수가 있으면 펼친 채로 연다(수정할 때 점수가 숨지 않도록)
  const [moreOpen, setMoreOpen] = useState(() => restHasScore(splitAxes(cat).rest, scores));
  // 슬라이더를 끄는 동안 시트 스크롤을 잠근다 — 손가락이 살짝 위아래로 흔들려도 점수 대신 화면이 움직이지 않게
  const [sliding, setSliding] = useState(false);

  // 등장 — 배경 페이드 + 시트 슬라이드업
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 240, easing: Easing.bezier(0.2, 0.7, 0.2, 1), useNativeDriver: true }).start();
  }, [anim]);

  const rated = ratedCount(scores);
  const bodyLen = body.trim().length;
  const switching = !!existing && step !== existing.type;
  const canSubmit = !busy && (step === 'short' ? rated > 0 : bodyLen >= LONG_MIN && bodyLen <= LONG_MAX);

  const setAxis = (ax: FlavorAxis, v: number | null) =>
    setScores((s) => ({ ...s, [ax]: v == null ? null : Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(v))) }));

  const saveReview = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setErr(null);
    try {
      // 기존 리뷰가 있으면 PUT(교체), 없으면 POST(작성)
      const r = await reviewApi.save(productId, step === 'short' ? { type: 'short', scores } : { type: 'long', body: body.trim() }, !!existing);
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

  // 닫기 요청 — 바깥 탭·닫기 버튼·Android 뒤로가기 공통. 입력이 있으면 바로 닫지 않고 한 번 묻는다(실수로 누르면 다 사라지므로).
  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  // Android 뒤로가기 — 작성 창만 닫는다(저장 중엔 무시). 앱 전체 처리(useHardwareBack)보다 나중에 등록돼 먼저 받는다.
  const backRef = useRef({ consentOpen, confirmClose, requestClose });
  backRef.current = { consentOpen, confirmClose, requestClose };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backRef.current.consentOpen) { setConsentOpen(false); return true; }
      // 확인 중에 뒤로가기 = 계속 쓰기
      if (backRef.current.confirmClose) { setConfirmClose(false); return true; }
      backRef.current.requestClose();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10 }}>
      {/* 배경 — 탭하면 닫기 요청(입력이 있으면 확인, 저장 중엔 잠금) */}
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: paper(72), opacity: anim }}>
        <Pressable style={{ flex: 1 }} onPress={requestClose} accessibilityLabel={tr('Close review', '리뷰 닫기')} />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end' }}
        pointerEvents="box-none"
      >
        <Animated.View
          style={{
            maxHeight: '88%',
            backgroundColor: C.sheet,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: C.neutral200,
            ...shadow.lg,
            transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
            opacity: anim,
          }}
        >
          {/* 헤더 */}
          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T sb numberOfLines={1} style={{ flex: 1, fontSize: 17 }}>{name}</T>
            <Btn kind="ghost" label={tr('Close', '닫기')} onPress={requestClose} textStyle={{ fontSize: 13 }} />
          </View>

          {/* 방식 전환 탭 */}
          <View style={{ paddingHorizontal: 20 }}>
            <Segmented value={step} onChange={(v) => { setErr(null); setConfirmClose(false); setStep(v); }} disabled={busy} />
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
            {step === 'short' && (
              <ShortStep cat={cat} scores={scores} setAxis={setAxis} disabled={busy} moreOpen={moreOpen} onToggleMore={() => setMoreOpen((o) => !o)} onSlidingChange={setSliding} />
            )}
            {step === 'long' && (
              <LongStep body={body} setBody={setBody} disabled={busy} />
            )}
          </ScrollView>

          {/* 하단 액션 — 닫기 확인 중이면 그 자리에 확인 줄을 띄운다 */}
          <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 26, borderTopWidth: 1, borderTopColor: C.neutral200, gap: 8 }}>
            {confirmClose ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <T style={{ flex: 1, fontSize: 13, lineHeight: 18 }}>
                  {tr('Close without saving?', '저장하지 않고 닫을까요?')}
                </T>
                <Btn kind="ghost" label={tr('Keep editing', '계속 쓰기')} onPress={() => setConfirmClose(false)} textStyle={{ fontSize: 13 }} />
                <Btn kind="secondary" label={tr('Close', '닫기')} onPress={onClose} textStyle={{ fontSize: 13, color: C.accent2_700 }} />
              </View>
            ) : (
              <>
                {!!err && <FormNotice tone="error">{err}</FormNotice>}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <T style={{ flex: 1, fontSize: 12, lineHeight: 17, color: ink(60) }}>
                    {step === 'short'
                      ? (rated > 0 ? tr(`${rated} rated`, `${rated}개 평가`) : '')
                      : bodyLen < LONG_MIN ? tr(`${LONG_MIN - bodyLen} more characters`, `${LONG_MIN - bodyLen}자 더`) : `${bodyLen} / ${LONG_MAX}`}
                  </T>
                  <Btn kind="primary" label={busy ? tr('Saving…', '저장 중…') : existing ? tr('Save changes', '변경 저장') : tr('Submit', '등록')} disabled={!canSubmit} onPress={submit} />
                </View>
              </>
            )}
          </View>
        </Animated.View>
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

function Segmented({ value, onChange, disabled }: { value: ReviewType; onChange: (v: ReviewType) => void; disabled?: boolean }) {
  const opt = (v: ReviewType, label: string) => {
    const on = value === v;
    return (
      <Pressable
        key={v}
        onPress={disabled || on ? undefined : () => onChange(v)}
        style={{ flex: 1, paddingVertical: 9, borderRadius: radius - 3, alignItems: 'center', backgroundColor: on ? C.accent100 : 'transparent' }}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
      >
        <T sb style={{ fontSize: 14, color: on ? C.accent800 : ink(60) }}>{label}</T>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', padding: 3, borderRadius: radius, backgroundColor: C.card }}>
      {opt('short', tr('Rate notes', '점수로 평가'))}
      {opt('long', tr('Write', '글로 쓰기'))}
    </View>
  );
}

// 짧은 리뷰 — 처음에는 향미를 버블로만 보여 주고, 버블을 누르면 그 버블이 제자리에서 한 줄 너비로 늘어나 슬라이더 카드가 된다.
// 한 번에 하나만 열린다. 주종별 주요 6개를 먼저, 나머지는 '+ 9개 더'.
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
  cat, scores, setAxis, disabled, moreOpen, onToggleMore, onSlidingChange,
}: {
  cat?: Cat | null;
  scores: FlavorScores;
  setAxis: (ax: FlavorAxis, v: number | null) => void;
  disabled?: boolean;
  moreOpen: boolean;
  onToggleMore: () => void;
  onSlidingChange: (sliding: boolean) => void;
}) {
  const { primary, rest } = splitAxes(cat);
  const [active, setActive] = useState<FlavorAxis | null>(null);
  // '다음'은 화면에 보이는 버블 안에서만 고른다(접힌 나머지 항목으로 갑자기 넘어가지 않게)
  const visible = moreOpen ? [...primary, ...rest] : primary;
  const next = active ? nextUnrated(visible, scores, active) : null;
  const open = (ax: FlavorAxis | null) => {
    morphNext();
    setActive(ax);
  };
  const bubble = (ax: FlavorAxis) => (
    <FlavorBubble
      key={ax}
      ax={ax}
      v={scores[ax]}
      open={active === ax}
      isNext={ax === next}
      next={next}
      onToggle={() => open(active === ax ? null : ax)}
      onNext={() => open(next)}
      setAxis={setAxis}
      disabled={disabled}
      onSlidingChange={onSlidingChange}
    />
  );
  return (
    <View>
      <T style={{ fontSize: 13, color: ink(60), marginBottom: 12 }}>
        {tr('Tap a note you noticed and set how strong it was.', '느낀 향미를 눌러 세기를 정해 주세요.')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {primary.map(bubble)}
        {moreOpen && rest.map(bubble)}
        {rest.length > 0 && (
          <MoreBubble
            label={moreOpen ? tr('Less', '접기') : tr(`+ ${rest.length} more`, `+ ${rest.length}개 더`)}
            expanded={moreOpen}
            onPress={() => {
              morphNext();
              // 접을 때 열려 있던 카드가 나머지 항목이면 함께 닫는다
              if (moreOpen && active && rest.includes(active)) setActive(null);
              onToggleMore();
            }}
          />
        )}
      </View>
    </View>
  );
}

// 눌렀을 때 살짝 들어갔다 돌아오는 스프링
function usePressScale() {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, speed: 40, bounciness: 7, useNativeDriver: true }).start();
  return { scale, pressIn: () => to(0.94), pressOut: () => to(1) };
}

function MoreBubble({ label, expanded, onPress }: { label: string; expanded: boolean; onPress: () => void }) {
  const { scale, pressIn, pressOut } = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={pressIn} onPressOut={pressOut} accessibilityRole="button" accessibilityState={{ expanded }}>
      <Animated.View
        style={{
          transform: [{ scale }], minHeight: 40, paddingHorizontal: 15, borderRadius: 20, justifyContent: 'center',
          borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.neutral300,
        }}
      >
        <T sb style={{ fontSize: 14, color: ink(65) }}>{label}</T>
      </Animated.View>
    </Pressable>
  );
}

// '다음'으로 넘어갈 버블 테두리를 은은하게 깜빡인다. 동작 줄이기 설정이면 깜빡이지 않고 켜 둔 채로 둔다.
function useNextPulse(on: boolean) {
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) { glow.setValue(0); return; }
    if (motionReduced()) { glow.setValue(0.8); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0.25, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, glow]);
  return glow;
}

// 향미 버블 ↔ 슬라이더 카드. 바깥 뷰 하나가 닫힘/열림 모양을 오가야 LayoutAnimation 이 크기를 이어서 늘린다
// (뷰를 갈아 끼우면 사라졌다 나타나는 전환이 된다). 이름 줄은 두 상태에서 같은 자리·크기라 그대로 남고, 슬라이더만 뒤따라 떠오른다.
function FlavorBubble({
  ax, v, open, isNext, next, onToggle, onNext, setAxis, disabled, onSlidingChange,
}: {
  ax: FlavorAxis;
  v: number | null;
  open: boolean;
  /** 열린 카드의 '다음'이 이 버블을 가리킨다 */
  isNext: boolean;
  /** 이 카드가 열려 있을 때 '다음'으로 넘어갈 항목(없으면 완료) */
  next: FlavorAxis | null;
  onToggle: () => void;
  onNext: () => void;
  setAxis: (ax: FlavorAxis, v: number | null) => void;
  disabled?: boolean;
  onSlidingChange: (sliding: boolean) => void;
}) {
  const { scale, pressIn, pressOut } = usePressScale();
  const glow = useNextPulse(isNext && !open);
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
  const nextLabel = next ? AXIS_INFO[next].label : '';
  return (
    <Animated.View
      style={[
        { borderRadius: 20, borderWidth: 1.5, transform: [{ scale }] },
        open
          ? { width: '100%', borderColor: C.accent, backgroundColor: C.card, paddingHorizontal: 15, paddingBottom: 12 }
          : { borderColor: on ? 'transparent' : C.neutral300, backgroundColor: on ? C.accent100 : 'transparent', paddingHorizontal: 15 },
      ]}
    >
      {/* '다음' 표시 — 테두리 위에 금색 테두리를 겹쳐 투명도만 움직인다(색 보간은 네이티브 드라이버가 못 함) */}
      {isNext && !open && (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: -1.5, left: -1.5, right: -1.5, bottom: -1.5, borderRadius: 20, borderWidth: 1.5, borderColor: C.gold, opacity: glow }}
        />
      )}
      {/* 이름 줄 — 닫혀 있으면 버블 전체, 열려 있으면 카드 머리. 누르면 열고 닫는다 */}
      <Pressable
        onPress={onToggle}
        onPressIn={open ? undefined : pressIn}
        // 누르는 동안 카드로 바뀌어도 크기가 줄어든 채 남지 않도록 놓을 때는 항상 되돌린다
        onPressOut={pressOut}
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
            {/* 다음 미평가 향미로 바로 — 다 했으면 '완료'로 카드를 닫는다 */}
            <Pressable
              onPress={onNext}
              disabled={disabled}
              style={({ pressed }) => ({
                minHeight: 34, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center',
                backgroundColor: C.accent, opacity: pressed ? 0.75 : 1,
              })}
              accessibilityRole="button"
            >
              <T sb style={{ fontSize: 13, color: C.bg }}>
                {next ? tr(`Next · ${nextLabel} →`, `다음 · ${nextLabel} →`) : tr('Done', '완료')}
              </T>
            </Pressable>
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
