// 첫 잔 고르기 — 주종별 사진 카드와 이름 찾기
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { BU } from '../../data/bottles';
import type { Cat, TastedRecord } from '../../data/bottles';
import { firstGlasses, searchStarters, starterOf, starterRecord } from '../../data/starter';
import type { Starter } from '../../data/starter';
import { withKoName } from '../../data/localNames';
import { displayName, originalName } from '../../data/names';
import type { Names } from '../../data/names';
import { photoOf, usePhoto } from '../../catalog/photos';
import { recognizeText } from '../../scan/recognizer';
import type { Candidate } from '../../scan/recognizer';
import { C, NEON, font } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { PressScale, Reveal } from '../Motion';
import { SearchIcon } from '../Icons';
import { Btn, T } from '../ui';
import { NO_RING, Soft } from './parts';
import { tr } from '../../i18n';

export interface Drink { id: string; names: Names; cat: Cat; record: () => TastedRecord }
const ofStarter = (s: Starter): Drink => ({ id: s.id, names: s.names, cat: s.cat, record: () => starterRecord(s, Date.now()) });
function ofCandidate(c: Candidate): Drink {
  const known = starterOf(c.id);
  if (known) return ofStarter(known);
  const names = withKoName(c.id, { n: c.n, nk: c.nk, ne: c.ne });
  return { id: c.id, names, cat: c.cat, record: () => ({
    id: c.id, iso: c.iso || null, cat: c.cat, cl: c.cl, abv: c.abv, ...names, at: Date.now(),
    sub: c.sub, rg: c.rg, desc: c.desc, src: c.src, fpos: c.fpos, radar: c.radar,
  }) };
}

// 고르기 전에 사진을 미리 받아 둔다
export function preloadGlasses(cat: Cat) {
  for (const s of firstGlasses(cat)) photoOf(s.id);
}

function GlassCard({ d, height, onPick }: { d: Drink; height: number; onPick: (d: Drink) => void }) {
  const uri = usePhoto(d.id), name = displayName(d.names), orig = originalName(d.names);
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={[name, orig].filter(Boolean).join(', ')} onPress={() => onPick(d)}
      style={{ height, borderRadius: 22, padding: 8, backgroundColor: 'rgba(242,239,255,0.09)' }}>
      <BottleThumb cat={d.cat} uri={uri} name={name} height={height - 16 - 54} />
      <View style={{ height: 54, justifyContent: 'center', paddingHorizontal: 5 }}>
        <T sb numberOfLines={orig ? 1 : 2} style={{ fontSize: 14.5, lineHeight: 19 }}>{name}</T>
        {!!orig && <T numberOfLines={1} style={{ fontSize: 11.5, lineHeight: 16, color: C.neutral400 }}>{orig}</T>}
      </View>
    </PressScale>
  );
}

export function CatChips({ cats, value, onChange }: { cats: Cat[]; value: Cat; onChange: (c: Cat) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 7 }}>
      {cats.map((c) => {
        const on = c === value;
        return (
          <Pressable key={c} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={BU.cats[c].ko} onPress={() => onChange(c)} hitSlop={4}
            style={({ pressed }) => ({ flex: 1, height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
              backgroundColor: on ? NEON[c] + '3d' : 'rgba(242,239,255,0.09)', opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: NEON[c] }} />
            <T sb={on} numberOfLines={1} style={{ fontSize: 14, color: on ? C.text : C.muted }}>{BU.cats[c].ko}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const GAP = 11;
export function GlassGrid({ cat, height, onPick }: { cat: Cat; height: number; onPick: (d: Drink) => void }) {
  const card = Math.min(272, Math.floor((height - GAP) / 2));
  return (
    <View key={cat} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
      {firstGlasses(cat).map((s, i) => (
        <Reveal key={s.id} index={i} dy={10} style={{ width: '47%', flexGrow: 1 }}><GlassCard d={ofStarter(s)} height={card} onPick={onPick} /></Reveal>
      ))}
    </View>
  );
}

function FoundRow({ d, last, onPick }: { d: Drink; last: boolean; onPick: (d: Drink) => void }) {
  const uri = usePhoto(d.id), name = displayName(d.names), orig = originalName(d.names);
  return (
    <Pressable accessibilityRole="button" onPress={() => onPick(d)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 9, paddingHorizontal: 12, marginBottom: last ? 0 : 2, borderRadius: 16, backgroundColor: pressed ? 'rgba(242,239,255,0.12)' : 'transparent' })}>
      <View style={{ width: 42 }}><BottleThumb cat={d.cat} uri={uri} name={name} height={50} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb numberOfLines={1} style={{ fontSize: 15.5 }}>{name}</T>
        <T numberOfLines={1} style={{ fontSize: 12.5, marginTop: 2, color: C.neutral400 }}>{orig || BU.cats[d.cat].ko}</T>
      </View>
    </Pressable>
  );
}

// 이름 찾기 — 쓰는 동안에는 앱이 아는 술에서 바로 찾고, 검색을 눌렀을 때만 서버의 전체 상품에서 찾는다.
export function GlassSearch({ onPick, onTaste }: { onPick: (d: Drink) => void; onTaste: () => void }) {
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState<{ q: string; list: Drink[] | null; failed?: boolean } | null>(null); // list null = 찾는 중
  const seq = useRef(0);
  useEffect(() => () => { seq.current++; }, []);
  const name = q.trim(), near = searchStarters(name).map(ofStarter);
  const more = asked?.q === name ? asked : null, failed = !!more?.failed;
  const list = more?.list ? [...near, ...more.list.filter((d) => !near.some((n) => n.id === d.id))].slice(0, 8) : near;
  const ask = () => {
    if (name.length < 2 || (more && !failed)) return;
    const mine = ++seq.current;
    setAsked({ q: name, list: null });
    recognizeText(name, null).then((r) => { if (mine === seq.current) setAsked({ q: name, list: r.candidates.map(ofCandidate), failed: !!r.error }); });
  };
  return (
    <View style={{ flexShrink: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, height: 50, borderRadius: 25, paddingHorizontal: 17, backgroundColor: 'rgba(242,239,255,0.13)' }}>
        <SearchIcon size={17} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={ask} autoFocus autoCorrect={false} returnKeyType="search" submitBehavior="submit" clearButtonMode="while-editing" selectionColor={C.gold} cursorColor={C.gold}
          accessibilityLabel={tr('Bottle name', '술 이름')} placeholder={tr('Bottle name', '술 이름')} placeholderTextColor={C.neutral600} underlineColorAndroid="transparent"
          style={[{ flex: 1, minWidth: 0, height: '100%', fontFamily: font.regular, fontSize: 16, color: C.text, paddingVertical: 0 }, NO_RING]} />
      </View>
      {!!name && (
        <ScrollView style={{ flexGrow: 0, marginTop: 10 }} contentContainerStyle={{ paddingBottom: 12 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
          {list.map((d, i) => <FoundRow key={d.id} d={d} last={i === list.length - 1} onPick={onPick} />)}
          {failed && <Soft accessibilityLiveRegion="polite" style={{ paddingHorizontal: 12, paddingTop: 10 }}>{tr('We can’t search right now. Please try again in a moment.', '지금은 찾을 수 없어요. 잠시 뒤에 다시 찾아 주세요.')}</Soft>}
          {(!more || failed) && name.length > 1 && (
            <Btn kind="ghost" label={tr(`Search every bottle for “${name}”`, `전체 술에서 ‘${name}’ 찾기`)} onPress={ask} style={{ alignSelf: 'flex-start', paddingHorizontal: 12 }} textStyle={{ color: C.gold }} />
          )}
          {more && !more.list && (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}>
              <ActivityIndicator size="small" color={C.gold} />
              <Soft>{tr('Looking through every bottle…', '전체 술에서 찾는 중이에요…')}</Soft>
            </View>
          )}
          {more?.list && !failed && !list.length && (
            <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 16, paddingTop: 30 }}>
              <Soft style={{ textAlign: 'center' }}>{tr('We couldn’t find that one yet.', '아직 없는 술이에요.')}</Soft>
              <Btn kind="secondary" label={tr('Start with a taste', '맛으로 고르기')} onPress={onTaste} />
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}
