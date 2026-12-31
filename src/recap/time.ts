// 영상의 크기와 시간 — 한 박은 0.72초. 장면도 소리도 이 박에 맞춰 바뀐다.
export const W = 1080, H = 1920, FPS = 30, BEAT = 0.72;
export const B = (beats: number) => beats * BEAT; // 박 → 초

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a)); // a 에서 b 까지 온 정도(0–1)
// 움직임의 결 — 부드럽게 · 빠르게 나와 천천히 멈춤 · 천천히 떠나 천천히 멈춤 · 그 사이(멀리 옮겨 갈 때) · 살짝 지나쳤다가 제자리로
export const smooth = (k: number) => k * k * (3 - 2 * k);
export const out = (k: number) => 1 - (1 - k) ** 4;
export const inout = (k: number) => (k < 0.5 ? 8 * k ** 4 : 1 - 8 * (1 - k) ** 4);
export const glide = (k: number) => (smooth(k) + inout(k)) / 2;
export const back = (k: number) => 1 + 2.1 * (k - 1) ** 3 + 1.1 * (k - 1) ** 2;
export const pulse = (t: number, from = 0) => { const b = (t - from) / BEAT; return b < 0 ? 0 : Math.exp(-(b - Math.floor(b)) * 3.4); }; // 박마다 1에서 잦아든다
export const throb = (t: number) => { const b = t / BEAT, k = b - Math.floor(b); return 1.5 * smooth(Math.min(1, k * 5)) * Math.exp(-k * 2.6); }; // 박마다 부드럽게 부풀었다 잦아든다 — 숨 쉬는 빛에
// 쫀득한 움직임 — 용수철처럼 살짝 지나쳤다가 돌아와 멈춘다(0→1). t: 시작하고 지난 시간(초)
export const spring = (t: number, stiff: number, bounce: number) => (t <= 0 ? 0 : 1 - Math.exp(-stiff * t) * (Math.cos(stiff * bounce * t) + Math.sin(stiff * bounce * t) / bounce)); // bounce: 클수록 많이 지나친다(1이면 4%쯤)
