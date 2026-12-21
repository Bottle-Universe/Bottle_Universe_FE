// ReviewSheet — 바틀 상세의 "리뷰 작성" 팝업. 짧은 리뷰(향미 점수) | 긴 리뷰(본문 → LLM 분석) 중 택1.
// 대표 리뷰 1개 정책: 수정 시 방식 변경 가능, 저장하면 서버가 기존 점수를 새 점수로 교체한다.
// 방식 선택 화면은 두지 않는다 — 위쪽 탭이 같은 선택을 하므로, 열면 바로 점수 탭(기존 리뷰면 그 방식)으로 시작한다.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { C, font, ink, paper, radius, shadow } from '../theme/tokens';
import type { Cat } from '../data/bottles';
import { BU } from '../data/bottles';
import { Btn, FormNotice, T } from '../components/ui';
import { AXIS_INFO, FLAVOR_AXES, FlavorAxis, FlavorScores, SCORE_MAX, SCORE_MIN, emptyScores, ratedCount } from '../reviews/axes';
import { isDraftDirty, restHasScore, scoreAt, splitAxes } from '../reviews/focus';
import { LONG_MAX, LONG_MIN, Review, ReviewType, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';
import { tr } from '../i18n';

// 슬라이더 양 끝에서 썸 중심까지의 거리 — 평가 전 점선 막대의 점과 누른 위치→점수 계산을 실제 슬라이더 눈금에 맞춘다.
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
  const [aiDeclinedNote, setAiDeclinedNote] = useState(false);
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
    setAiDeclinedNote(false);
    await setAiConsent('granted');
    void saveReview();
  };

  const handleConsentDecline = async () => {
    setConsentOpen(false);
    await setAiConsent('denied');
    setAiDeclinedNote(true);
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
          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontSize: 10, letterSpacing: 10 * 0.11, textTransform: 'uppercase', color: ink(55) }}>
                {existing ? tr('Edit your review', '리뷰 수정') : tr('Add a review', '리뷰 쓰기')}
              </T>
              <T sb numberOfLines={1} style={{ fontSize: 16.5, marginTop: 4 }}>{name}</T>
            </View>
            <Btn kind="ghost" label={tr('Close', '닫기')} onPress={requestClose} textStyle={{ fontSize: 13 }} />
          </View>

          {/* 방식 전환 탭 */}
          <View style={{ paddingHorizontal: 20 }}>
            <Segmented value={step} onChange={(v) => { setErr(null); setConfirmClose(false); setStep(v); }} disabled={busy} />
            {switching && (
              <T style={{ fontSize: 12, lineHeight: 17, color: ink(60), marginTop: 6 }}>
                  {existing!.type === 'short'
                    ? tr('Saving replaces your previous quick review and its scores.', '저장하면 이전 간단 리뷰와 점수를 대신해요.')
                    : tr('Saving replaces your previous written review and its scores.', '저장하면 이전 글 리뷰와 점수를 대신해요.')}
              </T>
            )}
          </View>

          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {step === 'short' && (
              <ShortStep cat={cat} scores={scores} setAxis={setAxis} disabled={busy} moreOpen={moreOpen} onToggleMore={() => setMoreOpen((o) => !o)} />
            )}
            {step === 'long' && (
              <LongStep
                body={body}
                setBody={setBody}
                disabled={busy}
                aiDeclined={aiDeclinedNote || aiConsent === 'denied'}
                consentPending={aiConsent === 'unset' && !aiDeclinedNote}
                onSwitchToShort={() => { setErr(null); setAiDeclinedNote(false); setStep('short'); }}
              />
            )}
          </ScrollView>

          {/* 하단 액션 — 닫기 확인 중이면 그 자리에 확인 줄을 띄운다 */}
          <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 26, borderTopWidth: 1, borderTopColor: C.neutral200, gap: 8 }}>
            {confirmClose ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <T style={{ flex: 1, fontSize: 13, lineHeight: 18 }}>
                  {tr('Close without saving? What you entered will be lost.', '저장하지 않고 닫을까요? 입력한 내용은 사라져요.')}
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
                      ? tr(`${rated} of ${FLAVOR_AXES.length} rated`, `${FLAVOR_AXES.length}개 중 ${rated}개 평가`) + (rated === 0 ? tr(' · rate at least one', ' · 하나 이상 평가해 주세요') : '')
                      : bodyLen < LONG_MIN ? tr(`${LONG_MIN - bodyLen} more characters needed`, `${LONG_MIN - bodyLen}자 더 필요해요`) : `${bodyLen} / ${LONG_MAX}`}
                  </T>
                  {step === 'short' && rated > 0 && !busy && (
                    <Btn kind="ghost" label={tr('Clear all', '모두 지우기')} textStyle={{ fontSize: 13 }} onPress={() => setScores(emptyScores())} />
                  )}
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

// 짧은 리뷰 — 주종별 주요 6개를 먼저, 나머지는 '더 보기'로 접는다(주종을 모르면 15개 전부).
// 평가 전 항목은 손잡이 없는 점선 막대 — 누른 위치가 첫 점수가 되고 그때부터 슬라이더로 바뀐다.
// 손잡이를 가운데 두면 5점을 준 것처럼 보이고, 스크롤하다 스치면 점수가 들어가서 이렇게 나눴다.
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
  const row = (ax: FlavorAxis) => <AxisRow key={ax} ax={ax} v={scores[ax]} setAxis={setAxis} disabled={disabled} />;
  return (
    <View>
      <T style={{ fontSize: 12.5, lineHeight: 18, color: ink(65), marginBottom: 4 }}>
        {tr('Rate how strong each note was, 0–10 — not how much you liked it. 0 means you didn’t notice it. Notes you leave untouched aren’t saved.', '좋고 싫음이 아니라 얼마나 강했는지 0–10으로 정해요. 0은 느끼지 못했다는 뜻이고, 손대지 않은 항목은 저장되지 않아요.')}
      </T>
      {rest.length > 0 && cat && (
        <T sb style={{ fontSize: 12, color: C.accent700, marginTop: 10 }}>
          {tr(`Key notes for ${BU.cats[cat].ko}`, `${BU.cats[cat].ko} 주요 항목`)}
        </T>
      )}
      {primary.map(row)}
      {rest.length > 0 && (
        <Pressable
          onPress={onToggleMore}
          style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
        >
          <T sb style={{ fontSize: 13.5, color: C.accent700 }}>
            {moreOpen ? tr('Hide other notes', '나머지 항목 접기') : tr(`Show ${rest.length} more notes`, `나머지 ${rest.length}개 항목 보기`)}
          </T>
          <T style={{ fontSize: 14, color: C.accent700 }}>{moreOpen ? '⌃' : '⌄'}</T>
        </Pressable>
      )}
      {moreOpen && rest.map(row)}
    </View>
  );
}

function AxisRow({ ax, v, setAxis, disabled }: { ax: FlavorAxis; v: number | null; setAxis: (ax: FlavorAxis, v: number | null) => void; disabled?: boolean }) {
  const [width, setWidth] = useState(0);
  const on = v != null;
  const info = AXIS_INFO[ax];
  return (
    <View style={{ paddingTop: 10, paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: ink(7) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 }}>
        <T sb style={{ fontSize: 14.5, color: on ? C.text : ink(80) }}>{info.label}</T>
        <T numberOfLines={1} style={{ flex: 1, fontSize: 12, color: ink(45) }}>{`${info.lo} ↔ ${info.hi}`}</T>
        {/* 0(느끼지 못함)은 '—'(평가 안 함)과 헷갈리지 않게 낮은 쪽 뜻을 붙여 보인다 */}
        <T sb style={{ fontSize: 14.5, color: on ? C.accent700 : ink(40) }}>
          {!on ? '—' : v === 0 ? `0 · ${info.lo}` : String(v)}
        </T>
        {on && !disabled && (
          <Pressable
            onPress={() => setAxis(ax, null)}
            hitSlop={8}
            style={{ minWidth: 44, minHeight: 32, alignItems: 'flex-end', justifyContent: 'center' }}
            accessibilityRole="button"
            accessibilityLabel={tr(`Clear ${info.label}`, `${info.label} 지우기`)}
          >
            <T style={{ fontSize: 12.5, color: ink(60) }}>{tr('Clear', '지우기')}</T>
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
        />
      ) : (
        // 평가 전 — 슬라이더 대신 누르는 막대. 스크롤 중에는 눌림이 취소돼 스치기만 해서는 점수가 들어가지 않는다.
        // iOS 는 한쪽 테두리만 점선으로 그리지 못해 옅은 선 위에 점 11개(0~10 눈금)로 표시한다.
        <Pressable
          disabled={disabled}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => {
            const s = scoreAt(e.nativeEvent.locationX - TRACK_INSET, width - TRACK_INSET * 2);
            setAxis(ax, s ?? Math.round((SCORE_MIN + SCORE_MAX) / 2));
          }}
          style={{ height: 40, justifyContent: 'center', paddingHorizontal: TRACK_INSET }}
          accessibilityRole="button"
          accessibilityLabel={tr(`Rate ${info.label}`, `${info.label} 평가하기`)}
          accessibilityHint={tr('Where you tap becomes the score', '누른 위치가 점수가 돼요')}
        >
          <View style={{ justifyContent: 'center' }}>
            <View style={{ position: 'absolute', left: 0, right: 0, height: 2, borderRadius: 1, backgroundColor: ink(9) }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              {Array.from({ length: SCORE_MAX - SCORE_MIN + 1 }, (_, i) => (
                <View key={i} style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: ink(i === 0 || i === SCORE_MAX ? 45 : 28) }} />
              ))}
            </View>
          </View>
        </Pressable>
      )}
    </View>
  );
}

// 긴 리뷰 — 본문 입력. 분석은 저장 후 서버에서 비동기로 진행.
function LongStep({
  body, setBody, disabled, aiDeclined, consentPending, onSwitchToShort,
}: {
  body: string;
  setBody: (s: string) => void;
  disabled?: boolean;
  aiDeclined?: boolean;
  consentPending?: boolean;
  onSwitchToShort: () => void;
}) {
  return (
    <View style={{ paddingBottom: 6, gap: 10 }}>
      <T style={{ fontSize: 12.5, lineHeight: 18, color: ink(65) }}>
        {tr('Describe the aroma, palate and finish. After you submit, our AI (Anthropic) scores the flavor notes you mention — notes you don’t mention stay unrated.', '향, 맛, 여운을 적어 주세요. 등록하면 외부 AI(Anthropic)가 언급한 향미에 점수를 매겨요 — 언급하지 않은 향미는 평가하지 않아요.')}
      </T>
      {/* 동의 전 — 다 쓰고 등록을 눌러서야 알게 되지 않도록 미리 알린다 */}
      {consentPending && !aiDeclined && (
        <View style={{ backgroundColor: C.card, borderRadius: radius, paddingVertical: 10, paddingHorizontal: 12 }}>
          <T style={{ fontSize: 12.5, lineHeight: 18, color: ink(75) }}>
            {tr('When you submit, we’ll ask once for consent to send your text to the external AI. If you decline, it isn’t sent.', '등록할 때 외부 AI 전송 동의를 한 번 물어요. 동의하지 않으면 글은 전송되지 않아요.')}
          </T>
        </View>
      )}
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
