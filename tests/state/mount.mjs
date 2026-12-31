// 화면을 실제 BUProvider 와 함께 띄워 보는 도우미 — 글자 모으기, 접근성 이름·글자로 버튼 누르기.
import assert from 'node:assert/strict';
import React, { act } from 'react';

class FakeNode {}
class FakeElement extends FakeNode {}
Object.assign(globalThis, { Node: FakeNode, Element: FakeElement, HTMLElement: FakeElement, HTMLIFrameElement: class extends FakeElement {} });
function makeEl(tag, doc) {
  const el = Object.assign(new FakeElement(), {
    nodeType: 1, tagName: tag.toUpperCase(), nodeName: tag.toUpperCase(), childNodes: [], children: [], style: {}, ownerDocument: doc, _text: '',
    appendChild(c) { c.parentNode?.removeChild(c); this._text = ''; this.childNodes.push(c); c.parentNode = this; return c; }, // 이미 있던 것이면 자리를 옮긴다
    removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; },
    insertBefore(c, ref) { c.parentNode?.removeChild(c); this._text = ''; const i = this.childNodes.indexOf(ref); this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, c); c.parentNode = this; return c; },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {}, focus() {}, blur() {},
  });
  Object.defineProperty(el, 'textContent', { get() { return this._text; }, set(v) { this.childNodes = []; this._text = v == null ? '' : String(v); } });
  return el;
}
const doc = { nodeType: 9, activeElement: null, addEventListener() {}, removeEventListener() {} };
Object.assign(doc, {
  documentElement: makeEl('html', doc), body: makeEl('body', doc),
  createElement: (t) => makeEl(t, doc), createElementNS: (_ns, t) => makeEl(t, doc),
  createTextNode: (t) => ({ nodeType: 3, nodeValue: String(t), ownerDocument: doc }),
  createComment: (t) => ({ nodeType: 8, nodeValue: String(t), ownerDocument: doc }),
});
Object.assign(globalThis, { window: globalThis, document: doc, IS_REACT_ACT_ENVIRONMENT: true });

const { createRoot } = await import('react-dom/client');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');

let root = null, box = null;
export const settle = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

// Screens 를 앱처럼 함께 띄우고, 스토어를 꺼내 볼 수 있는 함수를 돌려준다
export async function mount(...Screens) {
  let store = null;
  const Host = () => { store = useBU(); return Screens.map((S, i) => React.createElement(S, { key: i })); };
  box = doc.createElement('div');
  root = createRoot(box);
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Host))); });
  await settle();
  return () => store;
}
export async function unmount() {
  if (root) await act(async () => { root.unmount(); });
  root = box = null;
}

const read = (n) => (!n ? '' : n.nodeType === 3 ? n.nodeValue : [n._text, ...(n.childNodes ?? []).map(read)].filter(Boolean).join(' '));
export const text = () => read(box).replace(/\u2060/g, ''); // 줄바꿈만 막는 보이지 않는 글자는 뺀다

const words = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(words).join('') : v?.props ? words(v.props.children) : '');
// ok 에 맞는 컴포넌트의 props 를 놓인 차례대로. 맞은 것의 안쪽은 더 보지 않는다. live 면 다른 것에 가려 거둬 둔 곳은 건너뛴다
function* hits(ok, live = false, f = box[Object.keys(box).find((k) => k.startsWith('__reactContainer$'))].stateNode.current) {
  for (; f; f = f.sibling) {
    if (live && f.memoizedProps?.accessibilityElementsHidden) continue;
    if (f.memoizedProps && ok(f.memoizedProps)) yield f.memoizedProps;
    else yield* hits(ok, live, f.child);
  }
}
export const findProps = (ok) => hits(ok).next().value ?? null; // 첫 번째 것(없으면 null)
export const allProps = (ok) => [...hits(ok)];
export const seen = (ok) => hits(ok, true).next().value ?? null; // 첫 번째 것. 다른 것에 가려져 있는 것은 치지 않는다
// 접근성 이름이나 버튼 글자가 name 인 것을 찾는다(없으면 null). 가려져 있는 것은 치지 않는다
export const button = (name) => hits((p) => p.onPress && !p.disabled && [p.accessibilityLabel, p.label, words(p.children)].includes(name), true).next().value ?? null;
export async function press(name) {
  const hit = button(name);
  assert.ok(hit, `버튼 없음: ${name}\n화면: ${text()}`);
  await act(async () => { hit.onPress(); });
  await settle();
}
// 접근성 이름이 name 인 입력칸에 쓴다
export async function type(name, value) {
  const hit = findProps((p) => p.onChangeText && p.accessibilityLabel === name);
  assert.ok(hit, `입력칸 없음: ${name}\n화면: ${text()}`);
  await act(async () => { hit.onChangeText(value); });
  await settle();
}
