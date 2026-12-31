// 그리기만 흉내 내는 GL — 우주 화면(three)과 영상(recap/engine.ts)이 장면을 끝까지 돌릴 수 있을 만큼만 답한다. 상수는 이름을, 함수는 빈 객체를 돌려준다
import { useEffect } from 'react';
import { AppState } from './react-native.mjs';

export const used = {}; // 앱 상태(active · background)마다 GL 을 부른 횟수
export const contexts = { made: 0, gone: 0 };
export const frames = { ended: 0 }; // endFrameEXP 로 넘긴 장면의 수
export const __reset = () => { for (const k of Object.keys(used)) delete used[k]; contexts.made = contexts.gone = frames.ended = 0; };
const note = () => { used[AppState.currentState] = (used[AppState.currentState] ?? 0) + 1; };

let last = 100; // 마지막으로 매긴 프레임버퍼의 번호
const say = { VERSION: 'WebGL 2.0', SCISSOR_BOX: [0, 0, 1, 1], VIEWPORT: [0, 0, 1, 1] };
export const fakeGL = () => new Proxy({
  drawingBufferWidth: 1, drawingBufferHeight: 1, getParameter: (p) => say[p] ?? 16, getExtension: () => null, getShaderPrecisionFormat: () => ({ precision: 23 }),
  getProgramInfoLog: () => '', getShaderInfoLog: () => '', getShaderParameter: () => 1, getProgramParameter: (_program, what) => Number(what === 'LINK_STATUS'), checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
  contextId: 7, createFramebuffer: () => { note(); return { id: ++last }; }, endFrameEXP: () => { note(); frames.ended += 1; }, // 네이티브 모듈에 번호로 알려 준다
}, {
  get(own, k) {
    if (k in own || k === 'then') return own[k]; // then: await 가 이 객체를 Promise 로 여기지 않게 한다
    if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
    note();
    return () => ({});
  },
});
// 화면에 놓으면 GL 을 건넨다(우주 화면). 영상은 화면 없이 GL 만 받아서 만든다
export const GLView = Object.assign(function GLView({ onContextCreate }) { useEffect(() => { onContextCreate(fakeGL()); }, [onContextCreate]); return null; }, {
  createContextAsync: async () => { note(); contexts.made += 1; return fakeGL(); },
  destroyContextAsync: async () => { note(); contexts.gone += 1; return true; },
});
