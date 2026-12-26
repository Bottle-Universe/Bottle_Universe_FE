// csv-rows.js — CSV 읽기. rows 는 한 줄씩 칸 배열로, table 은 이름 CSV처럼 꼭 맞아야 하는 파일을 검사까지 해서 돌려준다.
const fs = require('fs');

// 문자 단위 파서 — 따옴표로 묶은 칸 안의 줄바꿈·쉼표를 처리한다. 따옴표가 어긋난 파일은 칸이 밀리므로 멈춘다
function* rows(t) {
  let c = '', row = [], q = false, closed = false; // q = 따옴표 안, closed = 따옴표로 묶은 칸이 끝남
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch !== '"') c += ch; else if (t[i + 1] === '"') { c += '"'; i++; } else { q = false; closed = true; } }
    else if (ch === ',') { row.push(c); c = ''; closed = false; }
    else if (ch === '\n') { row.push(c); yield row; row = []; c = ''; closed = false; }
    else if (ch === '\r') continue;
    else if (closed) throw new Error(`CSV의 닫는 따옴표 뒤에 다른 글자가 있습니다: "${c}"${ch}`);
    else if (ch === '"' && c === '') q = true;
    else c += ch;
  }
  if (q) throw new Error('CSV의 따옴표가 닫히지 않았습니다');
  if (c !== '' || row.length) { row.push(c); yield row; }
}

// 머리글이 있는 CSV → [{칸 이름: 값}]. 첫 칸(columns[0])은 상품 ID다. 칸이 없거나 겹치거나, 칸 수가 머리글과 다른 줄이 있거나,
// ID가 비었거나 앞뒤에 공백이 있거나 겹치면 멈춘다. 서버에 넣을 때도 같은 것을 확인한다(백엔드 python-ai/scripts/csv_table.py).
function table(file, columns) {
  const [head = [], ...body] = rows(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const at = columns.map((name) => {
    const i = head.indexOf(name);
    if (i < 0 || head.includes(name, i + 1)) throw new Error(`CSV에 ${name} 칸이 하나 있어야 합니다: ${file}`);
    return i;
  });
  const ids = new Set();
  return body.filter((r) => r.length > 1 || r[0] !== '').map((r) => {
    const id = r[at[0]];
    if (r.length !== head.length) throw new Error(`칸 수가 머리글과 다릅니다: ${r.join(',').slice(0, 80)}`);
    if (!id || id !== id.trim() || ids.has(id)) throw new Error(`${columns[0]} 이(가) 비었거나 겹칩니다: "${id}"`);
    ids.add(id);
    return Object.fromEntries(columns.map((name, i) => [name, r[at[i]]]));
  });
}

module.exports = { rows, table };
