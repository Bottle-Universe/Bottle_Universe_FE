// 가장 나다운 한 병과 가장 의외인 한 병 — 좋아요한 술 가운데 내 취향과 가장 닮은 술과 가장 다른 술. 의외인 술이 없으면 나다운 술만 놓는다.
import React from 'react';
import { View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { TastedRecord } from '../../data/bottles';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { BottleThumb } from '../BottleDisplay';
import { ListRow, ROW_ICON, ROW_TEXT } from '../ListRow';
import { Card, Divider } from '../ui';

const THUMB = 46; // 왼쪽 사진의 너비 — 줄 아이콘(ROW_ICON)보다 넓다
export function PairRows({ like, odd, onOpen, style }: { like: TastedRecord; odd: TastedRecord | null; onOpen: (id: string) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Card solid style={style}>
      <One r={like} title={tr('Most like me', '가장 나다운 한 병')} onOpen={onOpen} />
      {odd && <><Divider inset={ROW_TEXT - ROW_ICON + THUMB} /><One r={odd} title={tr('Biggest surprise', '가장 의외인 한 병')} onOpen={onOpen} /></>}
    </Card>
  );
}

function One({ r, title, onOpen }: { r: TastedRecord; title: string; onOpen: (id: string) => void }) {
  const uri = usePhoto(r.id), name = displayName(r);
  return <ListRow icon={<View style={{ width: THUMB }}><BottleThumb cat={r.cat} uri={uri} name={name} height={52} round={11} /></View>} title={name} sub={title} label={`${title}, ${name}`} onPress={() => onOpen(r.id)} />;
}
