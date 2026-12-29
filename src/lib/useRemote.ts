// useRemote — 서버 조회 1건의 로딩·오류·결과 상태. key 가 바뀌면 다시 부르고, 늦게 온 이전 응답은 버린다.
// key 가 null 이면 부르지 않는다(조건 미충족). reload() 로 같은 key 를 다시 부를 수 있다.
// before 는 받은 답을 화면에 놓기 바로 앞에 부른다 — 늦게 온 내용이 부드럽게 들어오게 할 때 쓴다.
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Remote<T> { data: T | null; loading: boolean; error: unknown; reload: () => void }

export function useRemote<T>(key: string | null, load: () => Promise<T>, before?: () => void): Remote<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  const fns = useRef({ load, before });
  fns.current = { load, before };

  useEffect(() => {
    const mySeq = ++seq.current;
    setData(null); setError(null);
    if (key == null) { setLoading(false); return; }
    setLoading(true);
    fns.current.load()
      .then((d) => { if (mySeq === seq.current) { fns.current.before?.(); setData(d); } })
      .catch((e) => { if (mySeq === seq.current) { fns.current.before?.(); setError(e); } })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload };
}
