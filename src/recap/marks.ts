// 영상에 놓는 것들 — scenes.ts 는 시각마다 이 목록만 만들고, 그리는 일은 engine.ts 가 한다. 그래서 GPU 없이도 글자의 자리와 겹침을 시험할 수 있다.
// 자리와 크기는 영상의 px(1080×1920), 왼쪽 위가 0이다.
import type { RGB } from './palette';
import { mix, out, seg, W } from './time';

// ── 글꼴 ── 넓은 제목 글꼴(assets/fonts/BUWide)과 본문. 쉼표로 이은 글꼴은 앞에서부터 그 글자가 있는 것을 쓴다
const wide = (weight: string, kanji: string) => `BUWideLatin-${weight},BUWideHangul-${weight},HiraginoSans-${kanji}`;
export const SEMI = wide('SemiBold', 'W6'), BOLD = wide('ExtraBold', 'W7'), HEAVY = wide('Black', 'W7'), BODY = 'Pretendard-SemiBold', FINE = 'Pretendard-Regular';

export interface Word {
  kind: 'word'; text: string; font: string;
  px: number; tracking: number; // 글자를 한 번만 그려 두고 옮겨 쓴다 — 그려 둘 크기, 글자 사이(px)
  x: number; y: number; scale: number; // 첫 글자가 놓이는 점(밑줄 위) · 그려 둔 글자를 몇 배로 보일지
  size: number; wide: number; // 화면에 보이는 글자 크기와 폭
  color: string; alpha: number; turn?: boolean; // turn: 오른쪽으로 90° 눕힌다
  quiet: number; // 뒤로 지나가는 빛을 넓고 부드럽게 낮추는 정도(0–1). 글자를 따라 도려내면 그 경계가 선처럼 보인다
}
export interface Photo { kind: 'photo'; star: number; x: number; y: number; size: number; alpha: number; zoom?: number; round?: boolean } // x, y: 가운데 · round: 동그랗게 자르고 그 자리의 빛을 비운다
export interface Shape { kind: 'shape'; x: number; y: number; w: number; h: number; r: number; line: number; color: string; alpha: number } // x, y: 가운데 · r: 모서리 · line: 테두리만 그릴 때의 굵기(0이면 채운다)
export interface Logo { kind: 'logo'; x: number; y: number; size: number; alpha: number; turn?: boolean }
export interface Dot { x: number; y: number; big: number; small: number; color: RGB; white: number; alpha: number } // big, small: 번지는 빛과 가운데 별의 반지름 · white: 갓 켜져 하얗게 빛나는 정도
export interface Link { x0: number; y0: number; x1: number; y1: number; color: RGB; alpha: number }
export interface Lights { kind: 'lights'; dots: Dot[]; links: Link[] }
export interface Slab { kind: 'card'; y: number; turn: [number, number, number]; scale: number; sheen: number; lit: number } // 입체로 도는 카드 — 가운데 높이, 세 축으로 돈 각, 지나가는 빛의 자리, 아직 빛 덩어리인 정도(1이면 빛뿐)
export type Mark = Word | Photo | Shape | Logo | Lights | Slab;

// a초에 떠올라 b초에 스러지는 정도 — 진하기와, 제자리에서 처진 만큼(px)
export const show = (t: number, a: number, b = 1e9, rise = 44) => { const q = seg(t, b - 0.26, b); return { alpha: Math.min(seg(t, a, a + 0.22), 1 - q), dy: (1 - out(seg(t, a, a + 0.62))) * rise - q * q * 26 }; };

export type Measure = (texts: string[], font: string) => number[]; // 글자 크기 100 일 때의 폭
export interface Run { text: string; font?: string; k?: number } // k: 줄의 크기에 견준 배율
export interface Style {
  ink: string; font?: string; alpha?: number; quiet?: number;
  dy?: number; scale?: number; // 움직이는 동안 어긋난 만큼 · 제자리에서 커지고 작아지는 배율
  align?: 'left' | 'center' | 'right'; ls?: number; // ls: 글자 사이(글자 크기에 견준 비율)
  px?: number; // 크기가 바뀌는 글자를 그려 둘 크기
  float?: boolean; // 움직이는 것에 딸린 글자 — 자리를 px 에 맞추지 않는다
}
const TIGHT = -0.012; // 글자 사이(글자 크기에 견준 비율)
export const DROP = 0.355; // 글자의 세로 가운데에서 밑줄까지(글자 크기에 견준 비율)

export type Pen = ReturnType<typeof pen>;
export function pen(measure: Measure) {
  const known = new Map<string, number>(); // 폭은 크기에 비례하므로 한 번만 잰다
  const unit = (text: string, font: string) => { const key = `${font}\n${text}`; if (!known.has(key)) known.set(key, measure([text], font)[0] / 100); return known.get(key)!; };
  const width = (text: string, size: number, font = BOLD, ls = font === BODY || font === FINE ? 0 : TIGHT) => size * (unit(text, font) + ([...text].length - 1) * ls);
  const fit = (text: string, size: number, max: number, font = BOLD, ls?: number) => Math.min(size, max / width(text, 1, font, ls)); // max 안에 들어가는 크기
  // 한 줄. x 는 줄의 가운데(왼쪽·오른쪽으로 맞추면 그 끝), y 는 글자의 세로 가운데. 크기가 멈춘 글자는 또렷하도록 자리를 px 에 맞춘다
  const line = (runs: string | Run[], x: number, y: number, size: number, { ink, font = BOLD, alpha = 1, quiet = 0, dy = 0, scale = 1, align = 'center', ls = font === BODY || font === FINE ? 0 : TIGHT, px = size, float = false }: Style): Word[] => {
    if (alpha <= 0.003 || scale <= 0) return [];
    const list = (typeof runs === 'string' ? [{ text: runs }] : runs).map((r: Run) => ({ font, k: 1, ...r })), gap = size * ls, wides = list.map((r) => unit(r.text, r.font) * size * r.k + [...r.text].length * gap), all = wides.reduce((a, b) => a + b, 0) - gap;
    const snap = px === size && !float ? Math.round : Number, base = snap(y + size * DROP); let at = snap(align === 'center' ? x - all / 2 : align === 'right' ? x - all : x);
    return list.flatMap(({ text, font: f, k }, i): Word[] => {
      const from = at; at += wides[i];
      return text.trim() ? [{ kind: 'word', text, font: f, px: px * k, tracking: px * ls, x: x + (from - x) * scale, y: y + (base - y) * scale + dy, scale: (size * scale) / px, size: size * k * scale, wide: (wides[i] - gap) * scale, color: ink, alpha, quiet }] : [];
    });
  };
  // 한 줄에 들어갈 때까지 min 까지 줄이고, 그래도 길면 두 줄로 나눈다(자르지 않는다)
  const wrap = (text: string, size: number, min: number, max: number, font = BOLD): { lines: string[]; size: number } => {
    const one = fit(text, size, max, font); if (one >= min) return { lines: [text], size: one };
    const words = text.split(' '); let best = [text];
    for (let i = 1; i < words.length; i++) { const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')], long = (l: string[]) => Math.max(...l.map((s) => width(s, 1, font))); if (long(pair) < long(best)) best = pair; }
    return { lines: best, size: Math.min(best.length > 1 ? min : size, ...best.map((s) => fit(s, size, max, font))) };
  };
  // 서비스 이름표 — 늘 맨 아래에. 빛이 지나가도 읽히도록 그 둘레가 넓게 어두워진다(film.ts foot). big: 영상의 처음과 끝에 화면 가운데로 올라와 커진 정도(0–1)
  const label = (ink: string, big = 0): Mark[] => {
    const size = 34, logo = 62, gap = 8, long = width(NAME, size, SEMI), all = logo + gap + long, x = Math.round(W / 2 - all / 2 - 4);
    if (!big) return [{ kind: 'logo', x: x + logo / 2, y: LABEL - 2, size: logo, alpha: 1 }, ...line(NAME, x + logo + gap, LABEL, size, { ink, font: SEMI, align: 'left' })];
    // 로고는 이름의 위와 왼쪽 사이를 오간다. 내려올 때 왼쪽으로 먼저 비켜나 이름을 가리지 않는다. 자리와 크기는 그때의 글자 크기를 1로 본 값
    const top = fit(NAME, 120, 930, SEMI), now = mix(size, top, big), cx = mix(x + logo + gap + long / 2, W / 2, big), cy = mix(LABEL, BRAND.name, big), beside = 1 - big;
    return [{ kind: 'logo', x: cx - ((gap + (logo + long) / 2) / size) * (1 - big * big) * now, y: cy + mix((BRAND.logo - BRAND.name) / top, -2 / size, beside) * now, size: mix(BRAND.size / top, logo / size, beside) * now, alpha: 1 }, ...line(NAME, cx, cy, now, { ink, font: SEMI, px: top })];
  };
  return { width, fit, line, wrap, label };
}
export const NAME = 'Bottle Universe', LABEL = 1792, BRAND = { logo: 800, size: 640, name: 1230 }; // 서비스 이름과 그 이름표의 높이 · 커졌을 때 로고와 이름의 높이, 로고의 크기
