// BuVideo — WebGL 로 그린 장면을 MP4 와 이미지로 저장하는 네이티브 모듈(iOS · Android). 글자는 글꼴이 있는 네이티브에서 그림으로 그려 준다.
// 웹과 이 모듈이 없는 예전 개발 빌드에서는 null 이다. 쓰는 쪽은 null 이면 기능을 숨긴다.
import { requireOptionalNativeModule } from 'expo';

// 그림 위에 얹는 글자 한 줄. x, y 는 글자의 한가운데(px), color 는 '#' 없는 여섯 자리
export interface Txt { text: string; x: number; y: number; size: number; font: string; color: string }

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
  // 배경 음악을 섞어 둔다. 그다음 start 로 쓰는 영상부터 cancel 할 때까지 이 소리가 담긴다. 섞어 둔 것이 없으면 소리 없는 영상이 된다. hall: 파일에서 홀의 울림이 있는 자리와 길이 · seconds: 영상의 길이
  mix(uri: string, notes: Note[], hall: number[], seconds: number): Promise<void>;
  start(uri: string, context: number, canvas: number, width: number, height: number, fps: number, bitrate: number): void; // context, canvas: 장면을 그리는 expo-gl 컨텍스트와, 다 그린 장면이 놓이는 프레임버퍼의 번호
  // 지금까지 그린 것(endFrameEXP 까지)을 frame 번째 장면으로 찍는다. still 을 주면 이미지(JPEG)로도 남긴다. 앞 장면이 영상에 담기면 끝난다 — 그때마다 다음 장면을 그리면 GPU 와 인코더가 쉬지 않으면서 장면이 쌓이지도 않는다
  shoot(frame: number, still: string | null): Promise<void>;
  finish(): Promise<void>;
  cancel(): void;
  strip(from: string, to: string): Promise<void>; // 다 만든 영상에서 소리만 뺀 영상을 따로 쓴다. 장면은 그대로 옮겨 화질이 같다
  measure(texts: string[], font: string): number[]; // 글자 크기 100 일 때의 폭. font 에 글꼴을 쉼표로 여럿 적으면 앞에서부터 그 글자가 있는 것을 쓴다
  // 글자 한 줄을 그림으로 — 한 점에 두 바이트씩(글자, 그 둘레에 두른 테두리), 위쪽 행부터 pixels 에 담는다. tracking: 글자 사이 · stroke: 테두리의 굵기(px)
  // [폭, 높이, 왼쪽, 밑줄] — 뒤의 둘은 그림의 왼쪽 위에서 첫 글자가 놓이는 점까지. 그리지 못하면 []
  glyph(text: string, font: string, size: number, tracking: number, stroke: number, pixels: Uint8Array): number[];
  // 그림 파일을 앞곱 RGBA(위쪽 행부터)로 읽고 글자를 얹은 뒤 [폭, 높이]를 준다. limit: 긴 변의 최대 px. 읽지 못하면 []
  picture(uri: string, texts: Txt[], pixels: Uint8Array, limit: number): number[];
  save(uri: string): Promise<void>; // 영상(.mp4)이나 이미지를 사진 앱에 추가. 거부되면 ERR_PHOTOS_DENIED
  share?(uri: string): Promise<void>; // Android 에만 있다. 공유 창을 연다 — react-native 의 Share 는 Android 에서 파일을 보내지 못한다
}

export default requireOptionalNativeModule<BuVideo>('BuVideo');
