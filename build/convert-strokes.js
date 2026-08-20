/* 把教育部《國語注音符號手冊》的開放部件轉成本站用的 strokes.js
   ─────────────────────────────────────────────────────────────
   來源：https://language.moe.gov.tw/001/Upload/files/site_content/M0001/juyin/
         → bopomofo_materials_20170213.zip
   授權：創用 CC 姓名標示 4.0 國際（CC BY 4.0），可改作，需標示出處：
         2017 © 教育部，國語注音符號手冊-開放部件。
   （注意手冊本文是 BY-ND、筆順學習網是 BY-NC-ND，都不能改作；
     只有這包「開放部件」是 BY 4.0。別拿錯來源。）

   原始資料每個符號一個資料夾，內含：
     N.svg      第 N 筆的輪廓
     XXXX.json  全部筆畫的 outline（輪廓）與 track（書寫中線）
     XXXX.xml   同上的 XML 版

   ⚠ 解壓一定要指定 Big5（CP950）。資料夾名稱是中文，用預設編碼解會
     全部撞成同一個亂碼名，不同符號的 1.svg 互相覆蓋——37 個符號會少掉一半。
     PowerShell：
       [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $dest,
         [System.Text.Encoding]::GetEncoding(950))

   用法：node build/convert-strokes.js <解壓後的 xml+svg 目錄> [輸出檔]
   ───────────────────────────────────────────────────────────── */
'use strict';

const fs = require('fs');
const path = require('path');

const SRC = process.argv[2];
const OUT = process.argv[3] || path.join(__dirname, '..', 'strokes.js');
if (!SRC) {
  console.error('用法：node build/convert-strokes.js <xml+svg 目錄> [輸出檔]');
  process.exit(1);
}

/* 原始座標是 2048 見方，縮成 1024 並取整。
   取整的誤差在 1024 的尺度下不到千分之一，肉眼看不出來，但檔案小一半。 */
const SCALE = 0.5;
const r = n => Math.round(n * SCALE);

/* 37 個注音符號，照 Unicode 順序 U+3105–U+3129 */
const SYMS = [];
for (let cp = 0x3105; cp <= 0x3129; cp++) SYMS.push(String.fromCharCode(cp));

/* json 的 outline 重建成 SVG path。
   Q 的 begin 是控制點、end 是終點（對照 xml 的 QuadTo x1y1 = 控制點、x2y2 = 終點）。
   C 是三次貝茲，begin 與 mid 是兩個控制點、end 是終點（全部資料裡只有 4 個）。 */
function toPath(outline) {
  const parts = [];
  for (const seg of outline) {
    if (seg.type === 'M') parts.push('M' + r(seg.x) + ' ' + r(seg.y));
    else if (seg.type === 'L') parts.push('L' + r(seg.x) + ' ' + r(seg.y));
    else if (seg.type === 'Q') parts.push('Q' + r(seg.begin.x) + ' ' + r(seg.begin.y) + ' ' + r(seg.end.x) + ' ' + r(seg.end.y));
    else if (seg.type === 'C') parts.push('C' + r(seg.begin.x) + ' ' + r(seg.begin.y) + ' ' + r(seg.mid.x) + ' ' + r(seg.mid.y) + ' ' + r(seg.end.x) + ' ' + r(seg.end.y));
    else throw new Error('沒看過的線段類型：' + seg.type);
  }
  return parts.join('') + 'Z';
}

/* 動畫要沿著 track 畫一條粗線、再用 outline 去剪（clip-path），
   線太細會露出沒填到的地方、太粗則會在起筆處先冒出一塊。
   所以先算出這一筆的平均寬度：輪廓面積 ÷ 中線長度。 */
function flatten(outline) {
  const pts = [];
  let cur = null;
  const quad = (p0, c, p1) => { for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t;
    pts.push({ x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y }); } };
  const cubic = (p0, c1, c2, p1) => { for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t;
    pts.push({ x: u*u*u*p0.x + 3*u*u*t*c1.x + 3*u*t*t*c2.x + t*t*t*p1.x,
               y: u*u*u*p0.y + 3*u*u*t*c1.y + 3*u*t*t*c2.y + t*t*t*p1.y }); } };
  for (const s of outline) {
    if (s.type === 'M') { cur = { x: s.x, y: s.y }; pts.push(cur); }
    else if (s.type === 'L') { cur = { x: s.x, y: s.y }; pts.push(cur); }
    else if (s.type === 'Q') { quad(cur, s.begin, s.end); cur = s.end; }
    else if (s.type === 'C') { cubic(cur, s.begin, s.mid, s.end); cur = s.end; }
  }
  return pts;
}
function polyArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}
function polyLen(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

const out = {};
const report = [];
let missing = [];

for (const sym of SYMS) {
  const dir = path.join(SRC, sym);
  if (!fs.existsSync(dir)) { missing.push(sym + '（找不到資料夾）'); continue; }

  const cp = sym.charCodeAt(0).toString(16).padStart(4, '0');
  const jsonPath = path.join(dir, cp + '.json');
  if (!fs.existsSync(jsonPath)) { missing.push(sym + '（找不到 ' + cp + '.json）'); continue; }

  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  /* 每個資料夾裡的 N.svg 數量就是筆畫數，拿來跟 json 的筆數互相對照 */
  const svgCount = fs.readdirSync(dir).filter(f => /^\d+\.svg$/.test(f)).length;
  if (svgCount !== data.length) {
    missing.push(sym + '（svg 有 ' + svgCount + ' 筆、json 有 ' + data.length + ' 筆，對不起來）');
    continue;
  }

  out[sym] = data.map(st => {
    if (!st.outline || !st.outline.length) throw new Error(sym + ' 有一筆沒有 outline');
    if (!st.track || st.track.length < 2) throw new Error(sym + ' 有一筆的 track 少於兩個點');
    const area = polyArea(flatten(st.outline));
    const len = polyLen(st.track);
    return {
      d: toPath(st.outline),
      t: st.track.map(p => [r(p.x), r(p.y)]),
      w: Math.round(r(area / Math.max(len, 1)))   // 這一筆的平均寬度（1024 座標系）
    };
  });

  report.push(sym + ':' + data.length);
}

if (missing.length) {
  console.error('✗ 這些符號有問題：\n  ' + missing.join('\n  '));
  process.exit(1);
}

const body =
`/* 注音符號筆順資料 —— 由 build/convert-strokes.js 從教育部開放部件產生，不要手改。

   資料來源：教育部《國語注音符號手冊》數位版-開放部件
   授權：創用 CC 姓名標示 4.0 國際（CC BY 4.0）
   標示：2017 © 教育部，國語注音符號手冊-開放部件。
   https://creativecommons.org/licenses/by/4.0/deed.zh_TW

   每個符號是一個陣列，一個元素一筆，照書寫順序：
     d  這一筆的輪廓（SVG path），座標系 1024×1024
     t  這一筆的書寫中線（筆尖走的路），[[x,y], ...]

   筆畫數與教育部手冊「聲符說明表／韻符說明表」逐一核對過：
   ㄅㄋㄑㄟㄣㄥㄧ 是 1 畫、ㄓ 與 ㄖ 是 4 畫。看起來像兩畫的 ㄅ 其實一筆寫成。 */
window.STROKES = ${JSON.stringify(out)};
`;

fs.writeFileSync(OUT, body, 'utf8');

const total = Object.values(out).reduce((n, s) => n + s.length, 0);
console.log('✓ ' + Object.keys(out).length + ' 個符號、' + total + ' 筆');
console.log('  ' + report.join('  '));
console.log('  輸出：' + OUT + '（' + Math.round(fs.statSync(OUT).size / 1024) + ' KB）');
