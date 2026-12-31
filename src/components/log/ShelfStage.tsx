// 탭의 첫 화면과, 그 위에 열리는 것 — 기록 탭(마신 술)과 프로필 탭(내 취향·좋아요·관심·리뷰·배지)이 함께 쓴다.
// 첫 화면은 목록을 보는 동안에도 밑에 그대로 두어, 돌아오면 보던 자리가 그대로다.
import React, { useContext, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { tr } from '../../i18n';
import { Still, useBU } from '../../state/store';
import type { Shelf, Tab } from '../../state/store';
import { Hideable, Leaving, Swap } from '../Motion';
import { Badges } from '../me/Badges';
import { Taste } from '../me/Taste';
import { LogShelf } from './LogShelf';
import { useLog } from './useLog';
import type { Log } from './useLog';

// 첫 화면이 받는 것. still 은 전체 목록이나 상세에 가려져 있는 동안 — 안쪽은 다시 그리지 않고, 화면 맨 위를 두드려도 위의 화면만 올라가게 한다. onOpen 의 seek 은 검색부터 열 때
export interface HomeProps { log: Log; still: boolean; onOpen: (shelf: Shelf, seek?: boolean) => void; onTab: (tab: Tab) => void }

const AWAY = 130; // 첫 화면이 물러나는 시간. 여는 화면은 거의 다 물러난 다음에 떠오른다 — 같은 육각형이나 사진이 두 겹으로 보이지 않게
// open 은 이 탭에서 열어 둔 목록(볼 것이 없으면 null), picking 은 탐색 탭에서 연 좋아요 고르기
export function ShelfStage({ tab, open, picking = false, Home }: { tab: Tab; open: Shelf | null; picking?: boolean; Home: React.ComponentType<HomeProps> }) {
  const { st, set } = useBU(), here = st.tab === tab, onTab = (to: Tab, shelf: Shelf | null = null) => set({ tab: to, shelf });
  useEffect(() => { if (here && st.shelf && !open) set({ shelf: null }); }, [here, st.shelf, open, set]); // 볼 것이 없어진 목록은 닫는다 — 기록을 모두 지웠거나 로그아웃했을 때

  const seen = useRef<{ at: Shelf | null; liking: boolean }>({ at: null, liking: false });
  if (here) seen.current = { at: open, liking: picking }; // 다른 탭으로 물러나는 동안에는 보던 것을 그대로 둔다
  const { at, liking } = seen.current;
  const home = useRef(false), fresh = useRef(true), seek = useRef(false); // 첫 화면을 놓았는지(목록부터 열면 돌아올 때까지 놓지 않는다), 탭이 막 열렸는지, 목록을 검색으로 열었는지
  if (!at) home.current = true;
  useEffect(() => { fresh.current = false; }, []);
  const log = useLog(at), still = !!at || log.covered, leaving = useContext(Leaving);
  const back = liking ? tr('← Back', '← 뒤로') : tab === 'acct' ? tr('← Profile', '← 프로필') : tr('← Log', '← 기록'), onBack = () => set(liking ? { tab: 'find' } : { shelf: null });

  return (
    <View style={{ flex: 1 }}>
      {home.current && (
        <Hideable hidden={!!at} enter={!fresh.current} out={AWAY} back={300} style={{ flex: 1 }}>
          {/* 가려진 동안에는 물러난 것으로 친다 — 마지막 모습을 붙잡아 둔다 */}
          <Leaving.Provider value={still || leaving}><Still>
            <Home log={log} still={still} onTab={onTab} onOpen={(shelf, search = false) => { seek.current = search; set({ shelf }); }} />
          </Still></Leaving.Provider>
        </Hideable>
      )}
      <Swap id={liking ? 'liking' : at} enter={!fresh.current} dy={22} sink={14} ms={340} out={170} wait={AWAY - 40} style={StyleSheet.absoluteFill}>
        {at === 'taste' ? <Still on={log.covered}><Taste covered={log.covered} back={back} onBack={onBack} onOpen={log.show} /></Still>
          : at === 'badges' ? <Badges back={back} onBack={onBack} />
          : at && <LogShelf at={at} liking={liking} seek={seek.current} log={log} onTab={onTab} back={back} onBack={onBack} />}
      </Swap>
    </View>
  );
}
