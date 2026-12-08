// 서버가 읽은 라벨 값을 화면용으로 정리 — 무거운 의존성 없음(테스트에서 바로 불러온다).
import { getLang } from '../i18n';

// 라벨에서 못 읽은 칸을 서버가 자리표시자(`<UNKNOWN>` 등)로 채워 보내는 경우가 있다 — 빈 값으로 본다.
const PLACEHOLDER = /^(<\s*unknown\s*>|unknown|n\/?a|none|null|-+|\?+)$/i;
export function cleanField(v: string | null | undefined): string | null {
  const s = (v ?? '').trim();
  return s && !PLACEHOLDER.test(s) ? s : null;
}

// 서버 주종(한글) → 데이터셋 주종 키
export type LabelCat = 'sake' | 'wine' | 'beer' | 'whisky';
export const CAT_MAP: Record<string, LabelCat> = { 위스키: 'whisky', 증류주: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };
export function catKey(category: string | null | undefined): LabelCat | null {
  return category ? CAT_MAP[category.trim()] ?? null : null;
}

const CAT_LABEL: Record<LabelCat, string> = { sake: 'Sake', wine: 'Wine', beer: 'Beer', whisky: 'Whisky' };
const CAT_LABEL_KO: Record<LabelCat, string> = { sake: '사케', wine: '와인', beer: '맥주', whisky: '위스키' };
// 서버 주종(한글) → 앱 표기(현재 언어). 영어 화면에서는 모르는 한글 값을 내지 않는다(null), 한국어 화면에서는 원문 그대로.
export function categoryLabel(category: string | null | undefined): string | null {
  const s = cleanField(category);
  if (!s) return null;
  const cat = catKey(s);
  const ko = getLang() === 'ko';
  if (cat) return ko ? CAT_LABEL_KO[cat] : CAT_LABEL[cat];
  return !ko && /[가-힣]/.test(s) ? null : s;
}
