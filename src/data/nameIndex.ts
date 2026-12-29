// nameIndex.ts — 도감 17만 종에서 이름으로 찾기. 나라별 도감을 모두 읽으면 70MB라, 이름만 모아 둔 파일(scripts/dogam-search.mjs)에서 찾는다.
// 한글·라벨 이름 모두, 띄어쓰기나 소리가 같은 다른 표기는 무시한다(names.ts). 파일 읽기는 nameFiles.ts 가 맡고, 여기는 화면과 분리해 테스트한다.
import type { Cat } from './bottles';
import { displayName, squash } from './names';
import type { Starter } from './starter';

const ENOUGH = 3000; // 이만큼 걸리면 그만 본다 — 흔한 한두 글자로 찾을 때

// files 는 한국어 이름이 있는 술부터. first 는 같은 만큼 맞을 때 앞에 둘 술 — 마셔 본 술(2), 널리 알려진 술(1)
export function findNames(files: readonly string[], q: string, first: (id: string) => number = () => 0, limit = 50): Starter[] {
  // 문장부호뿐인 조각은 찾을 글자가 없으므로 뺀다
  const words = q.normalize('NFKC').split(/\s+/).map(squash).filter(Boolean), whole = words.join('');
  if (!whole) return [];
  const needle = words.reduce((a, b) => (b.length > a.length ? b : a)); // 가장 긴 낱말로 훑고, 나머지 낱말은 그 줄에서 확인한다
  const hits: { row: string[]; rank: number; first: number; part: number; len: number }[] = [];
  // at 이 놓인 줄을 본다. 돌려주는 것은 그 줄의 끝
  const look = (text: string, part: number, at: number): number => {
    const start = text.lastIndexOf('\n', at) + 1, stop = text.indexOf('\n', at), end = stop < 0 ? text.length : stop, tab = text.indexOf('\t', start);
    const key = text.slice(start, tab);
    if (at < tab && words.every((w) => key.includes(w))) {
      const names = key.split('|'), row = text.slice(tab + 1, end).split('\t');
      const rank = names.includes(whole) ? 0 : names.some((n) => n.startsWith(whole)) ? 1 : key.includes(whole) ? 2 : 3;
      hits.push({ row, rank, first: first(row[0]), part, len: Math.min(...names.map((n) => n.length)) });
    }
    return end;
  };
  files.forEach((text, part) => { for (let at = text.indexOf(needle); at >= 0 && hits.length < ENOUGH;) at = text.indexOf(needle, look(text, part, at)); });
  // 다 훑기 전에 그만두었으면 이름이 꼭 그 글자인 술(Red, W)은 따로 찾는다 — 흔한 글자가 든 이름 수천 개에 묻히지 않게
  if (hits.length >= ENOUGH) files.forEach((text, part) => {
    const exact = (at: number) => { if ('|\t'.includes(text[at + whole.length] ?? ' ')) look(text, part, at); };
    if (text.startsWith(whole)) exact(0);
    for (const edge of ['\n', '|']) for (let at = text.indexOf(edge + whole); at >= 0; at = text.indexOf(edge + whole, at + 1)) exact(at + 1);
  });
  hits.sort((a, b) => a.rank - b.rank || b.first - a.first || a.part - b.part || a.len - b.len);
  // 도감에는 같은 술이 다른 id 로 두 번 들어 있기도 하다. 이름이 똑같으면 앞의 하나만 보여 준다
  const seen = new Set<string>(), out: Starter[] = [];
  for (const { row: [id, iso, kind, abv, n, nk, ne] } of hits) {
    const [cat, cl] = kind.split('/') as [Cat, string], names = { n, nk: nk || null, ne: ne || null }, same = cat + squash(displayName(names));
    if (seen.has(same)) continue;
    seen.add(same);
    out.push({ id, names, cat, cl, kind: '', abv: abv ? Number(abv) : null, iso });
    if (out.length === limit) break;
  }
  return out;
}
