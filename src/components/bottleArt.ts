// 사진이 없는 술에 대신 놓는 주종별 병 그림과 그 뒤의 은은한 빛 — scripts/render-bottles.mjs 가 만든다. dim 은 주종을 모르거나 아직 가려 둔 술에 놓는 흐린 병.
/* eslint-disable @typescript-eslint/no-require-imports */
export const BOTTLES = {
  whisky: { bottle: require('../../assets/bottles/whisky.png'), glow: require('../../assets/bottles/whisky-glow.png'), dim: require('../../assets/bottles/whisky-dim.png') },
  wine: { bottle: require('../../assets/bottles/wine.png'), glow: require('../../assets/bottles/wine-glow.png'), dim: require('../../assets/bottles/wine-dim.png') },
  beer: { bottle: require('../../assets/bottles/beer.png'), glow: require('../../assets/bottles/beer-glow.png'), dim: require('../../assets/bottles/beer-dim.png') },
  sake: { bottle: require('../../assets/bottles/sake.png'), glow: require('../../assets/bottles/sake-glow.png'), dim: require('../../assets/bottles/sake-dim.png') },
};
export const DIM_GLOW = require('../../assets/bottles/dim-glow.png');
