// 내 우주 영상 만들기 — 모두 이 기기 안에서 끝난다. 결과물은 서버로 보내지 않고, 영상에 담을 상품 사진만 상품 번호로 찾아 내려받는다.
// 처음부터 끝까지 한 번에 그려 한 영상으로 쓴다. GPU 가 그린 장면을 그대로 인코더에 넘기므로(bu-video 의 shoot) 픽셀을 읽어 오지 않는다. 장면마다 대표 이미지도 남긴다.
import { AppState } from 'react-native';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import * as Font from 'expo-font';
import { GLView } from 'expo-gl';
import Native from '../../modules/bu-video';
import { knownPhoto, photoOf } from '../catalog/photos';
import type { TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';
import { tr } from '../i18n';
import { ratings } from '../reviews/mine';
import { coverOf, READ } from './covers';
import { Engine } from './engine';
import { filmOf, nameOf } from './film';
import { palateOf } from './palate';
import { GROUNDS, LOOKS } from './palette';
import type { SceneId, Story } from './scenes';
import { HALL, makeScore } from './score';
import { daysOf, toStars } from './stars';
import type { Star } from './stars';
import { FPS, H, W } from './time';

const BITRATE = 12_000_000;
const CROWD = 24, ASKED = 28; // 주인공 뒤에 흩어 놓을 사진의 수 · 쓰지 못하는 사진도 있어 조금 더 받아 본다
const PATIENCE = 4000; // 사진을 기다리는 시간(ms). 늦으면 없는 대로 만든다
const SETUP = 0.08; // 그리기 전에 글꼴과 사진을 챙기는 일이 차지하는 비율

export interface Still { id: SceneId; title: string; uri: string; from: number } // 장면을 남긴 이미지 한 장. from: 영상을 보다 이미지로 바꾸면 이 이미지가 나오기 시작하는 때(초)
export interface Recap { film: string; long: number; stills: Still[] } // film: 영상의 uri · long: 길이(초)
export interface Cast { records: TastedRecord[]; likes?: Likes; heroes: string[] } // 영상에 담을 기록. heroes: 주인공으로 앞세울 술의 id, 보여 줄 차례대로
export interface RecapOptions extends Cast {
  nickname: string | null; // 제목 '○○의 우주'에 쓴다. 이메일이나 소셜 계정의 이름은 넣지 않는다
  onProgress: (ratio: number) => void; // 얼마나 되었는지(0–1)
}
export interface Job { cancel: () => void; done: Promise<Recap | null> } // done: 그만두면 null

const folder = () => new Directory(Paths.cache, 'recap'), album = () => new Directory(folder(), 'photos');
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// GPU 는 앱이 앞에 있을 때만 쓴다 — iOS 는 배경에서 그리는 앱을 끝내 버린다. expo-gl 은 쓰던 컨텍스트만 멈춰 주고, 배경에서 새로 만드는 것은 막지 않는다
const front = async () => { while (AppState.currentState !== 'active') await wait(200); };
const local = async (file: number) => (await Asset.fromModule(file).downloadAsync()).localUri ?? '';

// ── 미리 챙기는 것들 ── 시트를 열 때부터 받아 두어, '영상 만들기'를 누른 다음에는 그리기만 한다
const photos = new Map<string, Promise<string | null>>(); // 술마다 받아 둔 사진 파일의 uri. 받지 못한 것은 남기지 않아, 만들 때 다시 받아 본다
function photo(id: string): Promise<string | null> {
  const had = photos.get(id); if (had) return had;
  const load = async () => {
    const url = await photoOf(id); if (!url?.startsWith('https://') || photos.get(id) !== got) return null; // 주소를 묻는 사이에 화면을 닫았으면 받지 않는다
    album().create({ intermediates: true, idempotent: true });
    return (await File.downloadFileAsync(url, new File(album(), `${id.replace(/\W/g, '_')}.img`), { idempotent: true })).uri;
  };
  const got: Promise<string | null> = load().catch(() => null).then((uri) => { if (!uri && photos.get(id) === got) photos.delete(id); return uri; });
  photos.set(id, got);
  return got;
}
// 사진이 필요한 술 — 날짜별로 보여 줄 술과 주인공(lead), 그 뒤에 흩어 놓을 것(rest). 뒤의 것은 이미 아는 사진, 좋아요한 술, 최근의 술 차례로 고른다
function posing(stars: Star[], heroes: string[]) {
  const at = new Map(stars.map((s, i) => [s.id, i])), main = heroes.flatMap((id) => at.get(id) ?? []), lead = [...new Set([...daysOf(stars), ...main])], known = (i: number) => Number(!!knownPhoto(stars[i].id));
  return { main, lead, rest: stars.map((_, i) => i).filter((i) => !lead.includes(i)).sort((a, b) => known(b) - known(a) || Number(stars[b].loved) - Number(stars[a].loved) || b - a).slice(0, ASKED) };
}
// 넓은 제목 글꼴(scripts/make-wide-font.py)은 영상에서만 쓰므로 앱을 켤 때가 아니라 여기서 읽는다
const props = () => Promise.all([Promise.all([
  require('../../assets/splash-icon.png'), require('../../assets/recap/sound.m4a'),
  require('../../assets/recap/bottles/whisky.png'), require('../../assets/recap/bottles/clear.png'), require('../../assets/recap/bottles/red.png'), require('../../assets/recap/bottles/white.png'),
  require('../../assets/recap/bottles/spark.png'), require('../../assets/recap/bottles/beer.png'), require('../../assets/recap/bottles/sake.png'),
].map(local)), Font.loadAsync({
  'BUWideLatin-SemiBold': require('../../assets/fonts/BUWideLatin-SemiBold.ttf'), 'BUWideLatin-ExtraBold': require('../../assets/fonts/BUWideLatin-ExtraBold.ttf'), 'BUWideLatin-Black': require('../../assets/fonts/BUWideLatin-Black.ttf'),
  'BUWideHangul-SemiBold': require('../../assets/fonts/BUWideHangul-SemiBold.ttf'), 'BUWideHangul-ExtraBold': require('../../assets/fonts/BUWideHangul-ExtraBold.ttf'), 'BUWideHangul-Black': require('../../assets/fonts/BUWideHangul-Black.ttf'),
})]);
let opened = 0; // 화면을 열고 닫을 때마다 는다
export function prepare({ records, likes, heroes }: Cast) {
  if (!records.length) return;
  const stars = toStars(records, likes), { lead, rest } = posing(stars, heroes), get = (i: number) => photo(stars[i].id), mine = opened;
  props().catch(() => {}); Promise.all(lead.map(get)).then(() => { if (mine === opened) rest.forEach(get); }); // 꼭 있어야 하는 것부터. 그사이 화면을 닫았으면 나머지는 받지 않는다
}

export function clearRecap() { opened += 1; photos.clear(); try { const d = folder(); if (d.exists) d.delete(); } catch { /* 캐시라 남아도 되고, 다음에 다시 지운다 */ } }

// 만들어 둔 파일이 그대로 있는지 — 캐시라, 앱을 나가 있는 동안 저장 공간이 모자라면 iOS 가 지우기도 한다
export const intact = ({ film, stills }: Recap): boolean => [film, ...stills.map((s) => s.uri)].every((uri) => new File(uri).exists);

// 소리를 끄고 저장하거나 공유할 때 쓰는 영상 — 공유할 때 보이는 이름이 같도록 폴더만 다르게 둔다
export async function silence(film: string): Promise<string> {
  const to = film.replace(/[^/]+$/, 'silent/$&');
  new Directory(to.replace(/\/[^/]+$/, '')).create({ intermediates: true, idempotent: true });
  await Native!.strip(film, to);
  return to;
}

// ── 만들기 ──
let before: Promise<unknown> = Promise.resolve(); // 그만둔 작업이 정리를 마친 뒤에 다음 작업을 시작한다
let shelf: Directory | null = null; // 다 만든 영상과 이미지가 있는 자리

export function makeRecap(o: RecapOptions): Job {
  let stopped = false, away = false, halt = () => {}, most = 0;
  const halted = new Promise<null>((r) => { halt = () => r(null); });
  const soon = <T,>(p: Promise<T>, until: number): Promise<T | null> => { let late: ReturnType<typeof setTimeout>; return Promise.race([p, halted, new Promise<null>((r) => { late = setTimeout(() => r(null), until - Date.now()); })]).finally(() => clearTimeout(late)); }; // 늦거나 그만두면 null
  const tell = (ratio: number) => { most = Math.max(most, ratio); o.onProgress(most); }; // 앱을 나갔다 와서 다시 만드는 동안에도 뒤로 가지 않는다
  // 앱이 배경으로 가면 인코더가 멈추고 쓰던 파일도 못 쓰게 된다. 돌아오면 처음부터 다시 만든다
  const app = AppState.addEventListener('change', (s) => { if (s === 'background') away = true; });

  const run = async (native: NonNullable<typeof Native>): Promise<Recap | null> => {
    await before.catch(() => {});
    if (stopped) return null;
    const ready = props(); ready.catch(() => {});
    await wait(250); // 만드는 화면이 먼저 나타나게 한다
    const [[logo, sound, whisky, clear, red, white, spark, beer, sake]] = await ready;
    await front();
    if (stopped) return null;
    if (shelf) try { shelf.delete(); } catch { /* 이미 지웠다 */ } // 다시 만들면 앞의 것은 쓰지 않는다
    const place = shelf = new Directory(folder(), String(Date.now())), to = new File(place, `${tr('My Universe', '나의 우주')}.mp4`).uri; // 앞의 것이 캐시에서 나오지 않게 매번 새 자리에 쓴다
    place.create({ intermediates: true });

    const stars = toStars(o.records, o.likes), { main, lead, rest } = posing(stars, o.heroes);
    const story: Story = { stars, heroes: main, crowd: [], palate: palateOf(o.records, o.likes, ratings()), nickname: o.nickname, measure: native.measure };
    const gl = await GLView.createContextAsync(), pixels = new Uint8Array(READ * READ * 4); // pixels: 그림 파일을 읽어 오는 자리
    let engine: Engine | null = null, made: Recap | null = null;
    try {
      const [lw, lh] = native.picture(logo, [], pixels, 512), draw = engine = new Engine(gl, native.glyph, { px: pixels, w: lw, h: lh });
      // 술 한 병의 표지를 GPU 에 올린다. turn: 차례 — 바탕색과 기울기를 번갈아 쓴다 · real: 진짜 사진이 있을 때만
      const until = Date.now() + PATIENCE, art = { whisky, clear, red, white, spark, beer, sake };
      const cover = async (i: number, size: number, turn: number, real = false) => {
        const uri = await soon(photo(stars[i].id), until);
        await front();
        const shot = stopped ? null : coverOf(stars[i], uri, size, turn % 2 ? 0.09 : -0.09, pixels, { art, picture: native.picture, measure: native.measure }, real);
        if (shot) draw.cover(i, shot, size, GROUNDS[turn % GROUNDS.length]);
        return !!shot;
      };
      const asked = Promise.all(lead.map((i) => photo(stars[i].id))).then(() => { if (!stopped) rest.forEach((i) => photo(stars[i].id)); }); asked.catch(() => {});
      for (const [k, i] of lead.entries()) { tell((SETUP / 2) * (k / lead.length)); await cover(i, lead.length < 3 || main.length === 1 ? 720 : 480, main.includes(i) ? main.indexOf(i) : main.length + k); }
      for (const [k, i] of rest.entries()) if (!stopped && story.crowd.length < CROWD) { tell(SETUP * (0.5 + 0.5 * (k / rest.length))); if (await cover(i, 320, story.crowd.length, true)) story.crowd.push(i); }
      if (stopped) return null;

      const film = filmOf(story), frames = Math.round(film.long * FPS), shown = film.scenes.flatMap(({ id, at, stills = [] }) => stills.map((t, n) => ({ id, title: `${nameOf(id)}${stills.length > 1 ? ` ${n + 1}` : ''}`, at: at + t, from: at + (n ? (stills[n - 1] + t) / 2 : 0) })));
      const stills = shown.map(({ id, title, from }): Still => ({ id, title, uri: new File(place, `${title}.jpg`).uri, from })), snaps = new Map(shown.map((s, i) => [Math.round(s.at * FPS), stills[i].uri])); // snaps: 이미지로 남길 장면
      let mixed: Promise<void> | null = null; const mix = () => (mixed ??= native.mix(sound, makeScore(film.scenes, stars), HALL, film.long).catch((e) => { mixed = null; throw e; }));
      mix().catch(() => {}); // 카드를 그리는 동안 다른 줄에서 섞는다
      draw.face(film.face, LOOKS.card);
      const shoot = async () => { // 처음부터 끝까지 찍는다. 그만두었거나 앱을 나갔으면 false
        await mix();
        if (stopped || away) return false;
        native.start(to, gl.contextId, draw.canvas, W, H, FPS, BITRATE);
        for (let i = 0; i < frames; i++) {
          const t = i / FPS, land = film.chart(t);
          if (land) draw.chart(land);
          if (i % FPS === 0) draw.forget();
          draw.frame(film.frame(t), t); gl.endFrameEXP();
          await native.shoot(i, snaps.get(i) ?? null);
          if (stopped || away) return false;
          if (i % 15 === 0) tell(SETUP + (1 - SETUP) * (i / frames));
        }
        await native.finish();
        return true;
      };
      for (let again = true; ;) { // again: 인코더가 잠깐 막힌 것이라면 한 번은 조용히 다시 해 본다
        await front();
        if (stopped) return null;
        away = false;
        try {
          if (!(await shoot())) continue;
          if (stopped) return null;
          tell(1);
          return made = { film: to, long: frames / FPS, stills };
        } catch (e) {
          await wait(100); // 배경으로 나가서 실패했는지, 앱 상태 알림이 도착하기를 기다린다
          if (away || AppState.currentState !== 'active') continue;
          if (!again) throw e;
          again = false;
        }
      }
    } finally {
      await front(); // 치울 때도 GPU 를 쓴다
      native.cancel(); // 끝까지 쓴 영상에는 영향이 없다
      engine?.dispose();
      await GLView.destroyContextAsync(gl);
      if (!made) try { place.delete(); } catch { /* 화면을 닫으면서 이미 지웠다 */ }
    }
  };

  const done = (async () => {
    try {
      if (!Native) throw new Error('BuVideo is not available');
      return await run(Native);
    } finally { app.remove(); }
  })();
  before = done;
  return { cancel: () => { stopped = true; halt(); }, done };
}
