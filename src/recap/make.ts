// 내 우주 영상과 이미지 만들기 — 모두 이 기기 안에서 끝난다. 결과물은 서버로 보내지 않고, 카드에 담을 상품 사진만 상품 번호로 찾아 내려받는다.
import { AppState } from 'react-native';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { GLView } from 'expo-gl';
import Native from '../../modules/bu-video';
import { getProduct } from '../catalog/api';
import type { TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';
import { tr } from '../i18n';
import { ratings } from '../reviews/mine';
import { dress } from './cast';
import { makeOverlay } from './overlay';
import { palateOf } from './palate';
import { makePoster } from './poster';
import { RecapScene } from './scene';
import { HALL, makeScore } from './score';
import { catsOf, planOf, toStars } from './stars';
import { H, PACE, timeline, W } from './timeline';

const FPS = 30, BITRATE = 12_000_000;

export interface Recap { video: string; image: string | null } // 파일 uri. 이미지는 술 이름으로 채우므로, 이름을 숨기면 없다
export interface RecapOptions {
  records: TastedRecord[]; likes?: Likes; names: boolean;
  nickname: string | null; // 제목 '○○의 우주'에 쓴다. 이메일이나 소셜 계정의 이름은 넣지 않는다
  onProgress: (ratio: number) => void;
}

const folder = () => new Directory(Paths.cache, 'recap');
export function clearRecap() { try { const d = folder(); if (d.exists) d.delete(); } catch { /* 캐시라 남아도 되고, 다음에 다시 지운다 */ } }

// 소리를 끄고 저장하거나 공유할 때 쓰는 영상 — 공유할 때 보이는 이름이 같도록 폴더만 다르게 둔다
export async function silence(video: string): Promise<string> {
  const to = video.replace(/[^/]+$/, 'silent/$&');
  new Directory(to.replace(/\/[^/]+$/, '')).create({ intermediates: true, idempotent: true });
  await Native!.strip(video, to);
  return to;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// GPU 는 앱이 앞에 있을 때만 쓴다 — iOS 는 배경에서 그리는 앱을 끝내 버린다. expo-gl 은 쓰던 컨텍스트만 멈춰 주고, 배경에서 새로 만드는 것은 막지 않는다
const front = async () => { while (AppState.currentState !== 'active') await wait(200); };
const local = async (file: number) => (await Asset.fromModule(file).downloadAsync()).localUri ?? '';

// 상품 사진을 내려받는다. 없거나 늦으면 null — 영상 만들기가 네트워크를 오래 기다리지 않는다
const fetchPhoto = (into: Directory) => async (id: string): Promise<string | null> => {
  const get = async () => {
    const url = (await getProduct(id)).imageUrl;
    return url?.startsWith('https://') ? (await File.downloadFileAsync(url, new File(into, `${id.replace(/\W/g, '_')}.img`), { idempotent: true })).uri : null;
  };
  let late: ReturnType<typeof setTimeout>;
  return Promise.race([get(), new Promise<null>((r) => { late = setTimeout(() => r(null), 4000); })]).finally(() => clearTimeout(late));
};
let before: Promise<unknown> = Promise.resolve(); // 취소한 작업이 정리를 마친 뒤에 다음 작업을 시작한다

export function makeRecap(o: RecapOptions): { cancel: () => void; done: Promise<Recap | null> } {
  let stopped = false, left = false;
  // 앱이 배경으로 가면 GPU 와 인코더가 멈추고 쓰던 파일도 못 쓰게 된다. 돌아오면 처음부터 다시 만든다.
  const app = AppState.addEventListener('change', (s) => { if (s === 'background') left = true; });

  const run = async (native: NonNullable<typeof Native>): Promise<Recap | null> => {
    await before.catch(() => {});
    await wait(350); // 만드는 화면이 먼저 나타나게 한다
    if (stopped) return null;
    clearRecap();
    const place = new Directory(folder(), String(Date.now())); // 다시 만들었을 때 앞의 이미지가 캐시에서 나오지 않게 매번 새 자리에 쓴다
    place.create({ intermediates: true });
    const [logo, icon, sea, sound, whisky, clear, red, white, spark, beer, sake] = await Promise.all([
      require('../../assets/splash-icon.png'), require('../../assets/recap/icon.png'), require('../../assets/recap/sea.jpg'), require('../../assets/recap/sound.m4a'),
      require('../../assets/recap/bottles/whisky.png'), require('../../assets/recap/bottles/clear.png'), require('../../assets/recap/bottles/red.png'), require('../../assets/recap/bottles/white.png'),
      require('../../assets/recap/bottles/spark.png'), require('../../assets/recap/bottles/beer.png'), require('../../assets/recap/bottles/sake.png'),
    ].map(local));
    const stars = toStars(o.records, o.likes, ratings()), palate = palateOf(o.records, o.likes, ratings()), sides = palate?.sides ?? null;
    // 병의 라벨에 이름이 보이므로, 이름을 숨기면 카드도 만들지 않는다
    const deck = o.names ? await dress(stars, catsOf(stars), sides, { photo: fetchPhoto(place), art: { whisky, clear, red, white, spark, beer, sake }, picture: native.picture, measure: native.measure }) : { cards: [], main: 0 };
    await front(); // 사진을 받는 동안 앱을 나갔을 수 있다
    if (stopped) return null;
    const time = timeline(planOf(stars, sides, deck.main));
    const gl = await GLView.createContextAsync();
    let scene: RecapScene | null = null;
    try {
      const view = scene = new RecapScene(gl, stars, time, sides, deck);
      const options = { turn: palate?.turn ?? null, names: o.names, nickname: o.nickname, art: { logo, icon }, measure: native.measure }, overlay = makeOverlay(view, options);
      await native.mix(sound, makeScore(view, overlay.names), HALL, time.film);
      const frames = Math.round(time.film * FPS), total = frames + (o.names ? 8 : 0);
      const pixels = new Uint8Array(W * H * 4);
      const video = new File(place, `${tr('My Universe', '나의 우주')}.mp4`).uri;

      const film = async () => {
        native.start(video, W, H, FPS, BITRATE);
        for (let i = 0; i < frames; i++) {
          if (i % 4 === 0) { // 취소 버튼과 화면이 반응할 틈을 준다
            o.onProgress(i / total);
            await wait(0);
            if (stopped || left) return false;
          }
          const t = i / FPS / PACE;
          view.render(t);
          view.read(pixels);
          const { texts, pics } = overlay.draw(t);
          native.append(pixels, i, texts, pics);
        }
        await native.finish();
        return true;
      };
      let again = true; // 인코더가 잠깐 막힌 것이라면 한 번은 조용히 다시 해 본다
      for (;;) {
        await front();
        if (stopped) return null;
        left = false;
        try {
          if (await film()) break;
        } catch (e) {
          await wait(100); // 배경으로 나가서 실패했는지, 앱 상태 알림이 도착하기를 기다린다
          if (left || AppState.currentState !== 'active') continue;
          if (!again) throw e;
          again = false;
        }
      }

      let image: string | null = null;
      if (o.names) {
        o.onProgress(frames / total);
        await wait(0);
        await front();
        if (stopped) return null;
        const [w, h] = native.picture(sea, [], pixels, H);
        if (w) view.backdrop(pixels, w, h);
        view.render(time.end, true);
        view.read(pixels);
        image = new File(place, `${tr('My Universe', '나의 우주')}.png`).uri;
        const { texts, pics } = makePoster(view, options);
        native.still(image, pixels, W, H, texts, pics);
      }
      o.onProgress(1);
      return stopped ? null : { video, image };
    } finally {
      native.cancel(); // 끝까지 쓴 영상에는 영향이 없다
      await front(); // 치울 때도 GPU 를 쓴다
      scene?.dispose();
      await GLView.destroyContextAsync(gl);
    }
  };

  const done = (async () => {
    let made: Recap | null = null;
    try {
      if (!Native) throw new Error('BuVideo is not available');
      return made = await run(Native);
    } finally {
      app.remove();
      if (!made) clearRecap(); // 취소하거나 실패하면 만들던 파일을 바로 지운다
    }
  })();
  before = done;
  return { cancel: () => { stopped = true; }, done };
}
