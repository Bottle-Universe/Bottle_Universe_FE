// usePaged — 서버 목록을 쪽 단위로 이어 받는다(관심 바틀, 내 리뷰).
// 탭을 옮기면 화면이 새로 만들어지므로 받아 둔 목록은 화면 밖에 기억해 두고, 다시 볼 때는 그것부터 보여 준 뒤 조용히 새로 받는다.
import { useCallback, useEffect, useRef, useState } from 'react';

interface Page<T> { items: T[]; nextCursor: string | null }
interface State<T> { items: T[]; cursor: string | null; loaded: boolean; loading: boolean; error: unknown }
export interface Paged<T> extends Omit<State<T>, 'cursor'> { more: boolean; loadMore: () => void; retry: () => void }

const RELOAD_MS = 800; // 데모 일괄 등록처럼 연달아 바뀌면 한 번만 다시 받는다
const kept = new Map<string, Page<unknown>>();
function first<T>(name: string | null): State<T> {
  const k = name === null ? undefined : (kept.get(name) as Page<T> | undefined);
  return { items: k?.items ?? [], cursor: k?.nextCursor ?? null, loaded: !!k, loading: name !== null && !k, error: null };
}

// name 은 목록의 이름(계정까지 넣는다). null 이면 받지 않는다. stamp 가 바뀌면 처음부터 다시 받는다
export function usePaged<T>(name: string | null, stamp: string | number, fetchPage: (cursor: string | null) => Promise<Page<T>>, idOf: (x: T) => string): Paged<T> {
  const [s, setS] = useState<State<T>>(() => first(name));
  const seq = useRef(0), shown = useRef(name), args = useRef({ fetchPage, idOf });
  args.current = { fetchPage, idOf };

  const load = useCallback((cursor: string | null) => {
    if (name === null) return;
    const mine = ++seq.current, { fetchPage, idOf } = args.current;
    setS((c) => ({ ...c, loading: true, error: null }));
    fetchPage(cursor).then((p) => {
      if (mine !== seq.current) return;
      setS((c) => {
        const items = cursor ? c.items.concat(p.items.filter((x) => !c.items.some((y) => idOf(y) === idOf(x)))) : p.items;
        kept.set(name, { items, nextCursor: p.nextCursor });
        return { items, cursor: p.nextCursor, loaded: true, loading: false, error: null };
      });
    }).catch((error: unknown) => { if (mine === seq.current) setS((c) => ({ ...c, loading: false, error })); });
  }, [name]);

  const was = useRef(false); // 한 번이라도 받기 시작했는지
  useEffect(() => {
    if (shown.current !== name) { shown.current = name; was.current = false; setS(first(name)); } // 계정이 바뀌었다
    if (name === null) return;
    const t = setTimeout(() => load(null), was.current ? RELOAD_MS : 0);
    was.current = true;
    return () => clearTimeout(t);
  }, [name, stamp, load]);
  useEffect(() => () => { seq.current++; }, []); // 화면이 사라진 뒤에 온 답은 버린다

  return { items: s.items, loaded: s.loaded, loading: s.loading, error: s.error, more: !!s.cursor && !s.loading && !s.error, loadMore: () => load(s.cursor), retry: () => load(s.loaded ? s.cursor : null) };
}
