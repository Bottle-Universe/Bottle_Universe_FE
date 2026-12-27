// BuVideo — WebGL 로 그린 장면에 글자를 얹어 MP4·PNG 로 저장하는 iOS 네이티브 모듈.
// Android·웹과 이 모듈이 없는 예전 개발 빌드에서는 null 이다. 쓰는 쪽은 null 이면 기능을 숨긴다.
import { requireOptionalNativeModule } from 'expo';

// 좌표와 크기는 결과물의 픽셀. y 는 글자의 세로 가운데.
export interface Txt {
  text: string; x: number; y: number; size: number;
  font: string; color: string; alpha: number; // color 는 '#' 없는 여섯 자리 · font 에 글꼴을 쉼표로 여럿 적으면 앞에서부터 그 글자가 있는 것을 쓴다
  align?: 'left' | 'center' | 'right'; tracking?: number;
  maxWidth?: number; // 넘치면 자르지 않고 들어갈 때까지 줄인다
  shadow?: number; // 글자 뒤 그림자의 진하기(기본 1, 0이면 없음)
  glow?: number; // 그림자 대신 글자와 같은 색으로 번지는 빛의 진하기(기본 0)
  flat?: number; lean?: number; // 바닥에 눕힌 글자 — 세로로 눌린 비율과, 위로 갈수록 왼쪽으로 기우는 정도. 이때 y 는 글자의 밑줄이다
}
export interface Pic { uri: string; x: number; y: number; w: number; h: number; alpha: number }

// 소리 파일의 한 대목을 꺼내 내는 소리. 시각과 길이는 초
export interface Note {
  at: number; // 영상에서 울리기 시작하는 때
  from: number; long: number; // 파일의 어디부터 · 영상에서 얼마 동안
  rate: number; // 빠르기. 높이도 함께 바뀐다
  gain: number; wet: number; pan: number; // 세기(음수면 뒤집힌 소리) · 그에 견주어 홀에 울리는 정도 · 왼쪽 -1 ~ 오른쪽 1
  low: number; high: number; // 이보다 낮은 · 높은 소리를 덜어 낸다(Hz). 0이면 그대로
  attack: number; release: number; // 처음에 커지는 시간 · 끝에서 작아지는 시간
}

export interface BuVideo {
  // 배경 음악을 섞어 둔다. 그다음 start 로 쓰는 영상부터 cancel 할 때까지 이 소리가 담긴다. hall: 파일에서 홀의 울림이 있는 자리와 길이 · seconds: 영상의 길이
  mix(uri: string, notes: Note[], hall: number[], seconds: number): Promise<void>;
  start(uri: string, width: number, height: number, fps: number, bitrate: number): void;
  // pixels: gl.readPixels 결과(RGBA, 아래쪽 행부터)
  append(pixels: Uint8Array, frame: number, texts: Txt[], pics: Pic[]): void;
  finish(): Promise<void>;
  cancel(): void;
  strip(from: string, to: string): Promise<void>; // 다 만든 영상에서 소리만 뺀 영상을 따로 쓴다. 장면은 그대로 옮겨 화질이 같다
  still(uri: string, pixels: Uint8Array, width: number, height: number, texts: Txt[], pics: Pic[]): void;
  measure(texts: string[], font: string): number[]; // 글자 크기 100 일 때의 폭
  // 그림 파일을 앞곱 RGBA(위쪽 행부터)로 읽고 글자를 얹은 뒤 [폭, 높이]를 준다. limit: 긴 변의 최대 px. 읽지 못하면 []
  picture(uri: string, texts: Txt[], pixels: Uint8Array, limit: number): number[];
  save(uri: string, video: boolean): Promise<void>; // 사진 앱에 추가. 거부되면 ERR_PHOTOS_DENIED
}

export default requireOptionalNativeModule<BuVideo>('BuVideo');
