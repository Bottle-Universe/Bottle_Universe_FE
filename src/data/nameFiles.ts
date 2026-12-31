// nameFiles.ts — 이름 찾기에 쓰는 파일 읽기. 찾기를 열 때 읽고, 닫고 나서 한동안 다시 열지 않으면 놓아준다(메모리 50MB 남짓).
import { readPieces } from './pieces';

const KEEP_MS = 60000;
let texts: Promise<string[]> | null = null, letGo: ReturnType<typeof setTimeout> | undefined;

async function read(mod: number): Promise<string> {
  const parts: string[] = [];
  await readPieces(mod, (text) => { parts.push(text); });
  return parts.join('');
}

export function loadNames(): Promise<string[]> {
  clearTimeout(letGo);
  if (!texts) {
    const all = Promise.all([read(require('../../assets/dogam/search/named.dogam')), read(require('../../assets/dogam/search/rest.dogam'))]);
    texts = all;
    all.catch(() => { if (texts === all) texts = null; }); // 읽지 못했으면 다음에 다시 읽는다
  }
  return texts;
}
export function releaseNames(): void {
  clearTimeout(letGo);
  letGo = setTimeout(() => { texts = null; }, KEEP_MS);
}
