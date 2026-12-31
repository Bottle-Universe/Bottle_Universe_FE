// localNames.ts — 널리 알려진 맥주·와인의 짧은 한국어 이름. 도감과 서버에 이름이 있으면 그 이름이 먼저다. 표기는 도감과 맞춘다.
// 온보딩과 바틀 길잡이는 술을 잘 모르는 사람도 이름을 보고 고르는 자리라 먼저 적어 둔다. 같은 술의 별은 어디서 기록해도 이름이 같도록
// 시드와 시음 기록에도 쓴다(bottles.ts). 이름이 조금씩 다르게 적힌 같은 술을 알아보는 규칙도 여기에 있다.
import type { Names } from './names';

const KO: Record<string, string> = {
  // 맥주
  beer_1185: '하이네켄', beer_1308: '아사히 슈퍼 드라이', beer_3101: '호가든', beer_2618: '기네스 엑스트라 스타우트',
  beer_1098: '기린 이치방', beer_1019: '코로나 엑스트라', beer_1017: '버드와이저', beer_1190: '크로넨버그 1664', beer_08261: '칭따오 퓨어 드래프트',
  beer_2619: '머피스 아이리시 스타우트', beer_2692: '올드 라스푸틴', beer_2490: 'KBS 켄터키 브렉퍼스트 스타우트', beer_2491: '버번 카운티 스타우트',
  beer_19417: '구스 IPA', beer_22373: '스컬핀 IPA', beer_45761: '헤이지 리틀 씽 IPA', beer_0802: '60 미닛 IPA', beer_0926: '플라이니 디 엘더', beer_0960: '헤디 토퍼',
  beer_2817: '듀벨', beer_2818: '델리리움 트레멘스', beer_18363: '시메이 블루', beer_0588: '베스트말러 두벨', beer_13305: '라 쇼페',
  beer_07217: '린데만스 페슈', beer_07567: '린데만스 프랑부아즈', beer_20313: '오가닉 허니듀', beer_22960: '오가닉 초콜릿 스타우트',
  beer_1492: '슈렝케를라 메르첸', beer_2982: '에딩거 둔켈', beer_24288: '이니스 앤 건 오리지널', beer_1984: '앵커 포터',
  // 와인
  wine_037250: '까시예로 델 디아블로', wine_072420: '옐로우 테일 말벡', wine_076698: '19 크라임스 레드', wine_028161: '까테나 말벡',
  wine_030728: '모엣 샹동 임페리얼', wine_020171: '뵈브 클리코 옐로우 라벨', wine_095065: '돔 페리뇽 2005',
  wine_114347: '클라우디 베이 소비뇽 블랑', wine_031782: '클라우디 베이 소비뇽 블랑', wine_033554: '킴 크로포드 소비뇽 블랑', wine_095138: '오이스터 베이 소비뇽 블랑',
  wine_028151: '오퍼스 원 2006', wine_078245: '케이머스 카베르네 소비뇽', wine_029787: '펜폴즈 빈 389', wine_009655: '마르케시 디 바롤로 리제르바',
  wine_085368: '윌리엄 페브르 샤블리', wine_038994: '앙리 부르주아 상세르', wine_005194: '닥터 루젠 리슬링 아이스바인', wine_124788: '간치아 모스카토 다스티',
  wine_069666: '아포틱 크러시', wine_069275: '아포틱 레드', wine_098238: '아포틱 화이트', wine_050448: '바리스타 피노타지',
  wine_092651: '조쉬 샤르도네', wine_110907: '조쉬 피노 누아', wine_049252: '알라모스 샤르도네', wine_093940: '알라모스 말벡',
  wine_094598: '보글 샤르도네', wine_080169: '메이오미 샤르도네', wine_055559: '프레시넷 로사도',
  wine_037440: '다우 20년 토니 포트', wine_087743: '테일러 10년 토니 포트', wine_005240: '넥타르 페드로 히메네스',
  wine_038911: '루스토 미디엄 셰리', wine_063758: '토카이 아수',
};
export const withKoName = <N extends Names>(id: string, b: N): N => (b.nk || !KO[id] ? b : { ...b, nk: KO[id] });

// 견줄 때 쓰는 이름 — 위스키·사케는 한 가지로 정리해 둔 영어 이름
const plainName = (b: Names) => b.ne || b.n;
// 이름을 이루는 낱말 — 빈티지와 "12 year old" 같은 말은 뺀다
const words = (name: string): string[] => name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b(the|year|years|yr|old|nv)\b/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ');

// 이름까지 다르게 적힌 같은 술 — 블랙 라벨은 언제나 12년이고, 글렌드로낙 12년은 '오리지널'이라고도 적는다
const TWIN: Record<string, string> = { '12 black johnnie label walker': 'black johnnie label walker', '12 glendronach original': '12 glendronach' };

// 기록이 많으면 같은 이름을 수백 번 견주므로 한 번 나눈 낱말과 열쇠는 기억해 둔다. bare = 끝의 (산지)를 뺀 것
const seen = new WeakMap<Names, { all: string[]; bare: string[]; key: string }>();
function wordsOf(b: Names) {
  const had = seen.get(b);
  if (had) return had;
  const bare = words(plainName(b).replace(/\([^)]*\)/g, ' ')), key = [...bare].sort().join(' '), got = { all: words(plainName(b)), bare, key: TWIN[key] ?? key };
  seen.set(b, got);
  return got;
}

// 같은 술인지 볼 때 쓰는 열쇠. 도감에는 같은 술이 다른 id 로 두 번 들어 있기도 하다
// ("Glenfiddich 12" / "Glenfiddich 12 year old", 빈티지만 다른 와인). 와인 이름 끝의 (산지)는 뺀다
export const nameKey = (b: Names): string => wordsOf(b).key;

// 추천하려는 술(want)을 이미 기록했는지(got). 라벨 스캔이나 검색으로 기록하면 id 가 다를 수 있고, 와인 이름에는 생산자와 산지가 더 붙어 있다
// ("Casillero del Diablo Cabernet Sauvignon" ← "Concha y Toro 2012 Casillero del Diablo Reserva Cabernet Sauvignon (Central Valley)").
// 거꾸로 추천하려는 술의 이름에 산지가 더 적혀 있기도 하다("Penfolds 2009 South Australia Bin 389 …" ← "Penfolds 2006 Bin 389 … (Barossa)")
export function sameDrink(want: { id: string; names: Names; cat: string }, got: Names & { id: string }): boolean {
  if (want.id === got.id || nameKey(want.names) === nameKey(got)) return true;
  if (want.cat !== 'wine') return false;
  const name = wordsOf(want.names).all, { all, bare } = wordsOf(got);
  return name.every((w) => all.includes(w)) || (bare.length > 3 && bare.every((w) => name.includes(w)));
}
