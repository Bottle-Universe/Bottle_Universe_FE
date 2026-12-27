// wineFamily.ts — 와인 한 병의 계열. 어느 화면에서 만난 병이든(도감·국가별 목록·추천·스캔·저장된 기록) 같은 답이 나오게 여기서 정한다.
// 서버 목록과 예전 기록에는 품종이 없어, 이름만으로는 틀리는 와인("Alphonse Mellot 2014 En Grands Champs (Sancerre)"은 레드)이 800여 종 있다.
// 그 상품 번호를 assets/dogam/wine.json 에 적어 두고 먼저 찾는다. 이 파일은 scripts/dogam-wine.js 가 도감 데이터에서 만든다.
import listed from '../../assets/dogam/wine.json';
import { wineCluster } from './wine';
import type { WineCluster } from './wine';

const byId = new Map(Object.entries(listed).flatMap(([cl, ids]) => ids.map((id) => [id, cl as WineCluster] as const)));

export const wineFamily = (b: { id: string; n: string; sub?: string | null; rg?: string | null }): WineCluster | null =>
  byId.get(b.id) ?? wineCluster(b.sub ?? '', b.n, b.rg ?? '');
