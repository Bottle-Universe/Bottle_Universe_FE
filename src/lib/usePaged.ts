// usePaged — 서버 목록을 쪽 단위로 이어 받는다(관심 바틀, 내 리뷰).
// 탭을 옮기면 화면이 새로 만들어지므로 받아 둔 목록은 화면 밖에 기억해 두고, 다시 볼 때는 그것부터 보여 준 뒤 조용히 새로 받는다.
// 새로 받을 때는 보던 만큼 이어 받은 다음 한꺼번에 바꾼다 — 첫 쪽만 놓으면 목록이 짧아져 보던 자리를 잃는다.
import { useCallback, useEffect, useRef, useState } from 'react';

interface Page<T> { items: T[]; nextCursor: string | null }
interface State<T> { items: T[]; cursor: string | null; loaded: boolean; loading: boolean; error: unknown }
export interface Paged<T> extends Omit<State<T>, 'cursor'> { more: boolean; loadMore: () => void; retry: () => void }

const RELOAD_MS = 800; // 데모 일괄 등록처럼 연달아 바뀌면 한 번만 다시 받는다
const kept = new Map<string, Page<unknown>>();
// 계정을 떠나면 그 계정의 목록은 잊는다(이름이 ':계정'으로 끝난다)
export const forgetPages = (acct: string): void => kept.forEach((_, name) => { if (name.endsWith(`:${acct}`)) kept.delete(name); });
function first<T>(name: string | null): State<T> {
  const k = name === null ? undefined : (kept.get(name) as Page<T> | undefined);
  return { items: k?.items ?? [], cursor: k?.nextCursor ?? null, loaded: !!k, loading: name !== null && !k, error: null };
}

// name 은 목록의 이름(끝에 계정을 붙인다, 'saved:42'). null 이면 받지 않는다. stamp 가 바뀌면 처음부터 다시 받는다
export function usePaged<T>(name: string | null, stamp: string | number, fetchPage: (cursor: string | null) => Promise<Page<T>>, idOf: (x: T) => string): Paged<T> {
  const [s, setS] = useState<State<T>>(() => first(name));
  const seq = useRef(0), shown = useRef(name), args = useRef({ fetchPage, idOf });
  const asked = useRef<string | null>(null), aim = useRef(s.items.length); // 마지막으로 달라고 한 쪽(다시 시도하면 거기부터), 적어도 이만큼은 보여 준다
  args.current = { fetchPage, idOf };

  const load = useCallback((cursor: string | null) => {
    if (name === null) return;
    const mine = ++seq.current, { fetchPage, idOf } = args.current;
    asked.current = cursor;
    setS((c) => ({ ...c, loading: true, error: null }));
    (async () => {
      let items = cursor ? ((kept.get(name)?.items ?? []) as T[]) : [], next = cursor;
      for (;;) {
        const p: Page<T> = await fetchPage(next);
        if (mine !== seq.current) return;
        const had = new Set(items.map(idOf)), added = p.items.filter((x) => !had.has(idOf(x)));
        items = items.concat(added);
        next = p.nextCursor;
        if (!next || !added.length || items.length >= aim.current) break;
      }
      aim.current = items.length;
      kept.set(name, { items, nextCursor: next });
      setS({ items, cursor: next, loaded: true, loading: false, error: null });
    })().catch((error: unknown) => { if (mine === seq.current) setS((c) => ({ ...c, loading: false, error })); });
  }, [name]);

  const was = useRef(false); // 한 번이라도 받기 시작했는지
  useEffect(() => {
    if (shown.current !== name) { // 계정이 바뀌었다
      const next = first<T>(name);
      shown.current = name; was.current = false; aim.current = next.items.length;
      seq.current++; // 앞 목록의 늦은 답은 버린다
      setS(next);
    }
    if (name === null) return;
    const t = setTimeout(() => { was.current = true; load(null); }, was.current ? RELOAD_MS : 0);
    return () => clearTimeout(t);
  }, [name, stamp, load]);
  useEffect(() => () => { seq.current++; }, []); // 화면이 사라진 뒤에 온 답은 버린다

  const loadMore = () => { aim.current = s.items.length + 1; load(s.cursor); }; // 그 사이에 처음부터 다시 받게 되어도 한 쪽 더 받는다
  return { items: s.items, loaded: s.loaded, loading: s.loading, error: s.error, more: !!s.cursor && !s.loading && !s.error, loadMore, retry: () => load(asked.current) };
}
