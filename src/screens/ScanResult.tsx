// ScanResult — 스캔 후 인식 결과 팝업. AI가 읽은 라벨 + 후보 목록에서 사용자가 확정.
// 못 찾으면 인식된 국가 안에서 이름으로 재검색(폴백). "아무거나 자동 등록"을 대체한다.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { BU } from '../data/bottles';
import { useBU, isDrunk } from '../state/store';
import { canAutoRecognize, Candidate, categoryLabel } from '../scan/recognizer';
import { countryName, regionName } from '../data/dogam';
import { C, font, ink, shadow } from '../theme/tokens';
import { Btn, T, Tag } from '../components/ui';
import { FLAVOR_AXES } from '../reviews/axes';
import { getLang, tr } from '../i18n';


// 15축 순서 (백엔드 axes.py와 동일)
const AXES_ORDER = FLAVOR_AXES;

// 등록 전 향미 미리보기 — 15축 컴팩트 막대. 미언급(null) 축은 흐리게.
function FlavorBars({ flavor, color }: { flavor: { scores: Record<string, number | null>; coverage?: number }; color: string }) {
  const scores = flavor.scores || {};
  return (
    <View style={{ marginTop: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 22 }}>
        {AXES_ORDER.map((ax) => {
          const v = scores[ax];
          const known = typeof v === 'number';
          const h = Math.max(2, ((known ? (v as number) : 0) / 10) * 20);
          return <View key={ax} style={{ flex: 1, height: h, borderRadius: 1, backgroundColor: known ? color : ink(10) }} />;
        })}
      </View>
      <T style={{ fontSize: 9, color: ink(45), marginTop: 3 }}>
        {tr('Flavor profile', '향미 프로필') + (flavor.coverage != null ? tr(` · ${Math.round(flavor.coverage * 100)}% mentioned`, ` · ${Math.round(flavor.coverage * 100)}% 언급`) : '')}
      </T>
    </View>
  );
}

// 촬영한 병 확인 — 원본 이미지 위에 인식된 병 영역(box)만 남기고 바깥을 어둡게 + 테두리 라벨링.
// box=[ymin,xmin,ymax,xmax] 0~1000. 이미지 실제 비율을 받아 컨테이너 aspectRatio로 맞춰 좌표를 정확히 정렬.
function BottleConfirm({ uri, box }: { uri: string; box: [number, number, number, number] | null }) {
  const [ar, setAr] = useState(0.72); // 가로/세로 — 기본 세로 병 비율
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
      <T style={{ fontSize: 8.5, letterSpacing: 8.5 * 0.16, textTransform: 'uppercase', color: ink(55), marginBottom: 6 }}>
        {box ? tr('Captured bottle · detected area', '촬영한 바틀 · 인식 영역') : tr('Captured bottle', '촬영한 바틀')}
      </T>
      <View style={{ width: '100%', aspectRatio: ar, borderRadius: 2, overflow: 'hidden', backgroundColor: '#000', maxHeight: 260, alignSelf: 'center' }}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={tr('Captured bottle', '촬영한 바틀')} />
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
      <T style={{ fontSize: 10.5, color: ink(55), marginTop: 6, lineHeight: 15 }}>
        {box ? tr('Confirm the highlighted bottle, then pick a candidate below to register', '표시된 바틀을 확인한 뒤 아래 후보 중 하나를 골라 등록하세요') : tr('Your captured photo', '촬영한 사진')}
      </T>
    </View>
  );
}

function CandRow({ c, onPick }: { c: Candidate; onPick: () => void }) {
  const tasted = isDrunk(c.id);
  const clKo = BU.clusters[c.cl]?.ko || c.cl;
  const meta = [BU.cats[c.cat].ko, c.abv != null ? c.abv + '%' : null, regionName(c.rg)].filter(Boolean).join(' · ');
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: ink(7) }}>
      <Pressable
        onPress={onPick}
        style={({ pressed }) => [
          { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, paddingBottom: 4 },
          pressed && { opacity: 0.6 },
        ]}
      >
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: BU.cats[c.cat].color }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T sb style={{ fontSize: 13.5 }} numberOfLines={1}>{c.n}</T>
          <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>{clKo + ' · ' + meta}</T>
        </View>
        {tasted
          ? (<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Tag kind="accent" style={{ paddingVertical: 2 }}>{tr('Tasted', '시음함')}</Tag>
              <T style={{ fontSize: 11, color: C.accent700 }}>{tr('View →', '보기 →')}</T>
            </View>)
          : <T style={{ fontSize: 11, color: C.accent700 }}>{tr('This one →', '이거예요 →')}</T>}
      </Pressable>
      {/* 등록 전 향미 미리보기 (백엔드 좌표계 fit + 좌표 부착 시에만 flavor가 옴) */}
      {c.flavor ? <View style={{ paddingBottom: 10 }}><FlavorBars flavor={c.flavor} color={BU.cats[c.cat].color} /></View> : null}
    </View>
  );
}

export default function ScanResult() {
  const { st, pickCandidate, closeScanResult, scanManualSearch, scanWebSearch, registerManual, set } = useBU();
  const r = st.scanResult;
  const [q, setQ] = useState('');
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
  const isoKo = r.iso ? countryName(r.iso) : null;

  // 안내 문구 (후보 없음)
  let hint = '';
  if (!has) {
    if (r.error === 'NO_KEY' || (r.error && r.error.startsWith('HTTP')) || r.error === 'NO_IMAGE') {
      hint = r.error === 'NO_IMAGE'
        ? tr('Take a photo of a label to auto-recognize it. For now, search by name to register.', '라벨을 촬영하면 자동으로 인식해요. 지금은 이름으로 검색해 등록하세요.')
        : !canAutoRecognize()
          ? tr('Auto recognition isn’t set up yet. Search by name to register.', '자동 인식이 아직 설정되지 않았어요. 이름으로 검색해 등록하세요.')
          : tr('There was a problem with the recognition server. Search by name or try scanning again.', '인식 서버에 문제가 있어요. 이름으로 검색하거나 다시 스캔해 보세요.');
    } else if (exRead && (readLabel || exCat)) {
      hint = tr(
        `Read as "${readLabel || exCat}"${isoKo ? ` · ${isoKo}` : ''}, but no direct match in the dataset. Try narrowing by name.`,
        `"${readLabel || exCat}"${isoKo ? ` · ${isoKo}` : ''}(으)로 읽었지만 데이터셋에 딱 맞는 바틀이 없어요. 이름으로 좁혀 보세요.`,
      );
    } else {
      hint = tr('Couldn’t read the label. Search by name or scan again.', '라벨을 읽지 못했어요. 이름으로 검색하거나 다시 스캔해 보세요.');
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(4,6,12,0.78)', alignItems: 'center', justifyContent: 'center', padding: 22 }}>
      <View style={{ width: '100%', maxWidth: 380, maxHeight: '82%', backgroundColor: C.bg, borderRadius: 2, ...shadow.lg }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Tag kind={has ? 'accent' : 'neutral'}>{has ? tr('Identified', '인식됨') : tr('Check needed', '확인 필요')}</Tag>
            {exRead && ex!.confidence > 0 && <T style={{ fontSize: 10.5, color: ink(55) }}>{tr('AI recognition v0.9 · ', 'AI 인식 v0.9 · ') + tr(Math.round(ex!.confidence * 100) + '% confidence', '신뢰도 ' + Math.round(ex!.confidence * 100) + '%')}</T>}
            <View style={{ flex: 1 }} />
            <Pressable onPress={closeScanResult} hitSlop={10}><T style={{ fontSize: 16, color: C.text }}>×</T></Pressable>
          </View>

          {/* 촬영한 병 확인 — 테두리 라벨링 + 병만 부각 */}
          {st.capture ? <BottleConfirm uri={st.capture} box={ex?.box ?? null} /> : null}

          {/* AI가 읽은 라벨 */}
          {exRead ? (
            <View style={{ marginTop: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.neutral200, borderRadius: 2, padding: 12 }}>
              <T style={{ fontSize: 8.5, letterSpacing: 8.5 * 0.16, textTransform: 'uppercase', color: ink(55) }}>{tr('Label read by AI', 'AI가 읽은 라벨')}</T>
              {!!readLabel && <T sb style={{ fontSize: 15, marginTop: 4 }}>{readLabel}</T>}
              <T style={{ fontSize: 11, color: ink(55), marginTop: 3 }}>
                {[exCat, exCountry, ex!.abv != null ? ex!.abv + '% vol' : null].filter(Boolean).join(' · ')}
              </T>
            </View>
          ) : null}

          {/* 후보 목록 */}
          {has ? (
            <View style={{ marginTop: 14 }}>
              <T style={{ fontSize: 10.5, color: ink(55), marginBottom: 2 }}>{tr('Closest bottles — pick the right one to register', '가장 가까운 바틀 — 맞는 것을 골라 등록하세요')}</T>
              {r.candidates.map((c) => (
                <CandRow key={c.id} c={c} onPick={() => pickCandidate(c)} />
              ))}
            </View>
          ) : (
            <T style={{ fontSize: 12, color: ink(70), lineHeight: 18, marginTop: 14 }}>{hint}</T>
          )}

          {/* 이름으로 직접 찾기 — 국가 인식 여부와 무관하게 항상 사용 가능(백엔드 전역 조회) */}
          <View style={{ marginTop: 16 }}>
            <T style={{ fontSize: 9.5, letterSpacing: 9.5 * 0.11, textTransform: 'uppercase', color: ink(55) }}>
              {tr('Search by name', '이름으로 찾기') + (isoKo ? ` · ${isoKo}` : '')}
            </T>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={tr('Enter product name (e.g. Macallan 12)', '제품명을 입력하세요 (예: Macallan 12)')}
              placeholderTextColor={C.neutral400}
              autoCorrect={false}
              underlineColorAndroid="transparent"
              style={{
                marginTop: 8, fontFamily: font.regular, fontSize: 13, color: C.text,
                paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: C.neutral300,
                borderRadius: 2, backgroundColor: C.card,
              }}
            />
          </View>

          {/* 목록에 없을 때 폴백 — 웹 검색 / 직접 등록. 이름을 하나도 못 읽었으면 빈 바틀이 생기므로 숨긴다 */}
          {readLabel ? (
            <View style={{ marginTop: 14 }}>
              <T style={{ fontSize: 9.5, letterSpacing: 9.5 * 0.11, textTransform: 'uppercase', color: ink(55), marginBottom: 8 }}>
                {tr('Not in the list?', '목록에 없나요?')}
              </T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Btn kind="ghost" label={tr('Search the web', '웹에서 찾기')} onPress={scanWebSearch} textStyle={{ fontSize: 12.5 }} />
                </View>
                <View style={{ flex: 1 }}>
                  <Btn kind="secondary" label={tr('Add manually', '직접 등록')} onPress={registerManual} textStyle={{ fontSize: 12.5 }} />
                </View>
              </View>
              <T style={{ fontSize: 9.5, color: ink(45), marginTop: 6, lineHeight: 14 }}>
                {tr('Search the web: find bottles not in the dataset · Add manually: register the read label as-is', '웹에서 찾기: 데이터셋에 없는 바틀 찾기 · 직접 등록: 읽은 라벨 그대로 등록')}
              </T>
            </View>
          ) : null}

          {/* 액션 */}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            <Btn kind="ghost" label={tr('Rescan', '다시 스캔')} onPress={() => { closeScanResult(); set({ tab: 'scan' }); }} textStyle={{ fontSize: 12.5 }} />
            <View style={{ flex: 1 }} />
            <Btn kind="ghost" label={tr('Close', '닫기')} onPress={closeScanResult} textStyle={{ fontSize: 12.5 }} />
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
