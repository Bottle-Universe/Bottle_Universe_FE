// 바틀 상세 문구 정리 — 화면에 같은 말이 두 번 나오지 않게 하는 순수 함수. 화면과 분리해 테스트한다.

const HANGUL = /[가-힣]/;
const norm = (s: string) => s.trim().toLowerCase();

// 부제 칸 정리 — 빈 칸·같은 칸을 빼고, 다른 칸 안에 그대로 들어 있는 짧은 칸도 뺀다.
// 예: ['잉글리시 스타우트', '스타우트', '배럴 숙성'] → ['잉글리시 스타우트', '배럴 숙성']
export function dedupeParts(parts: readonly (string | false | null | undefined)[]): string[] {
  const list = parts.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).map((p) => p.trim());
  const out: string[] = [];
  list.forEach((p, i) => {
    const k = norm(p);
    // 앞에서 이미 넣은 같은 칸
    if (out.some((o) => norm(o) === k)) return;
    // 더 긴 다른 칸이 이 칸을 품고 있으면 뺀다(같은 길이는 위에서 걸러졌다)
    if (list.some((o, j) => j !== i && norm(o).length > k.length && norm(o).includes(k))) return;
    out.push(p);
  });
  return out;
}

// 기본 정보의 스타일 — 화면 언어와 다른 글자로만 된 서버 원문(한국어 화면의 'Japanese Whisky', 영어 화면의 한국어)은 숨기고,
// 위쪽 부제에 이미 나온 말이면 숨긴다. 보여 줄 게 없으면 빈 문자열.
export function styleShown(style: string | null | undefined, lang: 'ko' | 'en', shownAbove: readonly string[]): string {
  const s = (style ?? '').trim();
  if (!s) return '';
  if (lang === 'ko' ? !HANGUL.test(s) : HANGUL.test(s)) return '';
  const k = norm(s);
  if (shownAbove.some((p) => norm(p).includes(k))) return '';
  return s;
}
