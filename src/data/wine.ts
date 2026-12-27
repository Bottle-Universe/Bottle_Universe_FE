// wine.ts — 와인의 계열(레드·화이트·스파클링)을 품종과 이름에 적힌 낱말로 정한다. 화면과 분리해 테스트한다.
// 소개 글의 낱말로 정하던 때는 글에 품종 이름이 나오지 않는 레드 와인 4만여 종이 화이트로 나왔다.
//
// 이름은 대개 "와이너리 빈티지 라벨 품종 (산지)" 꼴이다. 서버의 국가별 목록에는 품종 칸이 없어 이름만으로 맞혀야 하고,
// 유럽 와인은 이름에도 품종 없이 산지만 적힌 것이 많아("Marchesi di Barolo 2008 Riserva (Barolo)") 산지의 이름도 본다.
//
// 도감 데이터를 만드는 scripts/ 도 이 파일을 읽는다(Node 가 타입만 지우고 실행) — 다른 파일을 import 하지 않는다.
// 낱말을 고치면 node scripts/dogam-wine.js 로 도감 데이터의 계열도 다시 매긴다.
export type WineKind = 'red' | 'white' | 'rose' | 'spark';

// 로마자는 낱말 단위로 맞춘다. 한국어는 낱말의 앞부분만 같으면 되고("카베르네"소비뇽), 다른 낱말의 앞부분이기도 한 짧은 말은 $ 로 끝을 막는다
function words(roman: string, korean: string): RegExp {
  const any = (s: string) => s.trim().replace(/\s*\n\s*/g, '|');
  return new RegExp(`\\b(?:${any(roman)})\\b|(?:^|[^가-힣])(?:${any(korean).replace(/\$/g, '(?![가-힣])')})`);
}

const SPARK = words(`
sparkling|champagne|brut|bruto|cremant|sekt|spumante|frizzante|frisante|espumante|espumoso|mousseux|petillant|pet[- ]nat|bubbly|bubbles
metodo (?:classico|tradi[cz]ional\\w*)|methode (?:champenoise|traditionnelle)|traditional method|cap classique|pas dose|dosage|dosaggio zero|extra dry(?! sherry)|saten
prosecco|glera|cartizze|franciacorta|alta langa|lambrusco|brachetto|moscato d'asti|blanquette de limoux|blancs? de blancs? chardonnay|cordon (?:negro|rosado)
`, `
스파클링|샴페인|샹파뉴|크레망|브뤼$|브륏$|브룻$|브루트$|스푸만테|프리잔테|프로세코|발도비아데네|카르티체|프란치아코르타|람브루스코|브라케토|모스카토 다스티|까바$|카바$|블랑 드 블랑
`);
// 라벨에 쓰면 와이너리나 밭의 이름일 때가 있어 산지 칸에서만 본다
const SPARK_AREA = /^(?:asti|cava|trento)$/;
// 모스카토는 대개 탄산이 약하게 있어 스파클링에 넣는다. 말려서 만든 파시토나 드라이처럼 탄산이 없는 것이 분명하면 뺀다
const MOSCATO = words('moscato', '모스카토');
const STILL = words(`
passito|secco|dry|white|giallo|goldmuskateller|noto|pantelleria|sicilia|siciliane
`, `
파시토|세코|드라이|화이트|지알로|노토|판텔레리아|시칠리아
`);

const ROSE = words(`
rosado|rosato|rosat|vin gris|blush|rose of|white (?:zinfandel|merlot)|tavel|chiaretto|cerasuolo d'abruzzo|d'abruzzo cerasuolo|cabernet d'(?:anjou|saumur)|cabernet de saumur
`, `
로제$|로사토$|로사도$|타벨$|키아레토|화이트 ?진판델
`);

// 레드 품종으로 만든 화이트
const PALE = /\bwhite (?:pinot noir|cabernet franc|barbera|meritage|table wine|heart)\b|\b(?:blanco?|bianco) d[ei]\b|\bblanc pinot noir\b|화이트 ?(?:포트|피노 ?누아|메리티지)/;

const RED = words(`
cabernet|merlot|syrah|shiraz|pinot (?:noir|nero|meunier)|malbec|sangiovese|nebbiolo|tempranillo(?! blanco)|tinto fino|zinfandel|primitivo|grenache(?! blanc| gris)|garnacha(?! blanca)|g-s-m|gsm|claret|meritage|cheval blanc
gamay|valdiguie|barbera|dolcetto|corvina|rondinella|molinara|montepulciano|aglianico|nero d'avola|petite? (?:sirah|verdot)|durif|mourvedre|monastrell|mataro|carmenere|carignane?|carignano|carinena|mazuelo
tannat|mencia|touriga|tinta(?! negra)|blaufrankisch|lemberger|kekfrankos|frankovka|zweigelt|st\\. laurent|spatburgunder|blauburgunder|fruh?burgunder|blauburger|dornfelder|trollinger|portugieser|portuguiser|schwart?zriesling|pinotage|sagrantino|bonarda|charbono
nerello|frappato|negroamaro|lagrein|schiava|teroldego|marzemino|rebo|refosco|teran|raboso|pignolo|prugnolo|ciliegiolo|colorino|canaiolo|pugnitello|cesanese|piedirosso|casavecchia|sirica|gragnano|pallagrello nero
(?:nero|uva) di troia|susumaniello|bombino nero|malvasia nera|vermentino nero|gaglioppo|magliocco|perricone|cannonau|monica|bovale|tintilia|centesimino|uvalino|albarossa|freisa|grignolino|ruche|vespolina|groppello|aleatico|franconia
black muscat|muscat hamburg|rosenmuskateller|graciano|cinsault|counoise|negrette|mondeuse|trousseau(?! gris)|poulsard|duras|braucol|fer servadou|mansois|prunelard|abouriou|jacquez|marselan|grolleau|carcajolu|sciaccerellu|nielluciu|francisa
alicante|bobal|prieto picudo|trepat|rufete|vidadillo|parraleta|babosa negro|listan negro|maturana|forcalla|baga|castelao|trincadeira|alfrocheiro|jaen|sousao|souzao|vinhao|aragones|aragonez|alvarelhao|bastardo|ramisco|espadeiro
agiorgitiko|xinomavro|mavro\\w*|mandilaria|kotsifali|saperavi|mavrud|gamza|kadarka|plavac mali|babic|vranec|blatina|feteasca neagra|rara neagra|kalecik karasi|okuzgozu|bogazkere|papaskarasi|calkarasi|karasakiz|karalahna|kuntra|ekigaina
argaman|norton|chambourcin|baco noir|marquette|chelois|chancellor|st\\. vincent|mission(?! peninsula)|pais
`, `
카베르네|까베르네|메를로|메르로|멜롯|시라$|시라즈|쉬라|피노 ?누아(?! ?블랑)|피노 ?네로|말벡|템프라니요(?! ?블랑)|템프라뇨|그르나슈(?! ?블랑)|가르나차(?! ?블랑)|산지오베제|네비올로|진판델|프리미티보|바르베라|몬테풀치아노
카르메네르|까르메네르|피노타지|네그로아마로|네로 ?다볼라|알리아니코|돌체토|가메$|무르베드르|모나스트렐|타나$|멘시아|보나르다|카리냥|프티 ?베르도|메리티지|슈발 ?블랑|츠바이겔트|[토투]리가
`);
const RED_WORD = words('red(?! lab)|rosso|rouge|tinto|rood|rotwein|ruby', '레드$|로소$|로쏘$|루즈$|틴[토투]|크리안자|크리안사');

const WHITE = words(`
chardonnay|riesling|sauvignon(?! franc)|semillon|\\w*traminer|traminette|viognier|marsanne|roussanne|chenin|albarino|alvarinho|muscat\\w*|muscadel\\w*|muskat\\w*|moscat\\w*|moscadello|muscadine
pinot (?:grigio|gris|blanc|bianco|auxerrois)|auxerrois|weissburgunder|grauburgunder|gruner|veltliner|silvaner|sylvaner|muller-thurgau|rivaner|scheurebe|kerner|bacchus|rieslaner|siegerrebe|elbling|samling|welschriesling|\\w*rizling|ryzlink|grasevina|neuburger|rotgipfler|zierfandler|orangetraube|morillon
chasselas|edelzwicker|melon|colombard|picpoul|piquepoul|picapoll|rolle|clairette|mauzac|loin de l'oeil|ondenc|manseng|courbu|savagnin|jacquere|altesse|romorantin|sacy|aligote|gros plant|folle blanche|petit meslier|grenache (?:blanc|gris)|trousseau gris
verdejo|viura|macabeo|xarel-lo|paralleda|parellada|godello|treixadura|airen|malvar|palomino|pedro ximenez|sherry|verdil|premsal|hondarrabi zuri|albanello|verdosilla|mer?seguera|malvasia
arinto|loureiro|fernao pires|maria gomes|encruzado|antao vaz|siria|bical|avesso|codega|viosinho|gouveio|rabigato|cerc[ei]al|sercial|azal|trajadura|vital|jampal|verdelho|terrantez|bual|madeira|tinta negra
tokaji|tokay|furmint|harslevelu|irsai oliver|vermentino|vernaccia|garganega|turbiana|trebbiano|verdicchio|fiano|greco|falanghina|friulano|ribolla|rebula|arneis|cortese|grillo|catarratto|carricante|inzolia|insolia|ansonica|zibibbo|grecanico|pecorino|passerina|cococciola|coda di volpe|asprinio|roviello|caprettone|catalanesca
verdeca|mantonico|pigato|favorita|timorasso|nascetta|erbaluce|roscetto|nosiola|picolit|verduzzo|vitovska|durella|vespaiolo|manzoni|albana|pignoletto|grechetto|nuragus|nasco|torbato|tocai|sauvignonasse|biancu|biancolella|biancale
assyrti[ck]o|moschofilero|malagou[sz]ia|roditis|savatiano|robola|vilana|thrapsathiri|athiri|aidani|plyto|dafni|sideritis|rkatsiteli|mtsvane|kisi|chinuri|posip|debit|zlahtina|zilavka|zelen|feteasca(?! neagra)|tamaioasa|tamianka|tamjanika|misket|morava|narince|emir|yapincak|x[iy]nisteri|kangoun|marawi
torrontes|torontel|seyval|vidal|vignoles|cayuga|chardonel|symphony|madeleine|apple
white(?! lab)|blanc|blancs|blanca|blanco|bianco|bianca|branco|weiss|fino|amontillado|oloroso|manzanilla
`, `
샤르도네|샤도네이|소비뇽|쇼비뇽|리슬링|피노 ?그리|피노 ?블랑|게뷔르츠|비오니에|세미용|알바리뇨|알바리뉴|베르데호|그뤼너|토론테스|슈냉|뮈스카|머스캣|무스카트|모스카텔|모스카토|베르멘티노|비우라|베르디키오|트레비아노|그릴로|아르네이스|실바너|셰리|마데이라|토카이|마르산|루산|베르델[류료]
화이트$|블랑$|비앙코|블랑코|브랑쿠
`);

// 산지 — 레드와 화이트가 다 나는 곳은 더 많이 나는 쪽. 품종이나 색이 적혀 있으면 그것이 먼저다
const WHITE_AREA = words(`
chablis|sancerre|muscadet|pouilly-\\w+|vouvray|sauternes|barsac|cadillac(?! cotes)|saint-veran|meursault|montrachet|corton-charlemagne|macon|menetou-salon|vire-clesse|jurancon|saint-aubin|saint-romain|condrieu|entre-deux-mers|montagny|saumur(?!-champigny)|rully
savennieres|bonnezeaux|quincy|reuilly|pacherenc|monbazillac|quarts de chaume|saint-bris|auxey-duresses|pernand-vergelesses|bourgogne|soave|lugana|gavi|orvieto|frascati|vin santo|pantelleria|marsala|rosazzo
`, `
샤블리|상세르|소아베|푸이|소테른|바르삭|가비$|루가나|몽라셰|뫼르소|마콩|생 ?베랑|코르통 샤를마뉴|콩드리외|므느투|부브레|뮈스카데|생 ?토뱅|몽타니|비레 ?클레세|비뉴 ?베르[드데]
`);
const RED_AREA = words(`
porto?|barolo|barbaresco|brunello|montalcino|chianti|amarone|valpolicella|ripasso|bolgheri|maremma|morellino|montecucco|carmignano|montefalco|taurasi|etna|roero|gattinara|ghemme|boca|valtellina|bramaterra|lessona|dogliani|cerasuolo di vittoria|faro|bardolino|conero|piceno|monteregio|rioja|ribera del duero|toro
saint-emilion|medoc|margaux|pauillac|saint-estephe|saint-julien|pomerol|fronsac|bordeaux|cotes de bourg|blaye|castillon|graves|pessac-leognan|pecharmant|banyuls|madiran|cahors|montravel|bandol|marcillac
beaujolais|morgon|moulin-a-vent|fleurie|brouilly|julienas|chiroubles|regnie|saint-amour|chenas
beaune|nuits|chambertin|musigny|romanee|echezeaux|volnay|pommard|mercurey|givry|santenay|marsannay|fixin|morey-saint-denis|corton|vougeot|clos de la roche|clos saint-denis|coteaux bourguignons
hermitage|cornas|cote rotie|saint-joseph|gigondas|vacqueyras|chateauneuf-du-pape|cotes du rhone|chinon|bourgueil|saumur-champigny
`, `
포트$|바롤로|바르바레스코|키안티|끼안티|브루넬로|몬탈치노|아마로네|발폴리첼라|모렐리노|타우라시|볼게리|리오하|리베라 델 두에로|보르도|메독|생테밀리옹|포므롤|포이약|마고$|생테스테프|생줄리앙
보졸레|모르공|물랭 아 방|플뢰리|샹베르탱|로마네$|뮈지니|부조$|에셰조|볼네$|포마르$|뽀마르$|뉘 생|샤토뇌프|에르미타주|코트 ?로티|꼬뜨 ?로띠|코르나스|지공다스|카오르|마디랑|그레브$|프리오라[트토]
리제르바|레세르바
`);

const colorOf = (s: string): WineKind | null => (RED.test(s) ? 'red' : WHITE.test(s) ? 'white' : RED_WORD.test(s) ? 'red' : null);
const areaColor = (s: string): WineKind | null => (WHITE_AREA.test(s) ? 'white' : RED_AREA.test(s) ? 'red' : null);

function judge(variety: string, label: string, area: string): WineKind | null {
  const all = [variety, label, area];
  if (all.some((s) => SPARK.test(s)) || SPARK_AREA.test(area)) return 'spark';
  if (all.some((s) => /moscato rosa\b|모스카토 로사/.test(s))) return 'red'; // 이름은 분홍이지만 짙은 붉은색의 디저트 와인
  if (all.some((s) => MOSCATO.test(s)) && !all.some((s) => STILL.test(s))) return 'spark';
  if (all.some((s) => ROSE.test(s))) return 'rose';
  const last = /\b(red|white)$/.exec(label); // 라벨이 색으로 끝나면 그 색이다("Sauvignon Blanc-Carmenère White")
  if (last) return last[1] as WineKind;
  if (PALE.test(label)) return 'white';
  return colorOf(variety) ?? colorOf(label) ?? colorOf(area) ?? areaColor(variety) ?? areaColor(area) ?? areaColor(label);
}

// 악센트를 떼면 rosé(로제)와 rose(장미)가 같아지므로 먼저 rosado 로 바꾼다. "Granits Rosés"(붉은 화강암) 같은 복수형은 로제가 아니다
const plain = (s: string) => s.normalize('NFC').toLowerCase().replace(/ros[éè](?!s)/g, ' rosado ')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/ı/g, 'i').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

// 빈티지 앞의 와이너리 이름을 떼고 라벨과 끝 괄호의 산지로 나눈다 — 와이너리 이름의 색(Red Newt)이나 품종과 이름이 같은 산지(Cariñena)에 끌리지 않게
function split(name: string): [string, string] {
  const tail = /\b(?:(?:19|20)\d\d|NV)\b\s*(.*\S)/.exec(name)?.[1] ?? name;
  const m = /^(.*)\(((?:[^()]|\([^()]*\))*)\)\s*$/.exec(tail);
  return m ? [m[1], m[2]] : [tail, ''];
}

// 품종·이름·지역에 적힌 낱말로 알 수 없으면 null
export function wineKind(variety: string, name: string, region = ''): WineKind | null {
  const place = plain(region);
  if (SPARK.test(place) || /^(?:cava|trento)$/.test(place)) return 'spark'; // 스파클링만 나는 지역 — 이름에는 "로제"나 품종만 적혀 있기도 하다
  const full = name.replace(/\s+/g, ' ').trim(); // 긴 공백이 남아 있으면 아래 정규식이 느려진다
  const [label, area] = split(full);
  return judge(plain(variety), plain(label), plain(area)) ?? judge('', plain(full), '') ?? judge('', '', place);
}

// 앱의 계열로 — 로제 계열은 아직 없어 맛이 가까운 화이트에 넣는다
export type WineCluster = 'red' | 'white' | 'spark';
export function wineCluster(variety: string, name: string, region = ''): WineCluster | null {
  const kind = wineKind(variety, name, region);
  return kind === 'rose' ? 'white' : kind;
}

// 품종도 이름도 모를 때 소개 글로 — 웹에서 찾은 와인에는 품종 칸이 없고 소개 글은 대개 한국어다.
// 종류가 적혀 있으면 그대로 따르고, 없으면 색·맛·품종을 적은 낱말을 세어 많은 쪽으로. 같으면 산지로 정하고, 그래도 모르면 화이트.
// 도감의 영어 소개 글로 재면 92%가 맞는다
const NOTE_SPARK = words(`
sparkl(?:er|ing)|bubbl(?:es?|y)|effervescen(?:t|ce)|perlage|mousse|fizz(?:y|iness)?|froth(?:y|iness)?|champagne|prosecco|brut
`, '스파클링|샴페인|샹파뉴|[까카]바(?![르예레])|프로세코|크레망|발포');
const NO_BUBBLES = /(?:탄산|기포|거품)\S{0,3} ?없|발포(?:하|되)지 않/g;
const NOTE_RED = new RegExp(words(`
reds?(?! (?:apple|grapefruit|pepper|bell|rose))|tannins?|tannic|cassis|cherr(?:y|ies)|plums?|\\w*berr(?:y|ies)|currants?|leather|tobacco|chocolate|espresso|mocha|coffee|cola|licorice|cedar
cabernet|merlot|syrah|shiraz|pinot noir|sangiovese|nebbiolo|zinfandel|malbec|tempranillo
`, `
레드|붉은|검붉은|검은|타닌|탄닌|체리|자두|베리|딸기|(?:블랙|라즈|블루) ?(?:체리|베리|커런트)|카시스|까시스|가죽|담배|시가|초콜릿|초콜렛|커피|감초|삼나무
카베르네|까베르네|메를로|시라|쉬라|피노 ?누아|산지오베제|네비올로|말벡|템프라니요|그르나슈|가르나차|무르베드르|모나스트렐|카리냥|카르메네르|까르메네르|진판델|프리미티보|바르베라|몬테풀치아노|네로 ?다볼라|알리아니코|돌체토|가메|멘시아|피노타지|[토투]리가
`).source, 'g');
const NOTE_WHITE = new RegExp(words(`
whites?(?! pepper)|citrus|lemons?|limes?|grapefruit|peach(?:es)?|pears?|apples?|apricots?|pineapples?|melons?|tropical|honey\\w*|nectarines?|mango|tangerine|blossoms?
chardonnay|riesling|sauvignon blanc|pinot gri\\w+
`, `
화이트|흰(?! 후추)|하얀|시트러스|감귤|레몬|라임|자몽|복숭아|사과(?!나무)|청사과|풋사과|살구|파인애플|멜론|패션 ?프루트|열대|꿀|망고
샤르도네|샤도네이|리슬링|[소쇼]비뇽 ?블랑|피노 ?그리|비오니에|세미용|알바리[뇨뉴]|베르데호|그뤼너|토론테스|슈냉|뮈스카|모스카텔|게뷔르츠|베르멘티노|셰리
`).source, 'g');
export function wineByNote(text: string): WineCluster {
  const s = plain(text).replace(NO_BUBBLES, ' ');
  if (NOTE_SPARK.test(s)) return 'spark';
  const red = /레드 ?와인/.test(s);
  if (red !== /화이트 ?와인|로제(?![르타])/.test(s)) return red ? 'red' : 'white'; // "약한 기포가 있는 화이트 와인"도 있어 기포보다 먼저
  if (/기포|거품|버블|탄산/.test(s)) return 'spark';
  const count = (re: RegExp) => s.match(re)?.length ?? 0, more = count(NOTE_RED) - count(NOTE_WHITE);
  return more > 0 || (!more && areaColor(s) === 'red') ? 'red' : 'white';
}
