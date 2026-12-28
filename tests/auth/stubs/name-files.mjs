// 테스트용 data/nameFiles 스텁 — 앱은 expo-asset 으로 읽는 이름 파일을 저장소에서 바로 읽는다.
// 읽지 못하는 상황은 테스트가 names.load 를 바꿔 끼운다
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../../../assets/dogam/search/${name}.dogam`, import.meta.url), 'utf8');
export const names = { load: async () => [read('named'), read('rest')], released: 0 };
export const loadNames = () => names.load();
export const releaseNames = () => { names.released++; };
