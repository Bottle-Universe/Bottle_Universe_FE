// 이름으로 찾기 — 도감 17만 종. 탐색 탭의 목록이 물러난 자리에 겹쳐 뜨고, 입력 칸은 목록에 있던 자리에서 맨 위로 올라온다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Keyboard, Pressable, TextInput, View } from 'react-native';
import { track } from '../../analytics/events';
import { abvText } from '../../data/abv';
import { BU } from '../../data/bottles';
import { countryName } from '../../data/dogam';
import { loadNames, releaseNames } from '../../data/nameFiles';
import { findNames } from '../../data/nameIndex';
import { displayName, originalName } from '../../data/names';
import { starterOf } from '../../data/starter';
import type { Starter } from '../../data/starter';
import { tr, useLang } from '../../i18n';
import { C, NEON, font, ink } from '../../theme/tokens';
import { useAtlasInsets } from '../../theme/useAtlasInsets';
import { SearchIcon } from '../Icons';
import { Btn, Divider, T } from '../ui';

export const FIELD = { height: 50, marginTop: 14 } as const; // 목록 안에 있을 때의 입력 칸
export const fieldHint = () => tr('Search 170,000 bottles', '17만 종에서 이름으로 찾기');
const TOP_H = 46, WAIT_MS = 120; // 맨 위로 올라온 칸의 높이, 글자를 치는 동안 기다리는 시간

// v 는 0 목록 → 1 이름 찾기. from 은 목록 안에 있던 입력 칸의 화면 높이(null 이면 다른 탭에서 바로 열었다)
export function NameSearch({ v, from, onClose, onOpen }: { v: Animated.Value; from: number | null; onClose: () => void; onOpen: (d: Starter) => void }) {
  const insets = useAtlasInsets(), lang = useLang(), top = insets.headerTop;
  const [files, setFiles] = useState<string[] | null>(null), [failed, setFailed] = useState(false);
  const [text, setText] = useState(''), [q, setQ] = useState('');
  const list = useRef<FlatList<Starter>>(null);

  const load = () => { setFailed(false); loadNames().then(setFiles).catch(() => setFailed(true)); };
  useEffect(() => { load(); return releaseNames; }, []);
  useEffect(() => {
    const t = setTimeout(() => { setQ(text.trim()); list.current?.scrollToOffset({ offset: 0, animated: false }); }, text.trim() ? WAIT_MS : 0);
    return () => clearTimeout(t);
  }, [text]);
  const tasted = BU.drunk; // 마셔 본 술, 널리 알려진 술을 앞에
  const found = useMemo(() => (files && q ? findNames(files, q, (id) => (tasted.has(id) ? 2 : starterOf(id) ? 1 : 0)) : []), [files, q, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  // 다 친 말만 한 번 적는다
  useEffect(() => {
    if (!q || !files) return;
    const t = setTimeout(() => track('search', { qlen: q.length, found: found.length }), 1200);
    return () => clearTimeout(t);
  }, [q, files]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (d: Starter) => { Keyboard.dismiss(); onOpen(d); };

  const slide = from === null ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [from - top + (FIELD.height - TOP_H) / 2, 0] });
  return (
    <View style={{ flex: 1, paddingTop: top }}>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 20, opacity: v.interpolate({ inputRange: [0, 0.35], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateY: slide }] }}>
        <View style={{ flex: 1, height: TOP_H, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, borderRadius: TOP_H / 2, backgroundColor: C.elevated }}>
          <SearchIcon size={18} color={C.muted} />
          <TextInput value={text} onChangeText={setText} autoFocus autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing" onSubmitEditing={() => Keyboard.dismiss()}
            accessibilityLabel={tr('Search by name', '이름으로 찾기')} placeholder={fieldHint()} placeholderTextColor={C.muted}
            style={{ flex: 1, height: TOP_H, paddingRight: 12, paddingVertical: 0, fontFamily: /[가-힣]/.test(text || fieldHint()) ? 'PretendardRegular' : font.regular, fontSize: 15.5, color: C.text }} />
        </View>
        <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={() => { Keyboard.dismiss(); onClose(); }} style={{ paddingHorizontal: 14 }} textStyle={{ fontSize: 15 }} />
      </Animated.View>
      <Animated.View style={{ flex: 1, opacity: v }}>
        <FlatList ref={list} data={found} keyExtractor={(d) => d.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}
          initialNumToRender={12} contentContainerStyle={{ paddingTop: 10, paddingBottom: insets.bottom + 90 }}
          ItemSeparatorComponent={Line} renderItem={({ item }) => <FoundRow d={item} had={tasted.has(item.id)} onOpen={open} />}
          ListEmptyComponent={<Nothing failed={failed} onRetry={load} q={files ? q : ''} />} />
      </Animated.View>
    </View>
  );
}
const Line = () => <Divider inset={43} />;

const FoundRow = React.memo(function FoundRow({ d, had, onOpen }: { d: Starter; had: boolean; onOpen: (d: Starter) => void }) {
  const name = displayName(d.names), orig = originalName(d.names), meta = [BU.cats[d.cat].ko, d.iso && countryName(d.iso), abvText(d)].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(d)} style={({ pressed }) => ({ flexDirection: 'row', gap: 13, paddingVertical: 13, paddingLeft: 22, paddingRight: 20, backgroundColor: pressed ? ink(6) : 'transparent' })}>
      <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: NEON[d.cat] }} />
      <View style={{ flex: 1 }}>
        <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 16, lineHeight: 22 }}>{name}</T>
        {!!orig && <T numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{orig}</T>}
        <T numberOfLines={1} style={{ fontSize: 13, lineHeight: 19, color: C.neutral400 }}>
          {meta}{had && <T sb style={{ fontSize: 12.5, color: C.gold }}>{'   ✦ ' + tr('Tasted', '마셔 봤어요')}</T>}
        </T>
      </View>
    </Pressable>
  );
});

// 아직 치지 않았을 때, 찾는 이름이 없을 때, 이름 파일을 읽지 못했을 때
function Nothing({ q, failed, onRetry }: { q: string; failed: boolean; onRetry: () => void }) {
  const say = failed ? tr('Couldn’t open the list of names.', '이름 목록을 열지 못했어요.')
    : q ? tr('No bottle with that name.\nTry the name on the label, or scan it.', '그 이름의 바틀이 없어요.\n라벨에 적힌 이름으로 찾거나 스캔해 보세요.')
      : tr('Type a name, in Korean or as on the label.', '한글 이름이나 라벨에 적힌 이름을 입력하세요.');
  return (
    <View style={{ paddingTop: 34, paddingHorizontal: 30, alignItems: 'center' }}>
      <T accessibilityLiveRegion="polite" lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14.5, lineHeight: 22, textAlign: 'center', color: C.muted }}>{say}</T>
      {failed && <Btn kind="secondary" label={tr('Try again', '다시 시도')} onPress={onRetry} style={{ marginTop: 14 }} />}
    </View>
  );
}
