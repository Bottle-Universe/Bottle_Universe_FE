// probe.js — 헤드리스 Chromium으로 웹앱을 열어 콘솔/에러/렌더 상태를 수집. 진단 전용.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.PROBE_URL || 'http://localhost:8081';
const OUT = path.resolve(__dirname, '..', 'probe-out');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  // 유저 환경 재현 — 폰 뷰포트 + DPR 2 (고밀도 디스플레이 캔버스 버그 재현)
  const ctx = await browser.newContext({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[PAGEERROR] ${e.message}\n${e.stack || ''}`));
  page.on('requestfailed', (r) => logs.push(`[REQFAIL] ${r.url()} — ${r.failure() && r.failure().errorText}`));

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  } catch (e) {
    logs.push(`[GOTO-ERR] ${e.message}`);
  }
  // 앱이 실제로 렌더될 때까지 폴링 (첫 웹 번들 빌드 + 폰트 로드 대기, 최대 120s)
  let ready = false;
  for (let i = 0; i < 60; i++) {
    await wait(2000);
    const state = await page.evaluate(() => ({
      txt: (document.body && document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      canvas: !!document.querySelector('canvas'),
      len: (document.body && document.body.innerText || '').length,
    }));
    if (state.len > 15 || state.canvas) { ready = true; logs.push(`[READY @${(i + 1) * 2}s] canvas=${state.canvas} txt="${state.txt}"`); break; }
    if (i % 5 === 4) logs.push(`[WAIT ${(i + 1) * 2}s] len=${state.len}`);
  }
  if (!ready) logs.push('[NOT-READY] app did not render within 120s');
  await wait(3000);
  await page.screenshot({ path: path.join(OUT, '1-initial.png') });

  // 탭바 버튼 텍스트 수집
  const texts = await page.evaluate(() => Array.from(document.querySelectorAll('div,span,button'))
    .map((e) => (e.childElementCount === 0 ? (e.textContent || '').trim() : ''))
    .filter((t) => t && t.length < 30).slice(0, 60));

  // 캔버스(3D) 존재/크기 확인
  const canvasInfo = await page.evaluate(() => {
    const cs = Array.from(document.querySelectorAll('canvas'));
    return cs.map((c) => ({ w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }));
  });

  // 스캐너에서 셔터 탭 → 스캔 시퀀스 → 5초 후 자동 등록 → 별자리로 전환(kv-vinho 1개 시음)
  let tapped = true;
  try { await page.mouse.click(201, 730); } catch (e) { logs.push(`[SHUTTER-ERR] ${e.message}`); }
  await wait(11000); // 3단계(~3.2s) + 팝업 5s 자동 등록 + 모프
  await page.screenshot({ path: path.join(OUT, '2-space.png') }); // 별 1개 + 마커, 연결선 없어야

  // 과제 탭
  try { await page.getByText('과제', { exact: true }).last().click({ timeout: 5000, force: true }); } catch (e) { logs.push(`[TAP-과제-ERR] ${e.message}`); }
  await wait(1500);
  await page.screenshot({ path: path.join(OUT, '3-quests.png') });

  // 계정 탭
  try { await page.getByText('계정', { exact: true }).last().click({ timeout: 5000, force: true }); } catch (e) {}
  await wait(1200);
  await page.screenshot({ path: path.join(OUT, '4-account.png') });
  let globeTapped = false;

  // 캔버스 픽셀이 실제로 그려졌는지(전부 단색인지) 검사
  const canvasPixel = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return { ok: false, reason: 'no canvas' };
    try {
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, reason: 'no gl ctx' };
      const px = new Uint8Array(4 * 9);
      // 중앙 근처 몇 점 읽기
      gl.readPixels(Math.floor(c.width/2), Math.floor(c.height/2), 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { ok: true, sample: Array.from(px.slice(0, 12)) };
    } catch (e) { return { ok: false, reason: String(e) }; }
  });

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ canvasInfo, canvasPixel, tapped, globeTapped, texts }, null, 2));
  fs.writeFileSync(path.join(OUT, 'console.log'), logs.join('\n'));
  await browser.close();
  console.log('PROBE DONE. logs:', logs.length, 'canvases:', canvasInfo.length);
})().catch((e) => { console.error('PROBE FAILED', e); process.exit(1); });
