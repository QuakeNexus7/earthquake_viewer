'use strict';
// Electron 本番ビルドの CSP。許可オリジンはここ一箇所にまとめる（CODE-001）。
// コード側（src/）の接続先を増やしたら tests/csp.test.ts が落ちるので、ここへの追加漏れに気づける。
const CONNECT_ORIGINS = [
  'https://api.p2pquake.net', 'wss://api.p2pquake.net',   // P2P地震情報
  'https://ws-api.wolfx.jp', 'wss://ws-api.wolfx.jp',     // Wolfx
  'http://www.kmoni.bosai.go.jp',                         // 強震モニタ
  'https://www.jma.go.jp',                                // 気象庁（気象レイヤー・レーダー・アメダス）
];
const IMG_ORIGINS = [
  'http://www.kmoni.bosai.go.jp',
  'https://www.jma.go.jp',
];
// src/ に現れるが Electron 本番では接続しないオリジン（突合テストの除外。理由付き）
const NOT_USED_IN_ELECTRON = {
  'https://quake-kmoni.quakenexus.workers.dev': 'Web版のみ使用する強震モニタ中継（window.kmoni がある Electron では直接取得）',
};
// 外部リンク（<a href>）としてのみ現れ、通信しないオリジン（ブラウザで開くだけ）
const LINK_ONLY = {
  'https://soundeffect-lab.info': '出典表示のリンク',
  'https://otologic.jp': '出典表示のリンク',
  'https://www.kmoni.bosai.go.jp': '出典表示のリンク（設定画面。通信は http:// 側の許可先のみ）',
  'https://www.p2pquake.net': '出典表示のリンク',
  'https://wolfx.jp': '出典表示のリンク',
  'https://www.naturalearthdata.com': '出典表示のリンク',
};
function buildCsp() {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${IMG_ORIGINS.join(' ')}`,
    "media-src 'self' blob:",
    `connect-src 'self' ${CONNECT_ORIGINS.join(' ')}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ');
}
module.exports = { CONNECT_ORIGINS, IMG_ORIGINS, NOT_USED_IN_ELECTRON, LINK_ONLY, buildCsp };
