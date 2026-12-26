// 바틀 길잡이(볼이 발그레한 말랑한 별)의 그림 생성기 — assets/guide-*.webp 세 장을 만든다. 크롬과 playwright-core(개발 의존성)만 쓴다.
//
//   node scripts/render-guide.mjs            assets 에 쓴다
//   node scripts/render-guide.mjs /tmp/look  다른 폴더에 써서 먼저 본다
//
// 몸은 3D 로 그리지만 앱에서는 그림만 움직인다. 팔을 든 정도를 FRAMES 장으로 나눠 그려 두고 넘겨 보며,
// 왼팔과 오른팔이 따로 움직이도록 몸을 좌우로 나눴다. 오른쪽 그림의 안쪽 가장자리는 투명하게 번져 이음매가 보이지 않는다.
// 숫자(단위 u = 길잡이의 크기)는 src/components/buddy 의 Buddy.tsx·motion.ts 와 맞춘다.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const OUT = process.argv[2] ?? 'assets';
const PX = 200, SS = 4; // 1u 를 200px 로. 4배로 그려 줄인다
const FRAMES = 16, COLS = 4, angle = (f) => 13 + (f - 6) * 3.6; // 6번이 쉬는 자세
const body = { size: [245, 410], cy: 0.025 };
const JOBS = {
  'guide-left': { ...body, cx: -0.4325, frames: (f) => [angle(f), 13] },
  'guide-right': { ...body, cx: 0.4325, frames: (f) => [13, angle(f)], feather: [-0.17, -0.02] },
  'guide-eye': { part: 1, size: [55, 68], cx: 0, cy: 0, half: 1.32 },
};

const FRAG = String.raw`#version 300 es
precision highp float;
uniform vec2 uRes;       // 그리는 크기
uniform vec3 uView;      // 가운데 x, y 와 세로 절반 크기
uniform int uPart;       // 0 몸, 1 눈
uniform vec2 uArm;       // 왼팔·오른팔을 든 각도
uniform vec2 uFeather;   // 이 x 구간에서 서서히 나타난다(0,0 이면 쓰지 않음)
out vec4 frag;

// 몸 — 가운데 공 하나에 머리·팔·다리를 녹여 붙이고 PUFF 만큼 부풀린 통통한 별
const float R=.60, LEN=.64, TIP=.27, FLAT=.88, PUFF=.052;
const vec3 SHADE=vec3(232,112,62)/255., MID=vec3(255,190,104)/255., LIGHT=vec3(255,232,176)/255., ROSE=vec3(1.,.36,.33); // 그늘·가운데·밝은 곳, 홍조(sRGB)

vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
vec3 gam(vec3 c){ return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec2 aim(float deg){ return vec2(cos(radians(deg)),sin(radians(deg))); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float cone(vec3 p,vec3 a,vec3 b,float r1,float r2){ // 양 끝이 둥근 원뿔 (Inigo Quilez)
  vec3 ba=b-a; float l2=dot(ba,ba), rr=r1-r2, a2=l2-rr*rr, il2=1./l2;
  vec3 pa=p-a; float y=dot(pa,ba), z=y-l2; vec3 q=pa*l2-ba*y; float x2=dot(q,q), y2=y*y*l2, z2=z*z*l2, k=sign(rr)*rr*rr*x2;
  if(sign(z)*a2*z2>k) return sqrt(x2+z2)*il2-r2;
  if(sign(y)*a2*y2<k) return sqrt(x2+y2)*il2-r1;
  return (sqrt(x2*a2*il2)+y*rr)*il2-r1;
}
// 팔은 들수록 조금 길어지고 어깨가 바깥으로 옮겨 가, 머리에 파묻히지 않는다
float arm(vec3 p,float side,float deg){
  float up=smoothstep(13.,56.,deg); vec2 s=vec2((.20+.07*up)*side,.10+.05*up), d=aim(deg)*vec2(side,1.);
  return cone(p,vec3(s,0),vec3(s+d*(LEN-.20)*(1.+.30*up),0),R*mix(.60,.50,up),TIP*mix(.96,.90,up));
}
float core(vec3 p){
  float up=max(p.y-.34,0.); p.x-=.30*up*up; p.y+=.05*up*up; // 머리 끝이 한쪽으로 살짝 기운다
  p.z/=FLAT;
  float d=length(p-vec3(0,-.02,0))-R, r=R*.72;
  d=smin(d,cone(p,vec3(0,.1,0),vec3(aim(90.)*LEN,0),r,TIP),.22);
  d=smin(d,cone(p,vec3(0,-.05,0),vec3(aim(236.)*LEN*.97,0),r*.92,TIP*1.08),.22);
  d=smin(d,cone(p,vec3(0,-.05,0),vec3(aim(304.)*LEN*.97,0),r*.92,TIP*1.08),.22);
  return smin(smin(d,arm(p,-1.,uArm.x),.22),arm(p,1.,uArm.y),.22)*FLAT;
}
float skin(vec3 p){ return core(p)-PUFF; }

const vec2 E=vec2(.0015,-.0015);
vec3 normal(vec3 p){ return normalize(E.xyy*skin(p+E.xyy)+E.yyx*skin(p+E.yyx)+E.yxy*skin(p+E.yxy)+E.xxx*skin(p+E.xxx)); }
const vec3 KEY=normalize(vec3(-.55,.85,.75)), BACK=normalize(vec3(.6,.55,-.65)); // 왼쪽 위의 큰 빛, 오른쪽 뒤의 빛
float open_(vec3 p,vec3 n){ float s=0., w=1.; for(int i=1;i<=6;i++){ float h=.055*float(i); s+=w*max(0.,h-core(p+n*h)); w*=.72; } return clamp(1.-1.15*s,0.,1.); }
float lit(vec3 p,vec3 l){ float t=.06, r=1.; for(int i=0;i<40;i++){ float d=core(p+l*t); r=min(r,.5+.5*d/(.16*t)); if(r<0.||t>2.) break; t+=clamp(d,.02,.12); } r=clamp(r,0.,1.); return r*r*(3.-2.*r); }
float window_(vec3 r,vec3 d,vec2 size,float e){ // 겉에 은은하게 비친 창
  vec3 kx=normalize(cross(vec3(0,1,0),d)), ky=cross(d,kx); vec2 k=abs(vec2(dot(r,kx),dot(r,ky)))-size+.06;
  return smoothstep(e,-e,length(max(k,0.))+min(max(k.x,k.y),0.)-.06)*step(0.,dot(r,d));
}
// 넘친 빛은 색조를 지키며 누른다(채널마다 따로 누르면 노랑이 초록으로 뜬다)
vec3 soft(vec3 c){ float m=max(c.r,max(c.g,c.b)); return m<=.92?c:mix(c*(.92+.08*(1.-exp(-(m-.92)*6.)))/m,vec3(1),smoothstep(1.02,2.2,m)); }

// 취기 — 두 볼에서 코를 지나, 머리 끝까지 번진 홍조
vec3 tipsy(vec3 c,vec3 p){
  vec2 q=vec2(abs(p.x)-.345,p.y+.085)/vec2(.238,.157), n=vec2(p.x,p.y+.045)/vec2(.36,.075);
  float k=max(exp(-dot(q,q)*1.15),.5*exp(-dot(n,n)*1.1))*smoothstep(-.05,.25,p.z);
  k=1.-(1.-k)*(1.-.5*smoothstep(.36,1.02,p.y));
  return mix(c,lin(ROSE)*(.62+1.05*dot(c,vec3(.3,.55,.15))),k*.86);
}
vec4 drawBody(vec3 ro,vec3 rd){
  float t=6.5; vec3 p; bool hit=false;
  for(int i=0;i<220;i++){ p=ro+rd*t; float d=skin(p); if(d<.0005){ hit=true; break; } t+=d*.66; if(t>12.) break; }
  if(!hit) return vec4(0);
  vec3 n=normal(p); float A=open_(p+n*.002,n), S=lit(p+n*.03,KEY), ndv=max(dot(n,-rd),0.);
  float k=clamp((dot(n,KEY)+.80)/1.80,0.,1.)*mix(.74,1.,S)*mix(.70,1.,A); k=clamp((k-.16)/.80,0.,1.);
  vec3 c=tipsy(lin(SHADE*(1.-k)*(1.-k)+MID*2.*k*(1.-k)+LIGHT*k*k),p);
  c+=c*pow(1.-ndv,2.4)*(.25+.45*max(n.y*.6+.4,0.)); // 가장자리로 비쳐 나오는 빛
  c+=vec3(1.,.93,.82)*(.10*window_(reflect(rd,n),normalize(vec3(-.45,.72,.75)),vec2(.42,.26),.42)+.05*pow(clamp(dot(n,BACK)*.7+.3,0.,1.),3.));
  c+=vec3(1.,.70,.50)*.16*pow(1.-ndv,3.)*smoothstep(-.1,.8,dot(n,normalize(vec3(.8,.1,-.2))));
  return vec4(gam(soft(c)),1);
}
vec4 drawEye(vec2 q){ // 촉촉한 까만 구슬
  q.y/=1.26; float r=length(q), px=2.2/uRes.y*uView.z, m=1.-smoothstep(1.-px,1.+px,r); vec3 n=vec3(q,sqrt(max(0.,1.-r*r)));
  vec3 c=mix(vec3(.045,.033,.040),vec3(.13,.095,.10),pow(1.-n.z,2.2)*(.35+.65*smoothstep(.2,-1.,n.y)))+smoothstep(.95,.2,length(q-vec2(-.2,.45)))*.16*vec3(.9,.9,1.);
  c=mix(c,vec3(.95,.86,.8),(1.-smoothstep(.08,.14,length(q-vec2(.30,-.40))))*.42);
  c=mix(c,vec3(1),(1.-smoothstep(.25,.33,length((q-vec2(-.26,.34))*vec2(1.,.90))))*.97);
  c=mix(c,vec3(1.,.93,.88),(1.-smoothstep(.10,.17,length(q-vec2(.34,-.02))))*.80);
  c+=vec3(.62,.36,.28)*smoothstep(.62,.98,r)*smoothstep(-.25,-.95,q.y)*.75; // 눈 밑에 고인 빛
  return vec4(c*m,m);
}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*uRes)/(.5*uRes.y)*uView.z;
  frag=uPart==0?drawBody(vec3(uView.xy,9),normalize(vec3(uv,-9))):drawEye(uv); // 멀리서 보아 원근은 살짝만
  if(uFeather.y!=uFeather.x) frag*=smoothstep(uFeather.x,uFeather.y,uView.x+uv.x);
}
`;

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('console', (m) => console.log(m.text()));
await page.evaluate((frag) => {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { alpha: true, antialias: false, preserveDrawingBuffer: true });
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }'], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program); gl.useProgram(program);
  const at = (n) => gl.getUniformLocation(program, n);
  // 한 장을 SS 배로 그려, 투명도를 곱한 채로 평균 낸 뒤 되돌린다
  const shoot = async ({ w, h, ss, view, part, arm, feather }) => {
    const W = cv.width = w * ss, H = cv.height = h * ss; gl.viewport(0, 0, W, H); gl.enable(gl.SCISSOR_TEST);
    gl.uniform2f(at('uRes'), W, H); gl.uniform3f(at('uView'), ...view); gl.uniform1i(at('uPart'), part); gl.uniform2f(at('uArm'), ...arm); gl.uniform2f(at('uFeather'), ...feather);
    for (let y = 0; y < H; y += 164) { for (let x = 0; x < W; x += 164) { gl.scissor(x, y, 164, 164); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.finish(); await 0; }
    const px = new Uint8Array(W * H * 4), out = new ImageData(w, h); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0], o = (y * w + x) * 4;
      for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const k = ((H - 1 - y * ss - j) * W + x * ss + i) * 4; for (let c = 0; c < 4; c++) sum[c] += px[k + c]; }
      for (let c = 0; c < 3; c++) out.data[o + c] = sum[3] ? (sum[c] / sum[3]) * 255 : 0;
      out.data[o + 3] = sum[3] / (ss * ss);
    }
    return out;
  };
  globalThis.render = async ({ w, h, arms, cols, ...job }) => {
    const sheet = document.createElement('canvas'); sheet.width = w * Math.min(cols, arms.length); sheet.height = h * Math.ceil(arms.length / cols);
    for (const [i, arm] of arms.entries()) sheet.getContext('2d').putImageData(await shoot({ w, h, arm, ...job }), (i % cols) * w, Math.floor(i / cols) * h);
    return sheet.toDataURL('image/webp', 0.92);
  };
}, FRAG);
for (const [name, { size: [w, h], cx, cy, half = h / PX / 2, part = 0, frames, feather = [0, 0] }] of Object.entries(JOBS)) {
  const arms = frames ? Array.from({ length: FRAMES }, (_, f) => frames(f)) : [[13, 13]];
  const url = await page.evaluate((job) => globalThis.render(job), { w, h, ss: SS, view: [cx, cy, half], part, arms, cols: COLS, feather });
  const file = join(OUT, `${name}.webp`), data = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(file, data);
  console.log(file, `${(data.length / 1024).toFixed(0)}KB`);
}
await browser.close();
