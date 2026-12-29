// 맛 이름은 그 맛의 색으로, 드신 술의 이름은 별의 금색으로 칠한 문장(data/tastes.ts Words)
import React from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { plain, tasteColor } from '../data/tastes';
import type { Words } from '../data/tastes';
import { getLang, keepUnits } from '../i18n';
import { C } from '../theme/tokens';
import { KEEP_WORDS, T } from './ui';

// 맛 이름은 한 줄에 둔다("사과·" / "배" ✕)
const tie = (s: string) => s.replace(/·/g, '\u2060·\u2060').replace(/ /g, '\u00a0');

export function TasteText({ words, lines, sb, style }: { words: Words; lines?: number; sb?: boolean; style?: StyleProp<TextStyle> }) {
  return (
    <T sb={sb} accessibilityLabel={plain(words)} numberOfLines={lines} lineBreakStrategyIOS="hangul-word" style={[KEEP_WORDS, getLang() === 'ko' && { fontFamily: sb ? 'PretendardSemiBold' : 'PretendardRegular' }, style]}>
      {words.map((w, i) => (typeof w === 'string' ? keepUnits(w) : 'drank' in w ? <T key={i} sb style={{ color: C.gold }}>{keepUnits(w.drank)}</T> : <T key={i} sb style={{ color: tasteColor(w.taste) }}>{tie(w.text)}</T>))}
    </T>
  );
}
