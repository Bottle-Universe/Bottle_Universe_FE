// ReviewSheet — 바틀 상세의 "리뷰 작성" 팝업. 짧은 리뷰(15축 슬라이더) | 긴 리뷰(본문 → LLM 분석) 중 택1.
// 대표 리뷰 1개 정책: 수정 시 방식 변경 가능, 저장하면 서버가 기존 점수를 새 점수로 교체한다.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { C, font, ink, paper, radius, shadow } from '../theme/tokens';
import { Btn, FormNotice, T } from '../components/ui';
import { AXIS_INFO, FLAVOR_AXES, FlavorAxis, FlavorScores, SCORE_MAX, SCORE_MIN, emptyScores, ratedCount } from '../reviews/axes';
import { LONG_MAX, LONG_MIN, Review, ReviewType, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';
import { tr } from '../i18n';

const SLIDER_REST = 5; // 미평가 축의 썸 표시 위치 — 값으로 제출되지 않음

type Step = 'pick' | ReviewType;

export default function ReviewSheet({
  productId, name, existing, onClose, onSaved,
}: {
  productId: string;
  name: string;
  existing: Review | null;
  onClose: () => void;
  onSaved: (r: Review) => void;
}) {
  const [step, setStep] = useState<Step>(existing ? existing.type : 'pick');
  // 짧은 리뷰 초안 — 기존 짧은 리뷰면 그 점수, 아니면 전부 null(슬라이더 기본값 자동 제출 금지)
  const [scores, setScores] = useState<FlavorScores>(() =>
    existing && existing.type === 'short' ? { ...existing.scores } : emptyScores());
  const [body, setBody] = useState(existing && existing.type === 'long' ? existing.body || '' : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const aiConsent = useAiConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  const [aiDeclinedNote, setAiDeclinedNote] = useState(false);

  // 등장 — 배경 페이드 + 시트 슬라이드업
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 240, easing: Easing.bezier(0.2, 0.7, 0.2, 1), useNativeDriver: true }).start();
  }, [anim]);

  const rated = ratedCount(scores);
  const bodyLen = body.trim().length;
  const switching = !!existing && step !== 'pick' && step !== existing.type;
  const canSubmit = !busy && (step === 'short' ? rated > 0 : step === 'long' ? bodyLen >= LONG_MIN && bodyLen <= LONG_MAX : false);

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
    setAiDeclinedNote(false);
    await setAiConsent('granted');
    void saveReview();
  };

  const handleConsentDecline = async () => {
    setConsentOpen(false);
    await setAiConsent('denied');
    setAiDeclinedNote(true);
  };

  // Android 뒤로가기 — 작성 창만 닫는다(저장 중엔 무시). 앱 전체 처리(useHardwareBack)보다 나중에 등록돼 먼저 받는다.
  const backRef = useRef({ busy, consentOpen, onClose });
  backRef.current = { busy, consentOpen, onClose };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backRef.current.consentOpen) { setConsentOpen(false); return true; }
      if (!backRef.current.busy) backRef.current.onClose();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10 }}>
      {/* 배경 — 탭하면 닫힘(저장 중엔 잠금) */}
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: paper(72), opacity: anim }}>
        <Pressable style={{ flex: 1 }} onPress={busy ? undefined : onClose} accessibilityLabel={tr('Close review', '리뷰 닫기')} />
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
          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontSize: 10, letterSpacing: 10 * 0.11, textTransform: 'uppercase', color: ink(55) }}>
                {existing ? tr('Edit your review', '리뷰 수정') : tr('Add a review', '리뷰 쓰기')}
              </T>
              <T sb numberOfLines={1} style={{ fontSize: 16.5, marginTop: 4 }}>{name}</T>
            </View>
            <Btn kind="ghost" label={tr('Close', '닫기')} onPress={busy ? undefined : onClose} textStyle={{ fontSize: 12 }} />
          </View>

          {/* 방식 전환 — 작성 단계에서만 */}
          {step !== 'pick' && (
            <View style={{ paddingHorizontal: 20 }}>
              <Segmented value={step} onChange={(v) => { setErr(null); setStep(v); }} disabled={busy} />
              {switching && (
                <T style={{ fontSize: 10.5, lineHeight: 15, color: ink(55), marginTop: 6 }}>
                  {existing!.type === 'short'
                    ? tr('Saving replaces your previous quick review and its scores.', '저장하면 이전 간단 리뷰와 점수를 대신해요.')
                    : tr('Saving replaces your previous written review and its scores.', '저장하면 이전 글 리뷰와 점수를 대신해요.')}
                </T>
              )}
            </View>
          )}

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 'pick' && <PickStep onPick={setStep} />}
            {step === 'short' && <ShortStep scores={scores} setAxis={setAxis} disabled={busy} />}
            {step === 'long' && (
              <LongStep
                body={body}
                setBody={setBody}
                disabled={busy}
                aiDeclined={aiDeclinedNote || aiConsent === 'denied'}
                onSwitchToShort={() => { setErr(null); setAiDeclinedNote(false); setStep('short'); }}
              />
            )}
          </ScrollView>

          {/* 하단 액션 */}
          {step !== 'pick' && (
            <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 26, borderTopWidth: 1, borderTopColor: C.neutral200, gap: 8 }}>
              {!!err && <FormNotice tone="error">{err}</FormNotice>}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T style={{ flex: 1, fontSize: 10.5, color: ink(55) }}>
                  {step === 'short'
                    ? tr(`${rated} of ${FLAVOR_AXES.length} rated`, `${FLAVOR_AXES.length}개 중 ${rated}개 평가`) + (rated === 0 ? tr(' · rate at least one', ' · 하나 이상 평가해 주세요') : '')
                    : bodyLen < LONG_MIN ? tr(`${LONG_MIN - bodyLen} more characters needed`, `${LONG_MIN - bodyLen}자 더 필요해요`) : `${bodyLen} / ${LONG_MAX}`}
                </T>
                {step === 'short' && rated > 0 && !busy && (
                  <Btn kind="ghost" label={tr('Clear', '지우기')} textStyle={{ fontSize: 12 }} onPress={() => setScores(emptyScores())} />
                )}
                <Btn kind="primary" label={busy ? tr('Saving…', '저장 중…') : existing ? tr('Save changes', '변경 저장') : tr('Submit', '등록')} disabled={!canSubmit} onPress={submit} />
              </View>
            </View>
          )}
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

// 작성 방식 선택 카드
function PickStep({ onPick }: { onPick: (s: ReviewType) => void }) {
  const card = (type: ReviewType, title: string, desc: string) => (
    <Pressable
      key={type}
      onPress={() => onPick(type)}
      style={({ pressed }) => [
        { backgroundColor: C.card, borderRadius: radius, paddingVertical: 14, paddingHorizontal: 14 },
        pressed && { opacity: 0.6 },
      ]}
    >
      <T sb style={{ fontSize: 14 }}>{title}</T>
      <T style={{ fontSize: 11.5, lineHeight: 17, color: ink(65), marginTop: 4 }}>{desc}</T>
    </Pressable>
  );
  return (
    <View style={{ gap: 10, paddingBottom: 20 }}>
      <T style={{ fontSize: 11.5, lineHeight: 17, color: ink(65) }}>
        {tr('Choose one way to review. You can switch later — your scores will be replaced, not added twice.', '리뷰 방식을 하나 고르세요. 나중에 바꿀 수 있어요 — 점수는 두 번 더해지지 않고 바뀌어요.')}
      </T>
      {card('short', tr('Quick review', '간단 리뷰'), tr('Rate the flavor notes you noticed on 0–10 sliders.', '느낀 향미를 0–10 슬라이더로 평가해요.'))}
      {card('long', tr('Written review', '글 리뷰'), tr('Describe the taste in your own words — our AI turns it into flavor scores.', '맛을 내 말로 적어 주세요 — AI가 향미 점수로 바꿔요.'))}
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
        style={{ flex: 1, paddingVertical: 7, borderRadius: radius - 3, alignItems: 'center', backgroundColor: on ? C.accent100 : 'transparent' }}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
      >
        <T sb style={{ fontSize: 12, color: on ? C.accent800 : ink(55) }}>{label}</T>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', padding: 3, borderRadius: radius, backgroundColor: C.card }}>
      {opt('short', tr('Quick', '간단'))}
      {opt('long', tr('Written', '글'))}
    </View>
  );
}

// 짧은 리뷰 — 축별 슬라이더. 손대지 않은 축은 null(흐리게), 슬라이더를 만지면 평가로 전환.
function ShortStep({ scores, setAxis, disabled }: { scores: FlavorScores; setAxis: (ax: FlavorAxis, v: number | null) => void; disabled?: boolean }) {
  return (
    <View>
      <T style={{ fontSize: 11, lineHeight: 16, color: ink(60), marginBottom: 6 }}>
        {tr('Rate how strong each note is — not how much you like it. 0 means you didn’t notice it; leave a note untouched if you’re not sure.', '좋고 싫음이 아니라 각 향미가 얼마나 강했는지 평가해요. 0은 느끼지 못했다는 뜻이고, 잘 모르겠으면 건드리지 않고 두세요.')}
      </T>
      {FLAVOR_AXES.map((ax) => {
        const v = scores[ax];
        const on = v != null;
        const info = AXIS_INFO[ax];
        return (
          <View key={ax} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: ink(6) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T sb style={{ flex: 1, fontSize: 12.5, color: on ? C.text : ink(60) }}>{info.label}</T>
              <T sb style={{ fontSize: 13, minWidth: 22, textAlign: 'right', color: on ? C.accent700 : ink(35) }}>{on ? String(v) : '—'}</T>
              <Pressable
                onPress={on && !disabled ? () => setAxis(ax, null) : undefined}
                hitSlop={8}
                style={{ width: 44, alignItems: 'flex-end', opacity: on ? 1 : 0 }}
                accessibilityLabel={tr(`Clear ${info.label}`, `${info.label} 지우기`)}
                disabled={!on || disabled}
              >
                <T style={{ fontSize: 10.5, color: ink(55) }}>{tr('Clear', '지우기')}</T>
              </Pressable>
            </View>
            <View style={{ opacity: on ? 1 : 0.4 }}>
              <Slider
                style={{ height: 30, marginHorizontal: Platform.OS === 'android' ? -12 : 0 }}
                minimumValue={SCORE_MIN}
                maximumValue={SCORE_MAX}
                step={1}
                value={on ? (v as number) : SLIDER_REST}
                disabled={disabled}
                onSlidingStart={(x: number) => { if (!on) setAxis(ax, x); }}
                onValueChange={(x: number) => setAxis(ax, x)}
                onSlidingComplete={(x: number) => setAxis(ax, x)}
                minimumTrackTintColor={on ? C.accent : C.neutral300}
                maximumTrackTintColor={C.neutral300}
                thumbTintColor={on ? C.accent : C.neutral600}
                accessibilityLabel={tr(`${info.label} intensity`, `${info.label} 강도`)}
              />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 }}>
              <T style={{ fontSize: 9, color: ink(40) }}>{`0 · ${info.lo}`}</T>
              <T style={{ fontSize: 9, color: ink(40) }}>{`${info.hi} · 10`}</T>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// 긴 리뷰 — 본문 입력. 분석은 저장 후 서버에서 비동기로 진행.
function LongStep({
  body, setBody, disabled, aiDeclined, onSwitchToShort,
}: {
  body: string;
  setBody: (s: string) => void;
  disabled?: boolean;
  aiDeclined?: boolean;
  onSwitchToShort: () => void;
}) {
  return (
    <View style={{ paddingBottom: 6, gap: 10 }}>
      <T style={{ fontSize: 11, lineHeight: 16, color: ink(60) }}>
        {tr('Describe the aroma, palate and finish. After you submit, our AI (Anthropic) scores the flavor notes you mention — notes you don’t mention stay unrated.', '향, 맛, 여운을 적어 주세요. 등록하면 외부 AI(Anthropic)가 언급한 향미에 점수를 매겨요 — 언급하지 않은 향미는 평가하지 않아요.')}
      </T>
      {aiDeclined && (
        <View style={{ backgroundColor: C.card, borderRadius: radius, padding: 12, gap: 8, borderWidth: 1, borderColor: C.neutral200 }}>
          <T style={{ fontSize: 11.5, lineHeight: 17, color: ink(75) }}>
            {tr(
              'External AI data sharing is declined, so written reviews are not sent for AI analysis. You can rate flavor notes directly without AI using a quick review, or tap Submit to review consent again.',
              '외부 AI 데이터 전송을 거부해 글 리뷰는 전송하지 않아요. AI 없이 간단 리뷰(슬라이더)로 평가하거나, 등록을 눌러 다시 동의할 수 있어요.',
            )}
          </T>
          <Btn
            kind="secondary"
            label={tr('Switch to quick review (no AI)', '간단 리뷰로 전환 (AI 미사용)')}
            onPress={disabled ? undefined : onSwitchToShort}
            style={{ alignSelf: 'flex-start' }}
            textStyle={{ fontSize: 12 }}
          />
        </View>
      )}
      <TextInput
        value={body}
        onChangeText={(t) => setBody(t.slice(0, LONG_MAX))}
        editable={!disabled}
        multiline
        textAlignVertical="top"
        placeholder={tr('e.g. Rich dried fruit and toffee on the nose, a warming oaky palate with a hint of smoke and a long, spicy finish.', '예: 진한 말린 과일과 토피 향, 은은한 스모크가 감도는 따뜻한 오크 풍미, 길고 스파이시한 여운.')}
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
