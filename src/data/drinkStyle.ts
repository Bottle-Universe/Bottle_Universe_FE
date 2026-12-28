// drinkStyle.ts — 술의 스타일(버번, 피트, 리슬링, 인디아 페일 에일…). 이름과 세부 종류에 적힌 낱말로 정한다.
// 향미 점수가 없는 술은 같은 스타일의 평균 점수로 견준다(scores.ts). 분명히 적혀 있을 때만 정하고, 짐작할 길이 없으면 null.
//
// 도감의 계열(cl)은 소개 글로 짐작한 값이라 쓰지 않는다 — 위스키는 절반이 틀린다(메이커스 마크가 리큐어, 조니워커 블랙이 피트).
// 점수표를 만드는 scripts/build-scores.js 도 이 파일을 읽는다(Node 가 타입만 지우고 실행) — 다른 파일을 import 하지 않는다.
// 낱말을 고치면 점수표도 다시 만든다. 스타일의 평균 점수가 그 표에 들어 있다.
type Rules = [style: string, words: RegExp][]; // 앞의 규칙이 먼저다

const RULES: Record<string, Rules> = {
  // 싱글몰트는 이름에 적힌 피트·셰리가 먼저, 없으면 성격이 뚜렷한 증류소로 안다
  whisky: [
    ['', /(?:\b(?:rum|gin|cognac|brandy)\b|genever|vodka|tequila|mezcal|calvados|liqueur|럼$|보드카|데킬라|테킬라|메스칼|코냑|칼바도스|브랜디|리큐어)(?!(?: wood)?[ -]*(?:cask|finish|barrel|wood|캐스크|피니시|배럴))/i],
    ['bourbon', /(?:bourbon|버번)(?![ -]*(?:cask|finish|barrel|wood|matur|캐스크|피니시|배럴))|tennessee|\brye\b|american|테네시|라이 위스키|아메리칸/i],
    ['peat', /peat(?!less)|smok|피트|스모/i],
    ['sherry', /sherry|oloroso|\bpx\b|port (?:cask|wood|pipe|finish)|셰리|올로로소/i],
    ['peat', /ardbeg|laphroaig|lagavulin|talisker|bowmore|caol ila|kilchoman|octomore|port (?:charlotte|askaig|ellen)|longrow|ledaig|ardmore|highland park/i],
    ['sherry', /macallan|glendronach|glenfarclas|aberlour|balvenie|dalmore|glenallachie|tamdhu|edradour|mortlach|glenrothes|bunnahabhain|glengoyne|kavalan/i],
    ['light', /glenfiddich|glenlivet|glenmorangie|aberfeldy|auchentoshan|glenkinchie|dalwhinnie|cardhu|singleton|arran|deanston|speyburn|glen (?:grant|moray|elgin)|tomintoul|cragganmore|bladnoch|balblair|ancnoc|old pulteney|clynelish|tomatin|tullibardine|glencadam|linkwood|scapa/i],
    ['irish', /irish|아이리시/i], ['japanese', /japanese|재패니즈/i], ['grain', /grain|그레인/i], ['blend', /blended|블렌디드/i],
  ],
  // 달콤하거나 도수를 높인 와인이 먼저 — 색이 같아도 식사에 곁들이는 와인과는 다르다. 품종 대신 산지를 적는 와인은 그 산지로 안다
  wine: [
    ['port', /\bport\b|포트$/i], ['sherry', /sherry|xim[eé]nez|셰리/i],
    ['sweet', /asz[uú]|tokaj|eiswein|ice ?wine|sauternes|late harvest|moscato|madeira|아이스 ?(?:바인|와인)|모스카토/i],
    ['rose', /\bros(?:e\b|é)|rosad?o\b|rosato|로제/i],
    ['spark', /sparkling|champagne|prosecco|glera|\bcava\b|cr[eé]mant|franciacorta|스파클링|샴페인|프로세코|글레라/i],
    ['sauvignon blanc', /sauvignon blanc|sancerre|bordeaux-style white|소비뇽 블랑|보르도 스타일 화이트/i], ['chardonnay', /chardonnay|chablis|샤르도네/i], ['riesling', /riesling|리슬링/i],
    ['pinot gris', /pinot (?:gris|grigio)|피노 ?그리/i], ['gruner', /gr[uü]ner|그뤼너/i], ['gewurztraminer', /gew[uü]rz|게뷔르츠/i], ['viognier', /viognier|비오니에/i], ['chenin', /chenin|슈냉/i],
    ['portuguese white', /portuguese white|포르투갈 화이트/i], ['white blend', /white blend|apothic white|화이트 블렌드/i],
    ['cabernet franc', /cabernet franc|카베르네 프랑/i], ['cabernet', /cabernet|bordeaux-style red|meritage|opus one|카베르네|보르도 스타일 레드|메리티지/i],
    ['petite sirah', /petite? (?:sirah|syrah)|프티트? 시라/i], ['syrah', /syrah|shiraz|시라|쉬라즈/i], ['merlot', /merlot|메를로/i], ['malbec', /malbec|말벡/i],
    ['pinot noir', /pinot (?:noir|nero)|피노 누아/i], ['nebbiolo', /nebbiolo|barolo|barbaresco|네비올로/i], ['sangiovese', /sangiovese|brunello|chianti|산지오베제/i],
    ['tempranillo', /tempranillo|템프라니요/i], ['zinfandel', /zinfandel|primitivo|진판델|프리미티보/i], ['gamay', /gamay|beaujolais|가메/i], ['pinotage', /pinotage|피노타지/i],
    ['grenache', /grenache|garnacha|rh[oô]ne-style red|그르나슈|가르나차|론 스타일 레드/i], ['portuguese red', /portuguese red|touriga|포르투갈 레드/i], ['red blend', /red blend|apothic (?:red|crush)|19 crimes|레드 블렌드/i],
  ],
  // 세부 종류를 적는 법이 여럿이다 — "Belgian Strong Pale Ale", "Strong Ale - Belgian Pale", "벨지안 Strong 페일 에일"(서버). 같은 페일 에일이라도 벨기에와 영국 것은 홉이 순하다
  beer: [
    ['sour', /lambic|lindemans|gueuze|kriek|\bsour|wild ale|gose\b|berliner|flanders|람빅|괴즈|사워|와일드 에일|고제|베를리너|플랜더스/i],
    ['smoked', /rauch|smoke|라우흐|스모크/i],
    ['imperial', /imperial (?:stout|porter)|(?:stout|porter) - (?:american |russian )?imperial|rasputin|bourbon county|breakfast stout|\bkbs\b|임페리얼 (?:스타우트|포터)|(?:스타우트|포터) - (?:\S+ )?임페리얼/i],
    ['stout', /stout|porter|스타우트|포터/i],
    ['dubbel', /dubbel|quadrupel|\bquad\b|(?:strong|belgian) dark|chimay|두벨|쿼드|벨지안 (?:스트롱 )?(?:dark|다크)/i],
    ['golden', /belgian (?:strong )?(?:pale|blond)|(?:pale|blonde?) ale - belgian|tripel|duvel|delirium|chouffe|saison|트리펠|세종|벨지안 (?:strong |스트롱 )?(?:페일|블론드)|(?:페일|블론드) 에일 - 벨지안/i],
    ['bitter', /english pale ale|pale ale - english|\bbitter\b|\besb\b|잉글리시 페일 에일|페일 에일 - 잉글리시|비터/i],
    ['ipa', /\bip[al]\b|india pale|pale ale|인디아 페일|페일 에일/i],
    ['wit', /\bwit\b|witbier|white ale|hoegaarden|weissbier|wei[sz]en|비트비어|밀맥주|바이스비어|바이젠/i],
    ['dark', /dunkel|schwarz|vienna|m[aä]rzen|bock|(?:european )?dark lager|european dark|amber|둔켈|슈바르츠|비엔나|메르첸|앰버|(?:도펠|마이|아이스)복|복 - |저먼 복|(?:dark|다크) 라거|유러피안 다크/i],
    ['lager', /lager|pils|helles|k[oö]lsch|라거|필스|헬레스|쾰쉬/i],
  ],
  // 사케는 도감에 등급이 적혀 있지 않아 대개 정할 수 없다
  sake: [['ginjo', /ginjo|吟醸|긴조/i], ['junmai', /junmai|純米|준마이/i]],
};

export interface Styled { cat: string; n: string; ne?: string | null; sub?: string | null }
export const styleOf = ({ cat, n, ne, sub }: Styled): string | null => {
  const read = (text: string) => RULES[cat]?.find(([, words]) => words.test(text))?.[0], kind = sub ?? '';
  // 맥주는 세부 종류만으로 정해진다. 먼저 그것만 보고, 모르겠으면 이름까지 본다 — 양조장이나 재료 이름에 속지 않게(러시안 리버의 IPA, 브렉퍼스트 브라운 에일)
  return ((cat === 'beer' ? read(kind) : undefined) ?? read(`${kind} / ${n} / ${ne ?? ''}`.replace(/[ /]+$/, ''))) || null;
};

// 개성이 강해 좋아하는 사람에게만 권하는 맥주 — 홉이 강한 맥주, 신 맥주
export type Bold = 'hop' | 'sour';
export const boldOf = (style: string | null): Bold | null => (style === 'ipa' ? 'hop' : style === 'sour' ? 'sour' : null);
