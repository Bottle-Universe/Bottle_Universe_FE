import type { ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';

export function createRenderer(gl: ExpoWebGLRenderingContext) {
  // ── expo-gl 네이티브 컨텍스트 패치 ─────────────────────────────
  // 네이티브 expo-gl은 브라우저 전용 WebGL API 일부를 미구현.
  // Three.js r163+이 초기화 중 이를 접근하면 조용히 실패 → 흰화면·무로그.
  const glAny = gl as unknown as Record<string, unknown>;

  // gl.canvas — Three.js WebGLState.reset()이 gl.canvas.width/height를 읽음.
  // 네이티브에는 canvas 프로퍼티가 없으므로 drawingBuffer 크기를 반환하는 getter 추가.
  if (!glAny['canvas']) {
    Object.defineProperty(glAny, 'canvas', {
      configurable: true,
      get: () => ({ width: (gl as ExpoWebGLRenderingContext).drawingBufferWidth, height: (gl as ExpoWebGLRenderingContext).drawingBufferHeight }),
    });
  }

  // gl.getContextAttributes — Three.js 생성자가 alpha 여부를 읽음.
  // 없거나 null 반환 시 ".alpha" 접근에서 TypeError → 렌더러 생성 실패.
  if (typeof glAny['getContextAttributes'] !== 'function') {
    glAny['getContextAttributes'] = () => ({ alpha: true, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
  }

  // 캔버스 심 — Three.js가 필요로 하는 최소 인터페이스 제공.
  // updateStyle=false로 style 접근은 생략; getContext는 context 직접 전달로 불필요.
  const canvasShim = {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
    clientWidth: gl.drawingBufferWidth,
    clientHeight: gl.drawingBufferHeight,
  } as unknown as HTMLCanvasElement;

  // Three.js r163+은 `context instanceof WebGLRenderingContext`이면 WebGL1로 간주해 throw한다.
  // expo-gl 네이티브 컨텍스트는 클래스명이 WebGLRenderingContext이지만 실제로는 OpenGL ES 3.0(=WebGL2 상당)이다.
  // 따라서 렌더러 생성 순간에만 전역 WebGLRenderingContext를 가려 이 오탐 검사를 통과시킨다. (three는 WebGL2RenderingContext를 참조하지 않음)
  const glGlobal = globalThis as unknown as { WebGLRenderingContext?: unknown };
  const savedWGLRC = glGlobal.WebGLRenderingContext;
  glGlobal.WebGLRenderingContext = undefined;
  let ren: THREE.WebGLRenderer;
  try {
    ren = new THREE.WebGLRenderer({
      canvas: canvasShim,
      context: gl as unknown as WebGL2RenderingContext,
      alpha: true,
      antialias: false,
    });
  } finally {
    glGlobal.WebGLRenderingContext = savedWGLRC;
  }
  // updateStyle=false — 웹에서 three가 캔버스 CSS 크기를 물리 픽셀(DPR배)로 덮어써 반쪽/찌그러짐 나는 것 방지
  ren.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
  return ren;
}
