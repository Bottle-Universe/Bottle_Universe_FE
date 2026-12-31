// useAnswer — 상품 하나에 대한 서버의 답 1건(p 상품 정보, f 향미, r 비슷한 술)의 로딩·오류·결과 상태. id 가 null 이면 묻지 않는다(조건 미충족).
// 전에 받은 답이 있으면(kept.ts) 처음부터 그것을 보여 준다. 받은 지 얼마 안 됐으면 다시 묻지 않고, 오래됐으면 뒤에서 받아 달라졌을 때만 바꾼다.
// before 는 받은 답을 화면에 놓기 바로 앞에 부른다 — 늦게 온 내용이 부드럽게 들어오게 할 때 쓴다.
import { useEffect, useRef, useState } from 'react';
import { makeLine } from '../lib/line';
import { answers } from './kept';

export interface Answer<T> { data: T | null; loading: boolean; error: unknown }

const FRESH = 10 * 60_000;
const inLine = makeLine(); // 상세 화면은 한 상품에 셋을 묻는다

export function useAnswer<T>(kind: 'p' | 'f' | 'r', id: string | null, ask: (id: string) => Promise<T>, before?: () => void): Answer<T> {
  const key = id && `${kind}:${id}`;
  const start = () => { const had = key ? answers.get(key) : null; return { key, data: (had?.data ?? null) as T | null, loading: !!key && !had, error: null as unknown }; };
  const [got, setGot] = useState(start), now = got.key === key ? got : start(); // 다른 상품으로 바뀌면 앞의 답은 바로 버린다
  const fns = useRef({ ask, before });
  fns.current = { ask, before };

  useEffect(() => {
    const had = key ? answers.get(key) : null;
    if (had && now.loading) setGot(start()); // 그리고 나서 여기까지 오는 사이에 답이 들어왔다(목록의 사진을 묻다 함께 받은 것)
    if (!key || (had && had.age < FRESH)) return;
    let live = true;
    void inLine(async () => {
      if (!live) return; // 차례를 기다리는 사이에 화면을 닫았다
      const put = (data: T | null, error: unknown) => { if (live) { fns.current.before?.(); setGot({ key, data, loading: false, error }); } };
      try {
        const data = await fns.current.ask(id!);
        answers.put(key, data);
        if (!had || JSON.stringify(had.data) !== JSON.stringify(data)) put(data, null);
      } catch (e) { if (!had) put(null, e); } // 전에 받은 답이 있으면 그대로 둔다
    });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return now;
}
