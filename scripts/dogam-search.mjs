// dogam-search.mjs — 앱에 든 도감 데이터(assets/dogam/shards)에서 이름 찾기용 파일을 만든다(src/data/nameIndex.ts 가 읽는다).
// 도감 이름을 바꾸면(build-dogam.js, dogam-names.js) 다시 실행한다. 어긋나면 tests/collection/name-index.test.mjs 가 알려 준다.
// 실행:  node --import ./tests/auth/register.mjs scripts/dogam-search.mjs
//   named.dogam  한국어·영어 이름을 붙인 술, rest.dogam  라벨 이름만 있는 술
//   한 줄에 한 병, 탭으로 구분 — 찾는 말(squash 한 이름들, | 로 구분) · id · 나라 · 주종/계열 · 도수 · 원래 이름 · 한국어 이름 · 영어 이름
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { squash } from '../src/data/names.ts';

const DOGAM = new URL('../assets/dogam/', import.meta.url);
export const OUT = new URL('search/', DOGAM);
const plain = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

export function build() {
  const parts = { named: [], rest: [] };
  for (const file of readdirSync(new URL('shards/', DOGAM)).filter((f) => f.endsWith('.dogam'))) {
    const iso = file.slice(0, -'.dogam'.length);
    for (const b of JSON.parse(readFileSync(new URL('shards/' + file, DOGAM), 'utf8'))) {
      const keys = [...new Set([b.n, b.nk, b.ne, ...(b.na ?? [])].map((s) => squash(s ?? '')).filter(Boolean))];
      parts[b.nk || b.ne ? 'named' : 'rest'].push([keys.join('|'), b.id, iso, `${b.cat}/${b.cl}`, b.abv ?? '', plain(b.n), plain(b.nk), plain(b.ne)].join('\t'));
    }
  }
  // 이름순으로 두면 비슷한 이름이 모여 앱에 담길 때 더 작게 눌린다
  return Object.fromEntries(Object.entries(parts).map(([name, lines]) => [name, lines.sort((a, b) => (a < b ? -1 : 1)).join('\n') + '\n']));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, text] of Object.entries(build())) {
    writeFileSync(new URL(name + '.dogam', OUT), text);
    console.log(`${name}.dogam  ${text.split('\n').length - 1}병  ${(Buffer.byteLength(text) / 1e6).toFixed(1)}MB`);
  }
}
