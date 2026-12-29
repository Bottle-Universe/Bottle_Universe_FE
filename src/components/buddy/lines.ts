// 길잡이가 하는 말 — 때마다 여러 마디를 섞어 두고 하나씩 꺼낸다. 한 번에 한마디만, 두 줄 안에서. 화면과 분리해 테스트한다.
// 마시라고 재촉하지 않는다. 별이 하나도 없어도 괜찮다고, 둘러보고 놀다 가라고 말을 건다.
import { inline } from '../../data/tastes';
import type { Taste } from '../../data/tastes';
import type { WeekFind, WeekPick } from '../../data/quests';
import { getLang, josa, tr } from '../../i18n';

// 하늘에 나타나는 때 — meet 앱을 켜고 처음, born 온보딩에서 고른 맛 셋이 모여 태어남, home 탐색 탭에 함께 갔다가 돌아옴, first 첫 별이 생긴 뒤, back 그 밖
export type Entry = 'meet' | 'born' | 'home' | 'first' | 'back';
export type Held = 'held' | 'moved'; // 손에 잡혔을 때, 새 자리에 놓였을 때
// text 가 null 이면 말풍선을 거두고 쉰다. ms 가 0 이면 그대로 띄워 둔다.
// act 는 말하면서 하는 몸짓 — 폴짝(hop)은 입도 함께 오물거리고, 딸꾹(hic)과 놀라 외침(yelp)은 그 몸짓만 한다.
// week 는 이번 주의 술을 권하는 말 — 이 말을 할 때 누르면 탐색 탭이 그 바틀부터 보여 준다
export interface Line { text: string | null; ms: number; act?: 'hic' | 'yelp' | 'hop'; week?: WeekFind }
export interface Script { first: Line[]; next: (() => Line) | null } // first 를 차례로 한 뒤 next 가 주는 말을 이어 간다. next 가 없으면 말풍선을 거둔다
// 별이 없는 하늘인지, 고른 맛, 온보딩에서 막 골라 아직 추천을 보지 않았는지, 전에 만난 적이 있는지, 몇 시인지, 로그인하지 않았는지(기록과 스캔을 할 수 없다), 이번 주에 권할 술(quests.ts weekHint)
export interface About { empty: boolean; picks: Taste[]; fresh: boolean; met: boolean; hour: number; guest: boolean; week?: WeekPick | null }

// 지금 할 수 없는 말은 null
type Say = (a: About) => string | null;
const names = ({ picks }: Pick<About, 'picks'>) => picks.map((t) => inline(t)).join(', ');
const mid = (name: string) => (/^(IPA|Belgian)/.test(name) ? name : name.toLowerCase()); // 영어 문장 가운데에 들어가는 이름
const invite = (w: WeekPick) => tr(`This week,\nhow about ${mid(w.name)}?`, `이번 주엔\n${w.name} 어때요?`);
// 맛 이름 셋이 길면 두 줄을 넘어, 이름을 뺀 말로 바꾼다. ko = 말풍선에 들어가는 한국어 글자 수(탐색 탭의 말풍선이 더 좁다)
const long = (text: string, ko = 21) => text.length > (getLang() === 'ko' ? ko : 26);
const clock = (h: number) => (h < 5 || h > 21 ? tr('Still up?\nMe too.', '아직 안 잤어요?\n저도요') : h < 11 ? tr('Good morning!', '좋은 아침이에요!') : h < 17 ? tr('Good afternoon!', '좋은 오후예요!') : tr('Good evening!', '좋은 저녁이에요!'));
const SAYS = {
  greet: [
    () => tr('We meet again!', '또 만났네요!'),
    () => tr('Welcome back!\nI was waiting.', '어서 와요,\n기다렸어요'),
    () => tr('You’re here!\nSo good to see you.', '왔어요?\n반가워요!'),
    ({ hour }) => clock(hour),
  ],
  // 별이 없는 하늘에서 — 무엇을 할 수 있는지, 그리고 실없는 소리
  chat: [
    (a) => (names(a)
      ? long(names(a)) ? tr('I picked some bottles\nfor your taste.', '고르신 맛에\n어울리는 바틀을 골라 뒀어요') : tr(`I picked bottles with\n${names(a)}.`, `${names(a)}에\n어울리는 바틀을 골라 뒀어요`)
      : tr('Tell me what you like,\nI’ll pick your bottles.', '좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요')),
    () => tr('No rush at all.\nHave a look around.', '급하지 않아요,\n천천히 둘러봐요'),
    ({ guest }) => (guest
      ? tr('Log in, and I’ll hang\nyour bottles as stars.', '로그인하면 마셔 본 바틀을\n별로 띄워 드려요')
      : tr('Had a bottle before?\nI’ll hang it as a star.', '마셔 본 바틀이 있으면\n별로 띄워 드릴게요')),
    ({ guest }) => (guest ? null : tr('Show me a label,\nI’ll tell you what it is.', '라벨을 찍어 보여 주면\n무슨 술인지 알려 드려요')),
    () => tr('New to all this?\nTap me for easy picks.', '술이 처음이라면\n입문 바틀을 구경해 봐요'),
    () => tr('Press and hold me,\nthen drag me anywhere.', '저를 꾹 눌러서\n옮겨도 돼요'),
    () => tr('Here to see the stars?\nI’m one too!', '별 보러 왔어요?\n저도 별인데!'),
    () => tr('My cheeks?\nThey’re always this rosy.', '제 볼이요?\n원래 이렇게 발그레해요'),
    () => tr('Isn’t a quiet sky\nnice, too?', '조용한 밤하늘도\n참 좋죠?'),
    () => tr('Turn on the globe to see\nwhere bottles come from.', '지구본을 켜면\n나라별로 볼 수 있어요'),
    () => tr('Bored?\nCome play with me.', '심심하면\n저랑 놀아요'),
  ],
  // 맛을 고르고 처음 들어온 하늘에서 — 눌러 볼 때까지 골라 둔 바틀 이야기를 한다
  offer: [
    () => tr('Tap me and\nI’ll show you!', '저를 누르면\n바로 보여 드릴게요!'),
    () => tr('Shall I show you\nwhat I picked?', '어떤 바틀인지\n보여 드릴까요?'),
    () => tr('I can’t wait\nto show you!', '얼른 보여 드리고\n싶어요!'),
    () => tr('Look around first,\nthen tap me.', '천천히 둘러보다가\n저를 눌러도 좋아요'),
  ],
  hic: [() => tr('Hic!', '딸꾹!'), () => tr('Hi… hic!', '히끅!')],
  oops: [
    () => tr('Oops, excuse me.', '앗, 실례했어요'),
    () => tr('Hehe,\nthere it goes again.', '헤헤, 또 나왔네요'),
    () => tr('Let’s pretend\nyou didn’t hear that.', '방금 건\n못 들은 걸로 해요'),
    () => tr('Where did that\ncome from?', '어디서 난\n소리일까요?'),
  ],
  home: [
    () => tr('Did any bottle\ncatch your eye?', '마음에 드는 바틀이\n있었나요?'),
    () => tr('Did you have\na good look?', '구경 잘 했어요?'),
    () => tr('Tap me again\nwhenever you like.', '또 보고 싶으면\n저를 눌러 주세요'),
    () => tr('Take your time\nchoosing.', '천천히 골라도 돼요'),
  ],
  first: [
    () => tr('Your first star is here!', '첫 별이 떴어요!'),
    () => tr('Wow, your very first star!', '와, 첫 별이에요!'),
    () => tr('The sky just lit up!', '하늘이 환해졌어요!'),
    () => tr('Congrats on\nyour first star!', '축하해요,\n첫 별이에요!'),
  ],
  // 별이 있는 하늘에서 가끔
  stars: [
    () => tr('Tap a star to see\nwhat tastes like it.', '별을 누르면\n비슷한 술이 떠올라요'),
    () => tr('Isn’t the sky pretty?', '오늘 하늘\n참 예쁘죠?'),
    () => tr('Tap me\nfor bottle picks.', '저를 누르면\n추천 바틀이 나와요'),
    () => tr('I’m a star too,\njust a squishy one.', '저도 별이에요,\n조금 말랑한'),
    () => tr('Every star here\nis your memory.', '별마다 기억이\n담겨 있어요'),
    () => tr('Press and hold\nto move me.', '저를 꾹 눌러서\n옮겨도 돼요'),
    (a) => (a.picks.length ? null : tr('What flavors\ndo you like?', '어떤 맛을\n좋아하세요?')),
    (a) => (a.week ? invite(a.week) : null),
  ],
  grab: [() => tr('Whoa!', '우왓!'), () => tr('Huh?!', '어어?'), () => tr('Eek, you got me!', '앗, 깜짝이야!'), () => tr('Eep!', '꺅!'), () => tr('Waah!', '우와앗!')],
  ride: [
    () => tr('Where are we going?', '어디로 가요?'),
    () => tr('Floating along~', '둥실둥실~'),
    () => tr('This is fun!', '이거 재밌네요!'),
    () => tr('Gently, please.', '살살 부탁해요'),
    () => tr('I’m not heavy, am I?', '저 안 무겁죠?'),
  ],
} satisfies Record<string, Say[]>;
export type Topic = keyof typeof SAYS;
export const says = (topic: Topic, about: About) => SAYS[topic].map((f: Say) => f(about)).filter((t) => t !== null);

// 섞어 둔 주머니에서 한마디씩 꺼낸다 — 다 꺼낼 때까지 같은 말을 되풀이하지 않고, 새로 섞었을 때 방금 한 말이 바로 또 나오지도 않는다.
// 자리를 옮기거나 탐색 탭에 다녀와도 이어서 꺼내게 화면 밖에 둔다
let dice = Math.random;
const bags: Partial<Record<Topic, { left: number[]; last: number }>> = {};
export function shake(random = Math.random) { dice = random; (Object.keys(bags) as Topic[]).forEach((t) => delete bags[t]); } // 테스트에서 정해진 순서로 꺼내게
function pick(topic: Topic, about: About): string {
  const all: Say[] = SAYS[topic], bag = (bags[topic] ??= { left: [], last: -1 });
  for (;;) {
    if (!bag.left.length) {
      bag.left = all.map((_, i) => i);
      for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [bag.left[i], bag.left[j]] = [bag.left[j], bag.left[i]]; }
      if (bag.left[0] === bag.last) bag.left.push(bag.left.shift()!);
    }
    const at = bag.left.shift()!, text = all[at](about);
    if (text !== null) { bag.last = at; return text; }
  }
}

const between = (a: number, b: number) => Math.round(a + (b - a) * dice());
const rest = (a: number, b: number): Line => ({ text: null, ms: between(a, b) });

export const liked = (a: Pick<About, 'picks'>): string => (long(names(a)) ? tr('Lovely picks!\nI like them, too.', '좋은 취향이네요!\n저도 좋아해요') : tr(`So you like\n${names(a)}!`, `${names(a)}${josa(names(a), '을', '를')}\n좋아하는군요!`));
// 탐색 탭의 머리에서 하는 말. drunk 는 드신 술과 비슷한 술을 추천하는지, week 는 하늘에서 권한 이번 주의 술
export function intro(view: 'pick' | 'basic', { picks, drunk, week }: { picks: Taste[]; drunk?: boolean; week?: string | null }): string {
  if (view === 'basic') return tr('Good ones to start with,\nwhatever your taste.', '처음 마시기 좋은\n바틀을 모아 뒀어요!');
  if (week) return tr(`For ${mid(week)},\nI’d start with these!`, `${week}${josa(week, '이라면', '라면')}\n이런 바틀이 있어요!`);
  const all = names({ picks });
  if (drunk) return all ? tr('Picked from your bottles\nand the flavors you like!', '드신 술과 고르신 맛을 보고\n골라 봤어요!') : tr('Picked from the bottles\nyou’ve tasted!', '드신 술과 비슷한 술을\n골라 봤어요!');
  if (all) return long(all, 17) ? tr('Here are bottles\nfor your taste!', '고르신 맛에\n어울리는 바틀이에요!') : tr(`Bottles that go with\n${all}!`, `${all}에\n어울리는 바틀이에요!`);
  return tr('Tell me what you like,\nI’ll pick your bottles.', '좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요');
}

// still = 동작 줄이기. 말을 번갈아 바꾸지 않고 한마디만 한다
export function linesFor(part: Entry | Held, about: () => About, still = false): Script {
  const { empty, met } = about();
  const say = (topic: Topic, ms: number): Line => { const a = about(), text = pick(topic, a); return { text, ms, ...(a.week && text === invite(a.week) && { week: a.week.key }) }; };
  if (part === 'held') return { first: [{ ...say('grab', 950), act: 'yelp' }, rest(1300, 2100), say('ride', 1900)], next: null };
  const hello: Line[] = [
    { text: tr('Hi there!\nI’m your bottle guide.', '반가워요!\n저는 바틀 길잡이예요'), ms: 3000 },
    { text: tr('Tap me anytime\nto see bottle picks.', '추천 바틀은 저를 누르면\n언제든 볼 수 있어요'), ms: 4600 },
  ];
  if (empty && about().fresh) {
    const picked: Line = { text: tr('I’ve got bottles for you.\nTap me to see!', '어울리는 바틀을 골라 뒀어요\n저를 눌러 보세요!'), ms: 6500, act: 'hop' };
    if (still) return { first: [{ ...picked, ms: 0 }], next: null };
    const hi = part === 'back' ? [] : part === 'moved' ? [rest(700, 1100)] : met ? [say('greet', 2600)] : [{ ...hello[0], ms: 2600 }, { text: liked(about()), ms: 2600 }];
    return { first: [...hi, picked], next: () => say('offer', 6500) };
  }
  if (still && empty) return { first: [met ? say('chat', 0) : { ...hello[1], ms: 0 }], next: null };
  if (!empty) {
    // 별이 생긴 하늘에서는 별이 주인공이라, 오래 쉬었다가 가끔 한마디만 한다
    let quiet = true;
    const { week } = about(), ask: Line[] = week ? [{ text: invite(week), ms: 5200, week: week.key }] : []; // 인사한 뒤에 이번 주의 술을 한 번 권한다
    const first = part === 'moved' || part === 'back' ? [] : part === 'first' ? [say('first', 4200)] : part === 'home' ? [say('home', 4200)] : met ? [say('greet', week ? 2600 : 4200), ...ask] : hello;
    return { first, next: still ? null : () => { quiet = !quiet; return quiet ? say('stars', 4600) : rest(25000, 42000); } };
  }
  // 두 마디쯤 하고는 쉬고, 가끔 딸꾹한다
  let beat = 0, sorry = false;
  const next = (): Line => {
    if (sorry) { sorry = false; return say('oops', 2600); }
    const at = beat++ % 5;
    if (at === 2) { sorry = dice() < 0.6; return { ...say('hic', 1500), act: 'hic' }; }
    return at === 4 ? rest(3500, 7000) : say('chat', 6200);
  };
  return { first: part === 'moved' ? [rest(1500, 2200)] : part === 'home' ? [say('home', 4200)] : part === 'back' ? [] : met ? [say('greet', 3000)] : hello, next };
}
