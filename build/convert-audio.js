/* 把教育部開放部件的注音讀音音檔轉成網頁用的小檔
   ─────────────────────────────────────────────────────────────
   來源與授權同 convert-strokes.js：CC BY 4.0，
   標示「2017 © 教育部，國語注音符號手冊-開放部件。」

   原始是 44.1kHz 立體聲 16bit WAV，一個 145KB，37 個就 5.4MB。
   這裡做三件事把它縮小，全部是無損耗聽感的處理：
     1. 立體聲併成單聲道（人聲錄音兩軌幾乎一樣）
     2. 降到 22.05kHz（人聲上限約 8kHz，22k 綽綽有餘）
     3. 裁掉前後的靜音（原始檔頭尾各有一段空白）
   結果一個約 20–30KB。沒有 mp3 編碼器可用，所以維持 WAV；
   單檔這個大小對網頁來說沒問題，而且解碼零延遲。

   ⚠ 檔名對應是**假設**：原始檔名是 F1…F37，沒有任何檔案說明對應哪個符號。
     這裡假設照 Unicode 順序 U+3105–U+3129（ㄅ 到 ㄩ），
     依據是手冊「韻符說明表」第 14 個符號的說明寫著「橫式注音時也可寫成…」，
     那是 ㄧ 的特徵，而 ㄧ 在 Unicode 正好是第 14 個韻符——順序吻合。
     但這只是旁證，**沒有實際聽過就不能算驗證**，要請聽得到的人抽聽確認。

   用法：node build/convert-audio.js <解壓後的 audio 目錄> [輸出目錄]
   ───────────────────────────────────────────────────────────── */
'use strict';

const fs = require('fs');
const path = require('path');

const SRC = process.argv[2];
const OUT = process.argv[3] || path.join(__dirname, '..', 'audio');
if (!SRC) {
  console.error('用法：node build/convert-audio.js <audio 目錄> [輸出目錄]');
  process.exit(1);
}
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

function readWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('不是 WAV');
  let off = 12, fmt = null, data = null;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(off + 8),
        channels: buf.readUInt16LE(off + 10),
        rate: buf.readUInt32LE(off + 12),
        bits: buf.readUInt16LE(off + 22)
      };
    } else if (id === 'data') {
      data = buf.subarray(off + 8, off + 8 + size);
    }
    off += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('找不到 fmt 或 data');
  if (fmt.format !== 1 || fmt.bits !== 16) throw new Error('只處理 16-bit PCM');
  return { fmt, data };
}

function toMono(data, channels) {
  const n = data.length / 2 / channels;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += data.readInt16LE((i * channels + c) * 2);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(s / channels)));
  }
  return out;
}

/* 降一半取樣率。先跟鄰居平均當作簡易低通，直接抽樣會有摺疊雜訊。 */
function halve(samples) {
  const n = Math.floor(samples.length / 2);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const a = samples[i * 2], b = samples[i * 2 + 1] || a;
    out[i] = Math.round((a + b) / 2);
  }
  return out;
}

/* 裁掉前後靜音，頭尾各留一點餘裕，不然字頭會被切掉聽起來像爆音 */
function trim(samples, rate) {
  const thresh = 500;                    // 約 -36dB
  const pad = Math.round(rate * 0.04);   // 前後各留 40ms
  let a = 0, b = samples.length - 1;
  while (a < samples.length && Math.abs(samples[a]) < thresh) a++;
  while (b > a && Math.abs(samples[b]) < thresh) b--;
  if (a >= b) return samples;            // 整段都很小聲就別動它
  a = Math.max(0, a - pad);
  b = Math.min(samples.length - 1, b + pad);
  return samples.subarray(a, b + 1);
}

function writeWav(samples, rate) {
  const bytes = samples.length * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);          // PCM
  buf.writeUInt16LE(1, 22);          // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);   // byte rate
  buf.writeUInt16LE(2, 32);          // block align
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(samples[i], 44 + i * 2);
  return buf;
}

const SYMS = [];
for (let cp = 0x3105; cp <= 0x3129; cp++) SYMS.push(String.fromCharCode(cp));

let totalIn = 0, totalOut = 0;
const rows = [];

SYMS.forEach((sym, i) => {
  const src = path.join(SRC, 'F' + (i + 1) + '.WAV');
  if (!fs.existsSync(src)) { console.error('✗ 找不到 ' + src); process.exit(1); }
  const raw = fs.readFileSync(src);
  totalIn += raw.length;

  const { fmt, data } = readWav(raw);
  let s = toMono(data, fmt.channels);
  let rate = fmt.rate;
  if (rate >= 44100) { s = halve(s); rate = Math.round(rate / 2); }
  s = trim(s, rate);

  const outBuf = writeWav(s, rate);
  const cp = sym.charCodeAt(0).toString(16);
  fs.writeFileSync(path.join(OUT, cp + '.wav'), outBuf);
  totalOut += outBuf.length;

  rows.push(sym + '=' + (s.length / rate).toFixed(2) + 's/' + Math.round(outBuf.length / 1024) + 'K');
});

console.log('✓ ' + SYMS.length + ' 個音檔');
console.log('  ' + rows.join('  '));
console.log('  總大小 ' + Math.round(totalIn / 1024) + 'KB → ' + Math.round(totalOut / 1024) + 'KB');
console.log('  ⚠ F1…F37 與符號的對應是推測的，請找聽得到的人抽聽確認');
