// guideStars.ts — 길잡이 별(추천)의 배치와 그리기. 내가 마신 별은 채워진 빛, 추천은 속 빈 별과 점선으로만 그린다.
// 추천의 실제 향미 좌표는 대부분 서로 겹쳐서, 고른 별 둘레의 정해진 자리에 펼친다(가까운 맛일수록 별 곁에).
// 자리는 화면 픽셀로 정하고 매 프레임 카메라에 맞춰 다시 놓으므로, 하늘을 돌려도 별 둘레를 벗어나지 않는다.
import * as THREE from 'three';

export interface GuideItem { id: string; text: string; color: string; near: number }
// anchor = 고른 별의 id. items 가 비었으면 추천을 찾는 중
export interface GuideRequest { anchor: string; items: GuideItem[]; selected: string | null }

type XY = [number, number];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// 별 둘레의 자리(도, 시계 방향) — 왼쪽·위·오른쪽. 아래쪽은 별 이름과 카드가 쓴다
const AROUND = [[-62], [-142, -38], [-165, -94, -22]];
const NUDGE = [0, -13, 13, -25, 25, -36, 36];
const GAP = 44; // 다른 별과 띄울 최소 거리(px)
const TOP = 216; // 화면 위쪽 제목·주종 칩과 별 이름이 겹치지 않는 높이(px)

// at = 고른 별의 화면 위치, others = 이미 떠 있는 별들. 돌려주는 값은 at 기준 px(오른쪽·아래가 +)
export function layoutGuides(near: number[], view: { w: number; h: number }, at: XY, others: XY[]): XY[] {
  const unit = Math.min(view.w, 440, view.h * 0.5) / 300;
  const slots = AROUND[Math.min(near.length, 3) - 1] ?? [];
  const taken = others.slice();
  return near.slice(0, 3).map((n, i) => {
    const reach = (122 - 38 * clamp01(n)) * unit;
    let best: XY = at, room = -1;
    for (const turn of NUDGE) {
      const a = (slots[i] + turn) * Math.PI / 180, side = Math.cos(a), above = Math.abs(side) < 0.3; // 바로 위에 놓는 별인지
      // 위쪽이 좁아 눌린 별은 그만큼 옆으로 벌려 고른 별에 붙지 않게 한다
      const dy = Math.max(Math.min(above ? -GAP : 0, TOP - at[1]), Math.sin(a) * reach);
      const dx = above ? side * reach : Math.sign(side) * Math.sqrt(reach * reach - dy * dy);
      const p: XY = [Math.max(26, Math.min(view.w - 26, at[0] + dx)), at[1] + dy];
      const gap = Math.min(Infinity, ...taken.map((o) => Math.hypot(o[0] - p[0], o[1] - p[1])));
      if (gap > room) { best = p; room = gap; }
      if (gap >= GAP) break;
    }
    taken.push(best);
    return [best[0] - at[0], best[1] - at[1]];
  });
}

const APPEAR = 950, LINE = 700, FOLD = 420; // ms
const lineDelay = (i: number) => 250 + 170 * i;
const starDelay = (i: number) => 420 + 170 * i;
const RING = 6.2, RING_ON = 8, GLOW = 27, GLOW_ON = 42; // px

interface Star { item: GuideItem; at: XY; ring: THREE.Sprite; glow: THREE.Sprite; pos: THREE.Vector3; show: number }
interface Trail { dots: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>; steps: number[] }
interface Set3 { anchor: string; origin: THREE.Vector3; stars: Star[]; trails: Trail[]; halo: THREE.Sprite; born: number; folded: number | null; selected: string | null; w: number }

interface Textures { dot: THREE.Texture; glow: THREE.Texture; ring: THREE.Texture }
export interface GuideLabel { id: string; text: string; x: number; y: number; o: number; on: boolean }

export class GuideLayer {
  private sets: Set3[] = [];
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private scene: THREE.Scene;
  private tex: Textures;
  private px: number; // 화면 1pt 의 실제 픽셀 수(점 크기용)
  busy = false; // 펼치거나 접는 중 — 이때는 화면을 60fps로 그린다

  constructor(scene: THREE.Scene, tex: Textures, px: number) { this.scene = scene; this.tex = tex; this.px = px; }

  private get live(): Set3 | null { const s = this.sets[this.sets.length - 1]; return s && s.folded == null ? s : null; }
  get anchor(): string | null { return this.live?.anchor ?? null; }
  // 접히는 중인 묶음까지 — 이름표와 밝기가 다 접힌 뒤에 원래대로 돌아오게
  get shown(): string { return this.sets[this.sets.length - 1]?.anchor ?? ''; }
  // 그 묶음이 펼쳐진 정도(0~1)
  get open(): number { return this.sets[this.sets.length - 1]?.w ?? 0; }
  isAnchor(id: string): boolean { return this.sets.some((s) => s.anchor === id); }
  // 다른 별을 얼마나 가라앉힐지(0~1). 접히는 묶음에서 새 묶음으로 넘어갈 때 깜빡이지 않게 큰 쪽을 쓴다
  get weight(): number { return this.sets.reduce((m, s) => Math.max(m, s.w), 0); }
  same(req: GuideRequest): boolean {
    const s = this.live;
    return !!s && s.anchor === req.anchor && s.stars.map((x) => x.item.id).join() === req.items.map((x) => x.id).join();
  }
  // 같은 추천이면 자리는 그대로 두고 고른 표시와 이름만 맞춘다(떠 있는 동안 앱 언어가 바뀌기도 한다)
  refresh(req: GuideRequest) {
    const s = this.live;
    if (!s) return;
    s.selected = req.selected;
    s.stars.forEach((g, i) => { g.item = req.items[i]; });
  }

  show(req: GuideRequest, origin: THREE.Vector3, offsets: XY[], now: number) {
    this.fold(now);
    const opts = { transparent: true, depthTest: false, depthWrite: false, fog: false } as const;
    const sprite = (map: THREE.Texture, color: THREE.ColorRepresentation, add: boolean) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map, color, opacity: 0, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
      s.renderOrder = add ? 7 : 8;
      this.scene.add(s);
      return s;
    };
    const stars = req.items.slice(0, offsets.length).map((item, i): Star => ({
      item, at: offsets[i], pos: origin.clone(), show: 0,
      ring: sprite(this.tex.ring, new THREE.Color(item.color).lerp(new THREE.Color('#ffffff'), 0.5), false),
      glow: sprite(this.tex.glow, item.color, true),
    }));
    // 점선 — 고른 별에서 추천으로
    const trails = stars.map(({ item, at }): Trail => {
      const len = Math.hypot(at[0], at[1]) || 1;
      const start = 19 / len, end = 1 - 13 / len;
      const n = Math.max(2, Math.round((end - start) * len / 7.5));
      const steps = Array.from({ length: n }, (_, k) => lerp(start, end, k / (n - 1)));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const dots = new THREE.Points(geo, new THREE.PointsMaterial({ ...opts, map: this.tex.dot, color: new THREE.Color(item.color).lerp(new THREE.Color('#dfe3f2'), 0.5), size: 2.4 * this.px, sizeAttenuation: false, opacity: 0 }));
      dots.frustumCulled = false; dots.renderOrder = 7;
      this.scene.add(dots);
      return { dots, steps };
    });
    this.sets.push({ anchor: req.anchor, origin, stars, trails, halo: sprite(this.tex.glow, stars[0]?.item.color ?? '#ffffff', true), born: now, folded: null, selected: req.selected, w: 0 });
  }

  fold(now: number) { const s = this.live; if (s) s.folded = now; }

  clear() { this.sets.forEach((s) => this.drop(s)); this.sets = []; this.busy = false; }
  private drop(s: Set3) {
    for (const o of [...s.stars.flatMap((x) => [x.ring, x.glow]), s.halo]) { this.scene.remove(o); o.material.dispose(); }
    for (const t of s.trails) { this.scene.remove(t.dots); t.dots.geometry.dispose(); t.dots.material.dispose(); }
  }

  // 카메라가 자리를 잡은 뒤 매 프레임. still=true(동작 줄이기)면 펼치는 움직임 없이 바로 나타난다
  update(now: number, cam: THREE.PerspectiveCamera, viewH: number, still: boolean) {
    if (!this.sets.length) { this.busy = false; return; }
    cam.updateMatrixWorld();
    cam.matrixWorld.extractBasis(this.right, this.up, this.fwd);
    this.fwd.negate();
    this.busy = false;
    this.sets = this.sets.filter((s) => {
      const age = still ? 1e6 : now - s.born;
      const keep = s.folded == null ? 1 : 1 - smooth((now - s.folded) / (still ? 1 : FOLD));
      if (keep <= 0) { this.drop(s); return false; }
      if (s.folded != null || age < starDelay(2) + APPEAR) this.busy = true;
      s.w = keep * smooth(age / 700);
      const depth = Math.max(0.1, s.origin.clone().sub(cam.position).dot(this.fwd));
      const unit = 2 * depth * Math.tan(cam.fov * Math.PI / 360) / viewH; // 화면 1px 의 세계 길이
      const place = (out: THREE.Vector3, x: number, y: number) => out.copy(s.origin).addScaledVector(this.right, x * unit).addScaledVector(this.up, -y * unit);
      s.stars.forEach((g, i) => {
        const k = easeOut((age - starDelay(i)) / APPEAR);
        const reach = lerp(0.5, 1, k) * lerp(0.72, 1, keep);
        const on = s.selected === g.item.id, other = !!s.selected && !on;
        g.show = clamp01(k * 1.6) * keep;
        place(g.pos, g.at[0] * reach, g.at[1] * reach);
        g.ring.position.copy(g.pos); g.glow.position.copy(g.pos);
        const ring = ((on ? RING_ON : RING) * 2 / 0.72) * unit;
        g.ring.scale.set(ring, ring, 1);
        g.ring.material.opacity = g.show * (other ? 0.5 : 0.92);
        const glow = (on ? GLOW_ON : GLOW) * 2 * unit * (1 + 0.05 * Math.sin(now * 0.0021 + i * 2));
        g.glow.scale.set(glow, glow, 1);
        g.glow.material.opacity = g.show * (on ? 0.55 : other ? 0.16 : 0.3);
      });
      s.trails.forEach((t, n) => {
        const { at: b, item } = s.stars[n];
        const k = smooth((age - lineDelay(n)) / LINE);
        const pos = t.dots.geometry.attributes.position as THREE.BufferAttribute;
        const p = new THREE.Vector3();
        t.steps.forEach((step, i) => {
          const at = Math.min(step, k) * lerp(0.8, 1, keep); // 아직 닿지 않은 점은 앞머리에 모여 빛처럼 뻗어 간다
          place(p, b[0] * at, b[1] * at);
          pos.setXYZ(i, p.x, p.y, p.z);
        });
        pos.needsUpdate = true;
        t.dots.material.opacity = clamp01(k * 4) * keep * (s.selected === item.id ? 0.85 : s.selected ? 0.25 : 0.5);
      });
      const size = 128 * unit * (1 + 0.04 * Math.sin(now * 0.0017));
      s.halo.position.copy(s.origin); s.halo.scale.set(size, size, 1);
      s.halo.material.opacity = 0.42 * s.w;
      return true;
    });
  }

  private screen(v: THREE.Vector3, cam: THREE.Camera, w: number, h: number): XY {
    const p = v.clone().project(cam);
    return [(p.x + 1) * w / 2, (1 - p.y) * h / 2];
  }

  // 누른 자리의 추천 — 속 빈 별과 그 위 이름까지 같은 버튼으로 본다
  pick(px: number, py: number, cam: THREE.Camera, w: number, h: number): string | null {
    let best: string | null = null, dist = Infinity;
    for (const g of this.live?.stars ?? []) {
      if (g.show < 0.5) continue;
      const [x, y] = this.screen(g.pos, cam, w, h);
      const dx = px - x, dy = py - y;
      const hit = Math.hypot(dx, dy) <= 30 || (Math.abs(dx) <= 62 && dy < 0 && dy >= -52);
      const d = Math.hypot(dx, dy);
      if (hit && d < dist) { best = g.item.id; dist = d; }
    }
    return best;
  }

  labels(cam: THREE.Camera, w: number, h: number): GuideLabel[] {
    const s = this.live;
    if (!s) return [];
    return s.stars.filter((g) => g.show > 0.05).map((g) => {
      const [x, y] = this.screen(g.pos, cam, w, h);
      const on = s.selected === g.item.id;
      return { id: g.item.id, text: g.item.text, x, y, o: g.show * (s.selected && !on ? 0.55 : 1), on };
    });
  }

  // 추천이 지금 떠 있는 자리 — 기록하면 이 자리의 빛이 진짜 별자리로 날아간다(접히는 중이어도 찾는다)
  worldOf(id: string): THREE.Vector3 | null {
    for (let i = this.sets.length - 1; i >= 0; i--) {
      const g = this.sets[i].stars.find((x) => x.item.id === id);
      if (g) return g.pos.clone();
    }
    return null;
  }
}
