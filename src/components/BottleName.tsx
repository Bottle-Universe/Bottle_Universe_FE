// BottleName — 목록·카드의 바틀 이름. 앱 언어 이름에 라벨의 원래 이름을 작게 붙인다. 두 이름이 같으면 하나만 보인다.
// 원래 이름은 병 라벨과 대조하거나, 한글 이름이 같은 다른 술을 가려낼 때 쓴다.
// 한자·가나는 짧아서 옆에 둔다("닷사이 獺祭"). 로마자는 길어서 옆에 두면 단어 중간에서 줄이 바뀐다 — 다음 줄에 두고,
// 한 줄 목록에서는 한글 이름과 같은 내용이라 뺀다.
import React from 'react';
import { View } from 'react-native';
import type { TextProps, TextStyle } from 'react-native';
import { displayName, hasCjk, originalName } from '../data/names';
import type { Names } from '../data/names';
import { C } from '../theme/tokens';
import { T } from './ui';

export function BottleName({ of, before, after = '', style, ...rest }: Omit<TextProps, 'children' | 'style'> & {
  of: Names;
  style?: TextStyle;
  /** 이름 앞에 붙일 것(예: 관심 ★) */
  before?: React.ReactNode;
  /** 이름 바로 뒤에 붙일 말 */
  after?: string;
}) {
  const name = displayName(of) + after;
  const orig = originalName(of);
  const beside = hasCjk(orig);
  const small = { fontSize: Math.round((style?.fontSize ?? 14) * 0.82), color: C.muted };
  // 한글 글꼴은 T 가 글자를 보고 고르므로 이름을 따로 감싼다
  const main = !before && !beside ? <T sb style={style} {...rest}>{name}</T> : (
    <T sb style={style} {...rest}>
      {before}
      <T sb style={style}>{name}</T>
      {beside && <T style={small}>{'  ' + orig}</T>}
    </T>
  );
  if (!orig || beside || rest.numberOfLines === 1) return main;
  return (
    <View>
      {main}
      <T style={small} numberOfLines={rest.numberOfLines && 1}>{orig}</T>
    </View>
  );
}
