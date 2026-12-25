// 내 우주 영상과 별 지도 만들기 — 모두 이 기기 안에서 끝난다. 기록도 결과물도 서버로 보내지 않는다.
import { AppState } from 'react-native';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { GLView } from 'expo-gl';
import Native from '../../modules/bu-video';
import type { TastedRecord } from '../data/bottles';
import { tr } from '../i18n';
import { makeOverlay, makePosters, POSTER } from './overlay';
import { RecapScene } from './scene';
import { toStars } from './stars';
import { H, timeline, W } from './timeline';

const FPS = 30, BITRATE = 12_000_000;
const CHART_MIN = 5; // 별자리 장면은 별이 이만큼은 있어야 비어 보이지 않는다

export interface Recap { video: string; posters: string[] } // 파일 uri. 술 이름을 숨기면 별 지도는 없다
export interface RecapOptions {
  records: TastedRecord[]; loved: string[]; names: boolean;
  onProgress: (ratio: number) => void;
}

const folder = () => new Directory(Paths.cache, 'recap');
export function clearRecap() { const d = folder(); if (d.exists) d.delete(); }

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let before: Promise<unknown> = Promise.resolve(); // 취소한 작업이 정리를 마친 뒤에 다음 작업을 시작한다

export function makeRecap(o: RecapOptions): { cancel: () => void; done: Promise<Recap | null> } {
  let stopped = false, left = false;
  // 앱이 배경으로 가면 GPU 와 인코더가 멈추고 쓰던 파일도 못 쓰게 된다. 돌아오면 처음부터 다시 만든다.
  const app = AppState.addEventListener('change', (s) => { if (s === 'background') left = true; });

  const run = async (native: NonNullable<typeof Native>): Promise<Recap | null> => {
    await before.catch(() => {});
    await wait(350); // 만드는 화면이 먼저 나타나게 한다
    if (stopped) return null;
    const [logo, shade, veil] = await Promise.all([require('../../assets/splash-icon.png'), require('../../assets/recap/shade.png'), require('../../assets/recap/veil.png')]
      .map(async (file) => (await Asset.fromModule(file).downloadAsync()).localUri ?? ''));
    const stars = toStars(o.records), count: Record<string, number> = {};
    stars.forEach((s) => { count[s.cat] = (count[s.cat] || 0) + 1; });
    const loved = o.names ? o.loved : [];
    const time = timeline({ chart: Math.max(...Object.values(count)) >= CHART_MIN, globe: stars.some((s) => s.globe), loved: loved.length > 0 });
    const gl = await GLView.createContextAsync();
    let scene: RecapScene | null = null;
    try {
      const view = scene = new RecapScene(gl, stars, loved, time);
      const options = { records: o.records, loved, names: o.names, art: { logo, shade, veil }, measure: native.measure };
      const overlay = makeOverlay(view, options), posters = o.names ? makePosters(view, options) : [];
      const frames = Math.round(time.end * FPS), total = frames + posters.length * 8;
      const pixels = new Uint8Array(W * H * 4);
      clearRecap();
      const place = new Directory(folder(), String(Date.now())); // 다시 만들었을 때 앞의 이미지가 캐시에서 나오지 않게 매번 새 자리에 쓴다
      place.create({ intermediates: true });
      const video = new File(place, `${tr('My Universe', '나의 우주')}.mp4`).uri;

      const film = async () => {
        native.start(video, W, H, FPS, BITRATE);
        for (let i = 0; i < frames; i++) {
          if (i % 4 === 0) { // 취소 버튼과 화면이 반응할 틈을 준다
            o.onProgress(i / total);
            await wait(0);
            if (stopped || left) return false;
          }
          view.render(i / FPS);
          view.read(pixels);
          const { texts, pics } = overlay(i / FPS);
          native.append(pixels, i, texts, pics);
        }
        await native.finish();
        return true;
      };
      let again = true; // 인코더가 잠깐 막힌 것이라면 한 번은 조용히 다시 해 본다
      for (;;) {
        while (AppState.currentState !== 'active' && !stopped) await wait(200);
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

      const saved: string[] = [];
      for (const [i, p] of posters.entries()) {
        o.onProgress((frames + i * 8) / total);
        await wait(0);
        if (stopped) return null;
        view.render(time.end - 0.4, { ...POSTER, only: p.only });
        view.read(pixels);
        const file = new File(place, `${tr('My Star Map', '나의 별 지도')}${posters.length > 1 ? ` ${i + 1}` : ''}.png`).uri;
        native.still(file, pixels, W, H, p.texts, p.pics);
        saved.push(file);
      }
      o.onProgress(1);
      return { video, posters: saved };
    } finally {
      native.cancel(); // 끝까지 쓴 영상에는 영향이 없다
      scene?.dispose();
      await GLView.destroyContextAsync(gl);
    }
  };

  const done = (Native ? run(Native) : Promise.reject(new Error('BuVideo is not available'))).finally(() => app.remove());
  before = done;
  return { cancel: () => { stopped = true; }, done };
}
