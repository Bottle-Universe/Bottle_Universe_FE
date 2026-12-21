// ReviewSheet — 바틀 상세의 "리뷰 작성" 팝업. 짧은 리뷰(향미 점수) | 긴 리뷰(본문 → LLM 분석) 중 택1.
// 대표 리뷰 1개 정책: 수정 시 방식 변경 가능, 저장하면 서버가 기존 점수를 새 점수로 교체한다.
// 방식 선택 화면은 두지 않는다 — 위쪽 탭이 같은 선택을 하므로, 열면 바로 점수 탭(기존 리뷰면 그 방식)으로 시작한다.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { C, font, ink, paper, radius, shadow } from '../theme/tokens';
import type { Cat } from '../data/bottles';
import { Btn, FormNotice, T } from '../components/ui';
import { AXIS_INFO, FlavorAxis, FlavorScores, SCORE_MAX, SCORE_MIN, emptyScores, ratedCount } from '../reviews/axes';
import { intensityWord, isDraftDirty, restHasScore, scoreAt, splitAxes } from '../reviews/focus';
import { LONG_MAX, LONG_MIN, Review, ReviewType, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';
import { tr } from '../i18n';

// 슬라이더 양 끝에서 썸 중심까지의 거리 — 평가 전 막대에서 누른 위치→점수 계산을 실제 슬라이더 눈금에 맞춘다.
// Android 는 슬라이더에 음수 여백(-12)을 주므로 남는 안쪽 여백이 작다.
const TRACK_INSET = Platform.OS === 'android' ? 4 : 15;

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
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 'short' && (
              <ShortStep cat={cat} scores={scores} setAxis={setAxis} disabled={busy} moreOpen={moreOpen} onToggleMore={() => setMoreOpen((o) => !o)} />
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

// 짧은 리뷰 — 처음에는 향미를 버블로만 보여 주고, 버블을 누르면 아래에 그 향미의 슬라이더 카드가 펼쳐진다.
// 15개 슬라이더를 한꺼번에 늘어놓으면 길고 부담스러워서 한 번에 하나만 연다. 주종별 주요 6개를 먼저, 나머지는 '+ 9개 더'.
// 버블을 열기만 해서는 점수가 들어가지 않는다 — 카드의 빈 막대를 눌러야 평가된다(null=평가 안 함 유지).
const EASE = Easing.bezier(0.2, 0.7, 0.2, 1);

function ShortStep({
  cat, scores, setAxis, disabled, moreOpen, onToggleMore,
}: {
  cat?: Cat | null;
  scores: FlavorScores;
  setAxis: (ax: FlavorAxis, v: number | null) => void;
  disabled?: boolean;
  moreOpen: boolean;
  onToggleMore: () => void;
}) {
  const { primary, rest } = splitAxes(cat);
  const [active, setActive] = useState<FlavorAxis | null>(null);
  // 접히는 동안에도 마지막 향미를 보여 주도록 따로 기억한다
  const [shown, setShown] = useState<FlavorAxis | null>(null);
  const toggle = (ax: FlavorAxis) => {
    if (active === ax) { setActive(null); return; }
    setActive(ax);
    setShown(ax);
  };
  const bubble = (ax: FlavorAxis) => (
    <Bubble key={ax} label={AXIS_INFO[ax].label} value={scores[ax]} word={scores[ax] != null ? intensityWord(ax, scores[ax] as number) : null} active={active === ax} onPress={() => toggle(ax)} />
  );
  return (
    <View>
      <T style={{ fontSize: 13, color: ink(60), marginBottom: 12 }}>
        {tr('Tap a note you noticed and set how strong it was.', '느낀 향미를 눌러 세기를 정해 주세요.')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {primary.map(bubble)}
        {rest.length > 0 && (
          <Bubble
            label={moreOpen ? tr('Less', '접기') : tr(`+ ${rest.length} more`, `+ ${rest.length}개 더`)}
            value={null}
            word={null}
            active={false}
            dashed
            expanded={moreOpen}
            onPress={() => {
              // 접을 때 열려 있던 카드가 나머지 항목이면 함께 닫는다
              if (moreOpen && active && rest.includes(active)) setActive(null);
              onToggleMore();
            }}
          />
        )}
      </View>
      {rest.length > 0 && (
        <Collapse open={moreOpen}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 8 }}>{rest.map(bubble)}</View>
        </Collapse>
      )}
      <Collapse open={!!active}>
        {shown && <AxisPanel ax={shown} v={scores[shown]} setAxis={setAxis} disabled={disabled} />}
      </Collapse>
    </View>
  );
}

// 접었다 펴기 — 실제 내용 높이까지 높이를 늘리며 서서히 나타난다. 높이는 네이티브 드라이버를 쓸 수 없어 JS로 움직인다.
function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [h, setH] = useState(0);
  const anim = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    const t = Animated.timing(anim, { toValue: open ? 1 : 0, duration: 280, easing: EASE, useNativeDriver: false });
    t.start();
    return () => t.stop();
  }, [open, anim]);
  return (
    <Animated.View
      style={{ height: anim.interpolate({ inputRange: [0, 1], outputRange: [0, h] }), opacity: anim, overflow: 'hidden' }}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      pointerEvents={open ? 'auto' : 'none'}
    >
      {/* 절대 위치로 두어 바깥 높이와 상관없이 본래 높이를 잰다 */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}

// 향미 버블 — 누르면 살짝 눌렸다 돌아온다. 평가하면 채워지고 점수가 붙는다, 열려 있으면 테두리가 밝다.
function Bubble({
  label, value, word, active, dashed, expanded, onPress,
}: {
  label: string; value: number | null; word: string | null; active: boolean; dashed?: boolean; expanded?: boolean; onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const press = (to: number) => Animated.spring(scale, { toValue: to, speed: 40, bounciness: 7, useNativeDriver: true }).start();
  const rated = value != null;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => press(0.93)}
      onPressOut={() => press(1)}
      accessibilityRole="button"
      accessibilityLabel={dashed ? label : `${label}, ${rated ? `${word} (${value})` : tr('not rated', '평가 안 함')}`}
      accessibilityState={dashed ? { expanded } : { selected: active }}
    >
      <Animated.View
        style={{
          transform: [{ scale }],
          flexDirection: 'row', alignItems: 'center', gap: 6,
          minHeight: 40, paddingHorizontal: 15, borderRadius: 20,
          borderWidth: 1.5, borderStyle: dashed ? 'dashed' : 'solid',
          borderColor: active ? C.accent : rated ? 'transparent' : C.neutral300,
          backgroundColor: rated ? C.accent100 : 'transparent',
        }}
      >
        <T sb style={{ fontSize: 14, color: rated || active ? C.accent800 : dashed ? ink(65) : ink(85) }}>{label}</T>
        {rated && <T sb style={{ fontSize: 14, color: C.accent700 }}>{String(value)}</T>}
      </Animated.View>
    </Pressable>
  );
}

// 슬라이더 카드 — 다른 향미로 바꾸면 내용이 살짝 떠오르며 바뀐다.
function AxisPanel({ ax, v, setAxis, disabled }: { ax: FlavorAxis; v: number | null; setAxis: (ax: FlavorAxis, v: number | null) => void; disabled?: boolean }) {
  const [width, setWidth] = useState(0);
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    enter.setValue(0);
    const t = Animated.timing(enter, { toValue: 1, duration: 240, easing: EASE, useNativeDriver: true });
    t.start();
    return () => t.stop();
  }, [ax, enter]);
  const on = v != null;
  const info = AXIS_INFO[ax];
  return (
    <View style={{ marginTop: 14, backgroundColor: C.card, borderRadius: 18, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 16 }}>
      <Animated.View style={{ opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 }}>
          <T sb style={{ flex: 1, fontSize: 16 }}>{info.label}</T>
          {/* 세기 표현과 점수 — 슬라이더를 움직이면 같이 바뀐다(예: 살짝 달콤 (3) → 꽤 달콤 (7)) */}
          {on ? (
            <T sb style={{ fontSize: 14.5, color: C.accent700 }}>{`${intensityWord(ax, v as number)} (${v})`}</T>
          ) : (
            <T style={{ fontSize: 13, color: ink(50) }}>{tr('Tap the bar', '막대를 눌러 주세요')}</T>
          )}
          {/* 지우기 = 평가 안 함(null)으로 되돌림. 0(느끼지 못함)과 다르다 */}
          {on && !disabled && (
            <Pressable
              onPress={() => setAxis(ax, null)}
              hitSlop={8}
              style={{ minWidth: 32, minHeight: 28, alignItems: 'flex-end', justifyContent: 'center' }}
              accessibilityRole="button"
              accessibilityLabel={tr(`Clear ${info.label}`, `${info.label} 지우기`)}
            >
              <T style={{ fontSize: 14, color: ink(45) }}>✕</T>
            </Pressable>
          )}
        </View>
        {on ? (
          <Slider
            style={{ height: 40, marginHorizontal: Platform.OS === 'android' ? -12 : 0 }}
            minimumValue={SCORE_MIN}
            maximumValue={SCORE_MAX}
            step={1}
            value={v as number}
            disabled={disabled}
            onValueChange={(x: number) => setAxis(ax, x)}
            onSlidingComplete={(x: number) => setAxis(ax, x)}
            minimumTrackTintColor={C.accent}
            maximumTrackTintColor={C.neutral300}
            thumbTintColor={C.accent}
            accessibilityLabel={tr(`${info.label} intensity`, `${info.label} 강도`)}
            accessibilityValue={{ text: `${intensityWord(ax, v as number)} (${v})` }}
          />
        ) : (
          // 평가 전 — 손잡이 없는 빈 막대. 누른 위치가 첫 점수가 되고 그때부터 슬라이더로 바뀐다.
          <Pressable
            disabled={disabled}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            onPress={(e) => {
              const s = scoreAt(e.nativeEvent.locationX - TRACK_INSET, width - TRACK_INSET * 2);
              setAxis(ax, s ?? Math.round((SCORE_MIN + SCORE_MAX) / 2));
            }}
            // 막대는 슬라이더 막대처럼 양 끝까지 그리고, 점수 계산만 손잡이 여백(TRACK_INSET)을 뺀다
            style={{ height: 40, justifyContent: 'center' }}
            accessibilityRole="button"
            accessibilityLabel={tr(`Rate ${info.label}`, `${info.label} 평가하기`)}
            accessibilityHint={tr('Where you tap becomes the score', '누른 위치가 점수가 돼요')}
          >
            <View style={{ height: 4, borderRadius: 2, backgroundColor: C.neutral300 }} />
          </Pressable>
        )}
        {/* 0과 10이 무슨 뜻인지(예: 드라이 ↔ 아주 달콤) */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: -6 }}>
          <T numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: ink(45) }}>{info.lo}</T>
          <T numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: ink(45), textAlign: 'right' }}>{info.hi}</T>
        </View>
      </Animated.View>
    </View>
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
