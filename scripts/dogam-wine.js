// dogam-wine.js — 앱에 든 도감 데이터(assets/dogam)에서 와인의 계열(cl)을 품종과 이름으로, 그것으로 모르면 소개 글로 매긴다. 규칙은 src/data/wine.ts.
// 이름만으로는(지역이 있든 없든) 계열이 다르게 나오는 와인의 번호도 assets/dogam/wine.json 에 적는다(src/data/wineFamily.ts 가 읽는다).
// 실행:  node scripts/dogam-wine.js   (원본 CSV 없이 샤드를 바로 고친다. 여러 번 실행해도 결과가 같다)
const fs = require('fs');
const path = require('path');
const { wineByNote, wineCluster } = require('../src/data/wine.ts');

const OUT = path.resolve(__dirname, '..', 'assets', 'dogam');

function applyWines() {
  const changed = new Map(); // 읽다가 실패하면 하나도 바뀌지 않게 끝에서 한꺼번에 쓴다
  const moved = {}, listed = { red: [], white: [], spark: [] };
  let wines = 0;
  for (const name of fs.readdirSync(path.join(OUT, 'shards')).sort()) {
    const file = path.join(OUT, 'shards', name);
    const before = fs.readFileSync(file, 'utf8');
    const bottles = JSON.parse(before);
    for (const b of bottles) {
      if (b.cat !== 'wine') continue;
      wines++;
      const cl = wineCluster(b.sub || '', b.n, b.rg || '') ?? wineByNote(b.desc || '');
      if (cl !== b.cl) {
        moved[`${b.cl} → ${cl}`] = (moved[`${b.cl} → ${cl}`] || 0) + 1;
        b.cl = cl;
      }
      if (['', b.rg || ''].some((rg) => wineCluster('', b.n, rg) !== cl)) listed[cl].push(b.id);
    }
    const after = JSON.stringify(bottles);
    if (after !== before) changed.set(file, after);
  }
  const countries = changed.size;
  for (const ids of Object.values(listed)) ids.sort();
  changed.set(path.join(OUT, 'wine.json'), JSON.stringify(listed));
  for (const [file, text] of changed) fs.writeFileSync(file, text);
  console.log(`와인 ${wines}개, 고친 나라 ${countries}곳`);
  console.log('계열이 바뀐 와인:', Object.keys(moved).length ? moved : '없음');
  console.log('이름만으로는 계열이 다르게 나와 번호를 적어 둔 와인:', Object.values(listed).flat().length + '개');
}

module.exports = { applyWines };
if (require.main === module) applyWines();
