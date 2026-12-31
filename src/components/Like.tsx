// 마신 술의 좋아요 — 상세 위 막대의 하트 버튼, 마신 술(기록 탭)과 좋아요(프로필 탭) 목록의 사진에 놓이는 하트.
// 탐색 탭에서 드신 술과 비슷한 술을 고를 때 쓴다(data/alike.ts). 아직 마시지 않은 술에는 같은 자리에 관심(☆)이 있다.
import React from 'react';
import { View } from 'react-native';
import { tr } from '../i18n';
import { useBU } from '../state/store';
import { C, paper } from '../theme/tokens';
import { HeartIcon } from './Icons';
import { Pop, Press } from './Motion';

const Heart = ({ on, size }: { on: boolean; size: number }) => <Pop on={on}><HeartIcon size={size} color={on ? C.accent2 : C.text} on={on} /></Pop>;

// 하트 버튼 — 누르면 좋아요, 다시 누르면 취소
export function LikeButton({ id }: { id: string }) {
  const { st, setLike } = useBU(), on = !!st.likes[id];
  return (
    <Press accessibilityRole="button" accessibilityLabel={tr('Like', '좋아요')} accessibilityState={{ selected: on }} onPress={() => setLike(id, !on, 'detail')} scaleTo={0.86}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Heart key={id} on={on} size={23} />
    </Press>
  );
}

// 사진 귀퉁이의 하트 — 밝은 사진 위에서도 보이게 어두운 동그라미 위에 놓는다
export function HeartMark({ on, size = 28 }: { on: boolean; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: paper(72) }}>
      <Heart on={on} size={Math.round(size * 0.58)} />
    </View>
  );
}
