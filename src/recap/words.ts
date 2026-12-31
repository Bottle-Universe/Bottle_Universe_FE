// 영상에 쓰는 말 — 마신 양·도수·순위로 읽힐 말은 쓰지 않는다(Apple 심사 1.4.3). 술은 '병'이 아니라 '종'으로 센다.
import { locale, tr } from '../i18n';
import type { Star } from './stars';

// 닉네임이 없으면 '나의 우주'
export const ownerOf = (nickname: string | null) => (nickname ? tr(`${nickname}'s`, `${nickname}의`) : tr('My', '나의'));
export const titleOf = (nickname: string | null) => tr(`${ownerOf(nickname)} Universe`, `${ownerOf(nickname)} 우주`);
export const stars = (n: number) => tr(`${n} ${n === 1 ? 'star' : 'stars'}`, `별 ${n}개`);
export const drinks = (n: number) => tr(`${n} ${n === 1 ? 'drink' : 'drinks'}`, `${n}종`);
export const countries = (n: number) => tr(`${n} ${n === 1 ? 'country' : 'countries'}`, `${n}개 나라`);

// 날짜 — 여러 해에 걸친 기록이면 해까지 적는다. 모르는 날짜는 빈 글이 된다
export function calendar(all: Star[]) {
  const year = new Set(all.filter((s) => s.at).map((s) => new Date(s.at).getFullYear())).size > 1 ? 'numeric' as const : undefined;
  const say = (at: number, o: Intl.DateTimeFormatOptions) => (at ? new Date(at).toLocaleDateString(locale(), { year, ...o }) : '');
  return { month: (at: number) => say(at, { month: 'long' }), day: (at: number) => say(at, { month: 'long', day: 'numeric' }), short: (at: number) => say(at, { month: year ? 'numeric' : tr('short', 'long') as 'short' | 'long', day: 'numeric' }) };
}
