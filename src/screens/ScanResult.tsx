// ScanResult — 스캔 후 인식 결과 팝업. AI가 읽은 라벨 + 후보 목록에서 사용자가 확정.
// 못 찾으면 인식된 국가 안에서 이름으로 재검색(폴백). "아무거나 자동 등록"을 대체한다.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { abvText } from '../data/abv';
import { BU } from '../data/bottles';
import { BUState, useBU, isDrunk, isMember } from '../state/store';
import { openAuthPatch, recordLabel } from '../state/authNav';
import { canAutoRecognize, Candidate, categoryLabel, RecognitionResult } from '../scan/recognizer';
import { countryName, regionName } from '../data/dogam';
import { C, font, ink, shadow } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { Btn, T, Tag } from '../components/ui';
import { Panel, Press, PressScale, Reveal, Sprout, Veil } from '../components/Motion';
import { FLAVOR_AXES } from '../reviews/axes';
import { getLang, tr } from '../i18n';


// 15축 순서 (백엔드 axes.py와 동일)
const AXES_ORDER = FLAVOR_AXES;

// 등록 전 향미 미리보기 — 15축 컴팩트 막대. 미언급(null) 축은 흐리게.
function FlavorBars({ flavor, color }: { flavor: { scores: Record<string, number | null>; coverage?: number }; color: string }) {
  const scores = flavor.scores || {};
  return (
    <View style={{ marginTop: 6 }}>
      <Sprout h={22} delay={260} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
        {AXES_ORDER.map((ax) => {
          const v = scores[ax];
          const known = typeof v === 'number';
          const h = Math.max(2, ((known ? (v as number) : 0) / 10) * 20);
          return <View key={ax} style={{ flex: 1, height: h, borderRadius: 1, backgroundColor: known ? color : ink(10) }} />;
        })}
      </Sprout>
      <T style={{ fontSize: 9, color: ink(45), marginTop: 3 }}>
        {tr('Flavor profile', '향미 프로필') + (flavor.coverage != null ? tr(` · ${Math.round(flavor.coverage * 100)}% mentioned`, ` · ${Math.round(flavor.coverage * 100)}% 언급`) : '')}
      </T>
    </View>
  );
}

const SHEET_MAX_W = 580;
const SHEET_PAD = 20;

// 촬영한 병 확인 — 원본 이미지 위에 인식된 병 영역(box)만 남기고 바깥을 어둡게 + 테두리 라벨링.
// box=[ymin,xmin,ymax,xmax] 0~1000. 이미지 실제 비율을 받아 컨테이너 aspectRatio로 맞춰 좌표를 정확히 정렬.
// onAdjust 는 사진첩 사진일 때만 넘긴다 — 결과가 틀렸을 때 바로 보이도록 사진 바로 위에 둔다.
function BottleConfirm({ uri, box, onAdjust }: { uri: string; box: [number, number, number, number] | null; onAdjust?: () => void }) {
  const fromPhoto = !!onAdjust;
  const [ar, setAr] = useState(0.72); // 가로/세로 — 기본 세로 병 비율
  const { width: winW } = useWindowDimensions();
  const maxW = Math.min(winW, SHEET_MAX_W) - SHEET_PAD * 2;
  // 세로 사진은 높이 260, 가로 사진은 너비를 기준으로 맞춘다. 좁은 화면에서도 넘치거나 잘리지 않는다.
  const previewW = ar < 1.3 ? Math.min(maxW, 260 * ar) : maxW;
  useEffect(() => {
    let alive = true;
    Image.getSize(uri, (w, h) => { if (alive && w && h) setAr(w / h); }, () => { /* 실패 시 기본 비율 */ });
    return () => { alive = false; };
  }, [uri]);
  const dim = 'rgba(18,16,15,0.62)'; // 병 바깥 어둡게
  const top = box ? box[0] / 10 : 0, left = box ? box[1] / 10 : 0;
  const bottom = box ? 100 - box[2] / 10 : 0, right = box ? 100 - box[3] / 10 : 0;
  return (
    <View style={{ marginTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <T style={{ fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: ink(55) }}>
          {fromPhoto ? tr('Scanned area', '스캔한 부분') : box ? tr('Captured bottle · detected area', '촬영한 바틀 · 인식 영역') : tr('Captured bottle', '촬영한 바틀')}
        </T>
        {onAdjust && <Btn kind="ghost" label={tr('Adjust area', '영역 다시 맞추기')} onPress={onAdjust} textStyle={{ fontSize: 12.5, color: C.accent700 }} />}
      </View>
      <View style={{ width: previewW, height: previewW / ar, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000', alignSelf: 'center' }}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={fromPhoto ? tr('Scanned area', '스캔한 부분') : tr('Captured bottle', '촬영한 바틀')} />
        {box ? (
          <>
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: `${top}%`, backgroundColor: dim }} />
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${bottom}%`, backgroundColor: dim }} />
            <View style={{ position: 'absolute', top: `${top}%`, bottom: `${bottom}%`, left: 0, width: `${left}%`, backgroundColor: dim }} />
            <View style={{ position: 'absolute', top: `${top}%`, bottom: `${bottom}%`, right: 0, width: `${right}%`, backgroundColor: dim }} />
            <View style={{ position: 'absolute', top: `${top}%`, bottom: `${bottom}%`, left: `${left}%`, right: `${right}%`, borderWidth: 2, borderColor: C.accent, borderRadius: 2 }} />
          </>
        ) : null}
      </View>
      <T style={{ fontSize: 12, color: C.muted, marginTop: 6, lineHeight: 15 }}>
        {box ? tr('Confirm the highlighted bottle, then pick a candidate below to register', '표시된 바틀을 확인한 뒤 아래 후보 중 하나를 골라 등록하세요') : fromPhoto ? tr('From your photo library', '사진첩에서 고른 사진') : tr('Your captured photo', '촬영한 사진')}
      </T>
    </View>
  );
}

function CandRow({ c, member, onPick }: { c: Candidate; member: boolean; onPick: () => void }) {
  const tasted = isDrunk(c.id);
  const clKo = BU.clusters[c.cl]?.ko || c.cl;
  const meta = [BU.cats[c.cat].ko, abvText(c), regionName(c.rg)].filter(Boolean).join(' · ');
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: ink(7) }}>
      <PressScale accessibilityRole="button" onPress={onPick} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, paddingBottom: 4 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: BU.cats[c.cat].color }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <BottleName of={c} style={{ fontSize: 16 }} numberOfLines={1} />
          <T style={{ fontSize: 12, color: C.muted }} numberOfLines={1}>{clKo + ' · ' + meta}</T>
        </View>
        {tasted
          ? (<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Tag kind="accent" style={{ paddingVertical: 2 }}>{tr('Tasted', '시음함')}</Tag>
              <T style={{ fontSize: 11, color: C.accent700 }}>{tr('View →', '보기 →')}</T>
            </View>)
          : <T style={{ fontSize: 11, color: C.accent700 }}>{recordLabel(member, tr('Log', '기록하기'))} →</T>}
      </PressScale>
      {/* 등록 전 향미 미리보기 (백엔드 좌표계 fit + 좌표 부착 시에만 flavor가 옴) */}
      {c.flavor ? <View style={{ paddingBottom: 10 }}><FlavorBars flavor={c.flavor} color={BU.cats[c.cat].color} /></View> : null}
    </View>
  );
}

// "웹에서 찾기"를 누른 뒤 — 찾는 중이거나 찾아본 답
type Web = 'busy' | RecognitionResult;
// 버튼 아래 한마디 — 찾아봤더니 어땠는지, 이어서 무엇을 하면 되는지, 이번 달에 몇 번 남았는지
function webNote(web: Web | null, left: number | undefined): string {
  if (web === 'busy') return tr('Searching the web. Just a moment.', '웹에서 찾고 있어요. 잠시만 기다려 주세요.');
  let said = tr('Finds bottles that aren’t in the atlas.', '도감에 없는 바틀을 웹에서 찾아요.'), next = '';
  if (web?.error === 'AI_CONSENT_REQUIRED') {
    said = tr('To search the web, allow third-party AI data sharing in Settings.', '웹에서 찾으려면 설정에서 외부 AI 데이터 전송에 동의해 주세요.');
  } else if (web?.error) {
    said = tr('Web search isn’t available right now.', '지금은 웹에서 찾을 수 없어요.');
    next = tr('Please try again in a moment.', '잠시 뒤 다시 찾아 주세요.');
  } else if (web) {
    said = web.candidates.length ? tr('Found on the web.', '웹에서 찾은 바틀이에요.') : tr('Not found on the web either.', '웹에서도 찾지 못했어요.');
    next = tr('Edit the name to search again.', '이름을 고쳐 적으면 다시 찾을 수 있어요.');
  }
  if (left === 0) {
    if (!web || web.error === 'MONTHLY_LIMIT') said = '';
    next = tr('You’ve used all your web searches for this month. You can search again from the 1st.', '이번 달 웹 검색을 모두 썼어요. 다음 달 1일부터 다시 쓸 수 있어요.');
  }
  return [said, next, !!left && tr(`${left} left this month.`, `이번 달에 ${left}번 남았어요.`)].filter(Boolean).join(' ');
}

export default function ScanResult() {
  const { st, pickCandidate, closeScanResult, discardScanPhoto, scanManualSearch, scanWebSearch, registerManual, set } = useBU();
  const r = st.scanResult;
  const [q, setQ] = useState('');
  const [web, setWeb] = useState<Web | null>(null);
  const searchRef = useRef(scanManualSearch);
  searchRef.current = scanManualSearch;
  // 디바운스 — 대국가(수만 개) 스코어링을 매 키입력마다 돌리지 않음
  useEffect(() => {
    const t = setTimeout(() => { if (q.trim()) searchRef.current(q); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  if (!r) return null;

  const ex = r.extract;
  const readLabel = ex ? [ex.brand, ex.name].filter(Boolean).join(' ') : '';
  const exCat = ex ? categoryLabel(ex.category) : null;
  // 국가: 인식한 iso 가 있으면 현재 언어 이름, 없으면 서버가 읽은 값(영어 화면에서는 한글 원문을 숨김)
  const exCountry = ex ? (r.iso ? countryName(r.iso) : ex.country && (getLang() === 'ko' || !/[가-힣]/.test(ex.country)) ? ex.country : null) : null;
  // 라벨에서 아무것도 못 읽었으면(전부 빈 값) 읽은 라벨·신뢰도를 보여 주지 않는다
  const exRead = !!ex && !!(readLabel || exCat || exCountry || ex.abv != null);
  const has = r.candidates.length > 0;
  const fromPhoto = !!st.photo; // 사진첩 사진은 등록하거나 카메라로 돌아갈 때까지 남아 있다
  // 사진 내용이 아니라 통신·서버 문제로 실패했을 때만 같은 사진을 다시 보내 볼 만하다
  const canRetry = fromPhoto && !has && r.source === 'vlm' && !!r.error && !['AI_CONSENT_REQUIRED', 'NO_KEY', 'NO_IMAGE', 'SESSION_CHANGED', 'LOGIN_REQUIRED', 'DAILY_LIMIT'].includes(r.error);
  const backToScan = (scanIntent: BUState['scanIntent']) => { closeScanResult(); set({ tab: 'scan', scanIntent }); };
  const single = r.candidates.length === 1 ? r.candidates[0] : null;
  const isoKo = r.iso ? countryName(r.iso) : null;

  // 웹 검색은 한 달에 쓸 수 있는 횟수가 있어 버튼을 눌렀을 때만 한다. 적은 이름, 없으면 읽은 라벨로 찾는다
  const typed = q.trim(), member = isMember(st.profile);
  const canWeb = member && !!(typed || readLabel);
  // 적은 이름을 도감에서 다 찾아본 뒤에 연다 — 도감에 있는 술에 횟수를 쓰지 않게. 이미 웹에서 찾아본 이름도 막는다
  const webOff = web === 'busy' || (web && !web.error) || r.webLeft === 0 || (!!typed && r.asked !== q);
  const findOnWeb = async () => {
    Keyboard.dismiss();
    setWeb('busy');
    setWeb(await scanWebSearch(q));
  };

  // 안내 문구 (후보 없음)
  let hint = '';
  if (!has) {
    if (r.error === 'AI_CONSENT_REQUIRED') {
      hint = tr('External AI data sharing is off, so the photo was not sent. Search by name to find and register your bottle.', '외부 AI 데이터 전송이 꺼져 있어 사진을 전송하지 않았어요. 이름으로 검색해 바틀을 찾아 등록해 보세요.');
    } else if (r.error === 'LOGIN_REQUIRED') {
      hint = tr('Log in to scan labels. You can search by name without logging in.', '라벨 스캔은 로그인하면 쓸 수 있어요. 이름으로 찾기는 로그인하지 않아도 돼요.');
    } else if (r.error === 'DAILY_LIMIT') {
      hint = tr('You’ve used all your label scans for today. Search by name, or scan again tomorrow.', '오늘 쓸 수 있는 라벨 스캔을 모두 썼어요. 이름으로 찾거나 내일 다시 스캔해 주세요.');
    } else if (r.error === 'LOOKUP_TIMEOUT' || (r.error === 'TIMEOUT' && r.source === 'manual')) {
      hint = member && readLabel
        ? tr('Search timed out. Please try again in a moment or add the bottle manually.', '검색 시간이 초과되었어요. 잠시 후 다시 시도하거나 직접 등록해 보세요.')
        : tr('Search timed out. Please try searching again in a moment.', '검색 시간이 초과되었어요. 잠시 후 다시 검색해 보세요.');
    } else if (r.error === 'TIMEOUT') {
      hint = tr('Label recognition timed out. Please try scanning again or search by name.', '라벨 인식 시간이 초과되었어요. 다시 스캔하거나 이름으로 검색해 보세요.');
    } else if (r.error === 'NO_KEY' || (r.error && r.error.startsWith('HTTP')) || r.error === 'NO_IMAGE') {
      hint = r.error === 'NO_IMAGE'
        ? tr('Take a photo of a label to auto-recognize it. For now, search by name to register.', '라벨을 촬영하면 자동으로 인식해요. 지금은 이름으로 검색해 등록하세요.')
        : !canAutoRecognize()
          ? tr('Auto recognition isn’t set up yet. Search by name to register.', '자동 인식이 아직 설정되지 않았어요. 이름으로 검색해 등록하세요.')
          : tr('There was a problem with the recognition server. Search by name or try scanning again.', '인식 서버에 문제가 있어요. 이름으로 검색하거나 다시 스캔해 보세요.');
    } else if (r.error && r.error !== 'SESSION_CHANGED') {
      hint = tr('Couldn’t reach the recognition server. Check your connection and try again.', '인식 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    } else if ((typed && r.asked) || (exRead && (readLabel || exCat))) {
      hint = typed && r.asked
        ? tr('No bottle by that name in the atlas.', '도감에 이 이름의 바틀이 없어요.')
        : tr(`Read as "${readLabel || exCat}"${isoKo ? ` · ${isoKo}` : ''}, but no direct match in the atlas.`, `"${readLabel || exCat}"${isoKo ? ` · ${isoKo}` : ''}(으)로 읽었지만 도감에 딱 맞는 바틀이 없어요.`);
      // "웹에서 찾기"를 누른 뒤에는 버튼 아래에서 이어서 안내한다
      if (!web) {
        hint += ' ' + (!member ? tr('Log in to search the web too.', '로그인하면 웹에서도 찾아볼 수 있어요.')
          : canWeb && r.webLeft !== 0 ? tr('Try another name, or search the web.', '이름을 고쳐 보거나 웹에서 찾아보세요.')
          : tr('Try another name.', '다른 이름으로 찾아보세요.'));
      }
    } else {
      hint = tr('Couldn’t read the label. Search by name or scan again.', '라벨을 읽지 못했어요. 이름으로 검색하거나 다시 스캔해 보세요.');
    }
  }
  const askLogin = !has && !member && (!r.error || r.error === 'LOGIN_REQUIRED');

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
      <Veil color="rgba(4,6,12,0.78)" />
      <Panel style={{ width: '100%', maxWidth: SHEET_MAX_W, maxHeight: '88%', backgroundColor: C.sheet, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingBottom: 24, ...shadow.lg }}>
        <View style={{ width: 38, height: 4, backgroundColor: C.neutral400, borderRadius: 4, alignSelf: 'center', marginTop: 12 }} />
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: SHEET_PAD }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Tag kind={has ? 'accent' : 'neutral'}>{has ? tr('Identified', '인식됨') : tr('Check needed', '확인 필요')}</Tag>
            {exRead && ex!.confidence > 0 && <T style={{ fontSize: 12, color: C.muted }}>{tr('Label match · ', '라벨 인식 · ') + tr(Math.round(ex!.confidence * 100) + '% confidence', '신뢰도 ' + Math.round(ex!.confidence * 100) + '%')}</T>}
            <View style={{ flex: 1 }} />
            <Press accessibilityRole="button" accessibilityLabel={tr('Close', '닫기')} onPress={closeScanResult} hitSlop={10} scaleTo={0.85}><T style={{ fontSize: 16, color: C.text }}>×</T></Press>
          </View>

          {/* 촬영한 병 확인 — 테두리 라벨링 + 병만 부각 */}
          {st.capture ? <BottleConfirm uri={st.capture} box={ex?.box ?? null} onAdjust={fromPhoto ? () => backToScan(null) : undefined} /> : null}

          {/* AI가 읽은 라벨 */}
          {exRead ? (
            <View style={{ marginTop: 12, backgroundColor: C.card, borderRadius: 14, padding: 12 }}>
              <T style={{ fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: ink(55) }}>{tr('Label read by AI', 'AI가 읽은 라벨')}</T>
              {!!readLabel && <T sb style={{ fontSize: 15, marginTop: 4 }}>{readLabel}</T>}
              <T style={{ fontSize: 11, color: ink(55), marginTop: 3 }}>
                {[exCat, exCountry, ex!.abv != null ? ex!.abv + '% vol' : null].filter(Boolean).join(' · ')}
              </T>
            </View>
          ) : null}

          {/* 후보 목록 */}
          {single ? (
            <Reveal key={single.id} delay={80} style={{ marginTop: 18, gap: 10 }}>
              <T style={{ fontSize: 14, color: C.accent700 }}>{tr('Is this your bottle?', '이 바틀이 맞나요?')}</T>
              <BottleName of={single} style={{ fontSize: 23, lineHeight: 30 }} />
              <T style={{ fontSize: 14, color: C.muted }}>
                {[BU.cats[single.cat].ko, single.iso && countryName(single.iso), abvText(single)].filter(Boolean).join(' · ')}
              </T>
              {single.flavor && <FlavorBars flavor={single.flavor} color={BU.cats[single.cat].color} />}
              <Btn block label={isDrunk(single.id) ? tr('View in my universe', '내 우주에서 보기') : recordLabel(member, tr('Add to my universe', '내 우주에 기록하기'))} onPress={() => pickCandidate(single)} />
            </Reveal>
          ) : has ? (
            <View style={{ marginTop: 14 }}>
              <T style={{ fontSize: 18, color: C.text, marginBottom: 8 }}>{tr('Which bottle did you taste?', '어떤 바틀을 시음하셨나요?')}</T>
              {r.candidates.map((c, i) => (
                <Reveal key={c.id} index={i} delay={80} dy={10}><CandRow c={c} member={member} onPick={() => pickCandidate(c)} /></Reveal>
              ))}
            </View>
          ) : (
            <T style={{ fontSize: 12, color: ink(70), lineHeight: 18, marginTop: 14 }}>{hint}</T>
          )}
          {askLogin && <Btn block label={tr('Log in', '로그인하기')} onPress={() => { closeScanResult(); set(openAuthPatch); }} style={{ marginTop: 14 }} />}

          {/* 이름으로 직접 찾기 — 국가 인식 여부와 무관하게 항상 사용 가능(백엔드 전역 조회) */}
          <View style={{ marginTop: 16 }}>
            <T style={{ fontSize: 12, letterSpacing: 1.1, textTransform: 'uppercase', color: ink(55) }}>
              {tr('Search by name', '이름으로 찾기') + (isoKo ? ` · ${isoKo}` : '')}
            </T>
            <TextInput
              value={q}
              onChangeText={(name) => { setQ(name); setWeb(null); }}
              editable={web !== 'busy'}
              accessibilityLabel={tr('Search by name', '이름으로 찾기')} placeholder={tr('Enter product name (e.g. Macallan 12)', '제품명을 입력하세요 (예: 맥캘란 12)')}
              placeholderTextColor={C.neutral400}
              autoCorrect={false}
              underlineColorAndroid="transparent"
              style={{
                marginTop: 8, fontFamily: font.regular, minHeight: 52, fontSize: 15, color: C.text,
                paddingVertical: 8, paddingHorizontal: 10,
                borderRadius: 14, backgroundColor: C.card,
              }}
            />
          </View>

          {/* 목록에 없을 때 폴백 — 웹 검색(적은 이름, 없으면 읽은 라벨로) / 직접 등록. 둘 다 로그인해야 한다. 이름을 하나도 못 읽었으면 빈 바틀이 생기므로 직접 등록은 숨긴다 */}
          {canWeb ? (
            <View style={{ marginTop: 14 }}>
              <T style={{ fontSize: 12, letterSpacing: 1.1, textTransform: 'uppercase', color: ink(55), marginBottom: 8 }}>
                {tr('Not in the list?', '목록에 없나요?')}
              </T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Btn kind="secondary" disabled={webOff} label={web === 'busy' ? tr('Searching…', '찾는 중…') : tr('Search the web', '웹에서 찾기')} onPress={findOnWeb} textStyle={{ fontSize: 12.5 }} />
                </View>
                {!!readLabel && (
                  <View style={{ flex: 1 }}>
                    <Btn kind="secondary" label={tr('Add manually', '직접 등록')} onPress={registerManual} textStyle={{ fontSize: 12.5 }} />
                  </View>
                )}
              </View>
              <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                {web === 'busy' && <ActivityIndicator size="small" color={C.accent} />}
                <T style={{ flex: 1, fontSize: 12, lineHeight: 17, color: C.muted }}>{webNote(web, r.webLeft)}</T>
              </View>
              {!!readLabel && (
                <T style={{ fontSize: 12, lineHeight: 17, color: C.muted, marginTop: 4 }}>{tr('Adding manually registers the read label as is.', '직접 등록하면 읽은 라벨 그대로 등록해요.')}</T>
              )}
            </View>
          ) : null}

          {/* 액션 */}
          {fromPhoto ? (
            <View style={{ marginTop: 16, gap: 4 }}>
              {canRetry && <Btn block label={tr('Try the same photo again', '같은 사진으로 다시 시도')} onPress={() => backToScan('retry')} />}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Btn kind="ghost" label={tr('Another photo', '다른 사진')} onPress={() => backToScan('pick')} textStyle={{ fontSize: 12.5 }} />
                <Btn kind="ghost" label={tr('Use camera', '카메라로 찍기')} onPress={() => { discardScanPhoto(); backToScan('camera'); }} textStyle={{ fontSize: 12.5 }} />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Btn kind="ghost" label={tr('Rescan', '다시 스캔')} onPress={() => backToScan(null)} textStyle={{ fontSize: 12.5 }} />
              <View style={{ flex: 1 }} />
              <Btn kind="ghost" label={tr('Close', '닫기')} onPress={closeScanResult} textStyle={{ fontSize: 12.5 }} />
            </View>
          )}
        </ScrollView>
      </Panel>
    </View>
  );
}
