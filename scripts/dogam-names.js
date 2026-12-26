// dogam-names.js — 앱에 든 도감 데이터(assets/dogam)에 한국어(nk)·영어(ne) 이름과 검색용 다른 표기(na)를 붙인다.
// 서버에 올리는 이름 CSV를 그대로 쓴다. 실행:  node scripts/dogam-names.js <이름.csv>
//   머리글: product_id,name,name_ko,name_en,aliases (aliases 는 | 로 구분)
// 원래 이름(name)이 도감 데이터와 다른 줄은 건너뛰고 몇 개인지 알려 준다. 여러 번 실행해도 결과가 같다.
const fs = require('fs');
const path = require('path');
const { table } = require('./csv-rows');

const OUT = path.resolve(__dirname, '..', 'assets', 'dogam');
// 서버는 원래 이름 끝의 도수와 겹친 공백을 지우고 저장한다 — 그 차이만 있으면 같은 이름이다
const plain = (name) => name.replace(/,?\s*[\d.]+\s*%(\s*ABV)?,?\s*$/i, '').replace(/\s+/g, ' ').trim();

// 이름 CSV → Map(상품 ID → 이름). 파일이 잘못됐으면 오류를 던진다
function readNames(csv) {
  const text = (s) => s.trim() || null;
  return new Map(table(csv, ['product_id', 'name', 'name_ko', 'name_en', 'aliases'])
    .map((r) => [r.product_id, { name: r.name, nk: text(r.name_ko), ne: text(r.name_en), na: r.aliases.split('|').map(text).filter(Boolean) }]));
}

function applyNames(names) {
  const indexFile = path.join(OUT, 'index.json');
  const index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  const changed = new Map(); // 읽다가 실패하면 하나도 바뀌지 않게 끝에서 한꺼번에 쓴다
  let named = 0, differ = 0;
  for (const iso of Object.keys(index.countries)) {
    const file = path.join(OUT, 'shards', iso + '.dogam');
    const before = fs.readFileSync(file, 'utf8');
    let count = 0;
    const arr = JSON.parse(before).map((b) => {
      const r = names.get(b.id);
      if (!r) return b;
      if (plain(r.name) !== plain(b.n)) { differ++; return b; }
      count++;
      const { nk, ne, na, ...rest } = b;
      return { ...rest, nk: r.nk, ne: r.ne, ...(r.na.length ? { na: r.na } : {}) };
    });
    if (count) index.countries[iso].named = arr.filter((b) => b.nk || b.ne).length;
    named += count;
    const after = JSON.stringify(arr);
    if (after !== before) changed.set(file, after);
  }
  changed.set(indexFile, JSON.stringify(index));
  for (const [file, text] of changed) fs.writeFileSync(file, text);
  console.log(`이름을 붙인 바틀 ${named}개 / CSV ${names.size}줄 (도감 데이터에 없음 ${names.size - named - differ}, 원래 이름이 다름 ${differ})`);
}

module.exports = { readNames, applyNames };
if (require.main === module) {
  if (!process.argv[2]) { console.error('사용법: node scripts/dogam-names.js <이름.csv>'); process.exit(1); }
  applyNames(readNames(path.resolve(process.argv[2])));
}
