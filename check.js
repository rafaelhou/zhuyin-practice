/* 資料一致性檢查 ＋ 自動試玩
   ─────────────────────────────────────────────────────────────
   用法：打開網站，把這整份貼進瀏覽器 console。

     checkData()                     → 檢查題庫（八類）
     T.setGroups([0,1])              → 設定「學到哪裡了」，回傳實際開啟的組
     T.play('listen', [0,1], 3)      → 自動玩三輪，回報問題
     checkAll()                      → 六種範圍 × 六個遊戲全跑一遍

   ⚠ 全部寫成同步的，這是刻意的。預覽分頁在背景時 setTimeout 會被節流到
     每次一秒，用 await sleep(20) 那種寫法會直接跑到超時。
     render 本來就是同步的，click 完 DOM 立刻更新，不需要等。
   ───────────────────────────────────────────────────────────── */

function checkData() {
  var bad = [];
  var S = window.SYMBOLS, MAP = {};
  S.forEach(function (d) { MAP[d.s] = d; });
  var ALL = S.map(function (d) { return d.s; });

  // 1. 37 個符號，不多不少，不重複
  if (S.length !== 37) bad.push('符號總數 ' + S.length + '，應該是 37');
  ALL.filter(function (s, i) { return ALL.indexOf(s) !== i; })
     .forEach(function (s) { bad.push('符號重複：' + s); });

  // 1.5 課本順序：也要剛好涵蓋 37 個符號，不重不漏
  //     （這份是從課本照片判讀出來的，最容易出錯的就是漏字或重複）
  if (window.BOOK_UNITS) {
    var inBook = [];
    window.BOOK_UNITS.forEach(function (u) {
      if (!u.syms || !u.syms.length) bad.push('課本第「' + u.no + '」課沒有任何符號');
      u.syms.forEach(function (s) {
        inBook.push(s);
        if (!MAP[s]) bad.push('課本第「' + u.no + '」課的 ' + s + ' 不是注音符號');
      });
    });
    inBook.filter(function (s, i) { return inBook.indexOf(s) !== i; })
          .forEach(function (s) { bad.push(s + ' 在課本順序裡出現不只一次'); });
    ALL.forEach(function (s) {
      if (inBook.indexOf(s) < 0) bad.push(s + ' 沒有被分到任何一課');
    });
  }

  // 2. 每個符號都要屬於某一組，組別內容要對得上
  var inGroups = [];
  window.GROUPS.forEach(function (g) {
    g.syms.forEach(function (s) {
      inGroups.push(s);
      if (!MAP[s]) bad.push('第' + g.id + '組的 ' + s + ' 不在符號表裡');
      else if (MAP[s].g !== g.id) bad.push(s + ' 的 g=' + MAP[s].g + ' 與所在組 ' + g.id + ' 不符');
    });
    if (g.name !== g.syms.join('')) bad.push('第' + g.id + '組組名「' + g.name + '」與內容不符');
  });
  ALL.forEach(function (s) { if (inGroups.indexOf(s) < 0) bad.push(s + ' 沒有被分到任何一組'); });

  // 3. 代表詞的注音裡一定要真的出現這個符號，不然高亮是空的、題目也講不通
  S.forEach(function (d) {
    if (d.zy.indexOf(d.s) < 0) bad.push(d.s + ' 的代表詞「' + d.word + '」注音 ' + d.zy + ' 裡沒有 ' + d.s);
    if (!d.pic) bad.push(d.s + ' 沒有圖');
    if (!d.word) bad.push(d.s + ' 沒有代表詞');
    var junk = d.zy.split('').filter(function (c) { return !/[ㄅ-ㄩˊˇˋ˙ ]/.test(c); });
    if (junk.length) bad.push(d.s + ' 的注音有怪字元：' + junk.join(''));
  });

  // 4. emoji 不可共用 —— 兩個符號同一張圖，「看圖找符號」就有兩個答案
  var pics = {};
  S.forEach(function (d) { (pics[d.pic] = pics[d.pic] || []).push(d.s); });
  Object.keys(pics).forEach(function (p) {
    if (pics[p].length > 1) bad.push('圖 ' + p + ' 被 ' + pics[p].join('、') + ' 共用');
  });

  // 5. 形近／音近組
  [['長得像', window.LOOKALIKE], ['聽起來像', window.SOUNDALIKE]].forEach(function (pair) {
    pair[1].forEach(function (p) {
      if (p.syms.length < 2) bad.push(pair[0] + ' 有一組只有一個符號');
      p.syms.forEach(function (s) { if (!MAP[s]) bad.push(pair[0] + ' 裡的 ' + s + ' 不存在'); });
      if (!p.tip) bad.push(pair[0] + ' 的 ' + p.syms.join('/') + ' 沒有說明');
    });
  });

  // 6. 拼讀題：need 與注音要雙向一致
  window.SPELL.forEach(function (x) {
    x.need.forEach(function (s) {
      if (!MAP[s]) bad.push('拼讀「' + x.word + '」的 need 有不存在的 ' + s);
      else if (x.zy.indexOf(s) < 0) bad.push('拼讀「' + x.word + '」need 列了 ' + s + '，但 ' + x.zy + ' 裡沒有');
    });
    x.zy.split('').forEach(function (c) {
      if (MAP[c] && x.need.indexOf(c) < 0)
        bad.push('拼讀「' + x.word + '」的 ' + x.zy + ' 用到 ' + c + '，但 need 沒列（會在孩子還沒學過時出題）');
    });
  });
  var byZy = {};
  window.SPELL.forEach(function (x) { (byZy[x.zy] = byZy[x.zy] || []).push(x.word); });
  Object.keys(byZy).forEach(function (z) {
    if (byZy[z].length > 1) bad.push('注音 ' + z + ' 對到多個字：' + byZy[z].join('') + '（會有兩個正解）');
  });

  // 7. 四聲題
  window.TONES.forEach(function (x) {
    x.need.forEach(function (s) {
      if (!MAP[s]) bad.push('四聲 ' + x.base + ' 的 need 有不存在的 ' + s);
      else if (x.base.indexOf(s) < 0) bad.push('四聲 ' + x.base + ' need 列了 ' + s + ' 卻不在 base 裡');
    });
    x.base.split('').forEach(function (c) {
      if (MAP[c] && x.need.indexOf(c) < 0) bad.push('四聲 ' + x.base + ' 用到 ' + c + ' 但 need 沒列');
    });
    if (x.words.length !== 4) bad.push('四聲 ' + x.base + ' 的 words 不是四個');
    if (x.words.filter(Boolean).length < 2) bad.push('四聲 ' + x.base + ' 可用的聲調不到兩個，出不了題');
  });

  // 8. read：不能填注音符號（唸不準），留空只允許 ㄝㄟㄥ
  var allowEmpty = ['ㄝ', 'ㄟ', 'ㄥ'];
  S.forEach(function (d) {
    if (!d.read && allowEmpty.indexOf(d.s) < 0) bad.push(d.s + ' 沒有 read，但它不在允許留空的名單裡');
    if (d.read && /[ㄅ-ㄩ]/.test(d.read)) bad.push(d.s + ' 的 read 填了注音符號，唸不準');
    if (d.read && d.read.length > 1) bad.push(d.s + ' 的 read 不是單一個字：' + d.read);
  });

  if (bad.length) console.warn('✗ ' + bad.length + ' 個問題'), bad.forEach(function (b) { console.log('  · ' + b); });
  else console.log('✓ 題庫檢查全過（37 個符號、' + window.SPELL.length + ' 個拼讀字、' + window.TONES.length + ' 組四聲）');
  return { ok: !bad.length, problems: bad };
}

/* ── 自動試玩 ───────────────────────────────────────────── */
var T = (function () {
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var spoken = [];

  /* 攔截發音：測試才跑得快，也才驗得到「唸了什麼」。
     兩條管道都要攔——符號走音檔（Audio）、其餘走語音合成。
     音檔這邊攔 HTMLMediaElement.prototype.play 而不是 window.Audio，
     因為 speech.js 會把 Audio 物件快取起來，攔建構函式的話，
     測試開始前已經播過的那些符號就漏掉了。 */
  function hook() {
    /* 每次貼上 check.js 都要重新綁到「這一份」的 spoken。
       之前這裡有個 __zySpeakHooked 守衛，結果第二次貼上時攔截還推給上一份的陣列，
       spoken 永遠是空的，於是每一題都誤報「按了喇叭卻沒發音」。 */
    speechSynthesis.speak = function (u) { spoken.push(u.text); };
    HTMLMediaElement.prototype.play = function () {
      spoken.push(this.getAttribute('src') || this.src || 'audio');
      return Promise.resolve();
    };
    window.alert = function () {};
  }

  return {
    spoken: spoken,
    home: function () { var b = document.getElementById('back'); if (b && !b.hidden) b.click(); },

    /* 範圍選擇預設是收起來的，chip 根本不在 DOM 裡。
       要動範圍之前一定要先展開，不然 setGroups 會靜靜地什麼都沒做，
       然後每一題都誤報「超出已學範圍」。 */
    openScope: function () {
      this.home();
      if (!document.querySelector('.chips')) {
        var b = document.getElementById('scopeBar');
        if (b) b.click();
      }
    },
    /* 目前畫面上那排 chip 對應的分組（照課本 or 照 ㄅㄆㄇㄈ） */
    unitsNow: function () {
      var cfg = {};
      try { cfg = JSON.parse(localStorage.getItem('zy-cfg') || '{}'); } catch (e) {}
      return cfg.order === 'bopomofo' ? window.GROUPS : window.BOOK_UNITS;
    },
    /* order 可傳 'book' / 'bopomofo' 先切順序再選組 */
    setOrder: function (order) {
      hook();
      this.openScope();
      var b = $$('.ochip').filter(function (x) { return x.dataset.order === order; })[0];
      if (b && !b.classList.contains('on')) b.click();
      return (JSON.parse(localStorage.getItem('zy-cfg') || '{}')).order;
    },
    setGroups: function (ids) {
      hook();
      this.openScope();
      /* 先開該開的、再關該關的。反過來做會卡住——
         程式規定至少留一組，關到剩一組時那一組就關不掉了。 */
      for (var pass = 0; pass < 2; pass++) {
        for (var i = 0; i < 20; i++) {   // 課本有十四課，切換次數要夠
          var chips = $$('.chip');
          var wrong = null;
          for (var j = 0; j < chips.length; j++) {
            var g = +chips[j].dataset.g, on = chips[j].classList.contains('on'), want = ids.indexOf(g) >= 0;
            if (on !== want && (pass === 0 ? want : !want)) { wrong = chips[j]; break; }
          }
          if (!wrong) break;
          wrong.click();
        }
      }
      return $$('.chip.on').map(function (c) { return +c.dataset.g; });
    },

    play: function (game, groups, rounds) {
      hook();
      var active = {};
      this.unitsNow().filter(function (g) { return groups.indexOf(g.id) >= 0; })
        .forEach(function (g) { g.syms.forEach(function (s) { active[s] = 1; }); });

      var issues = [], n = 0;
      for (var r = 0; r < (rounds || 1); r++) {
        this.home();
        var tile = $$('.tile').filter(function (x) { return x.dataset.go === game; })[0];
        if (!tile) { issues.push({ kind: '首頁上找不到這個遊戲' }); break; }
        if (tile.classList.contains('locked')) return { game: game, questions: 0, issues: issues, locked: tile.dataset.locked };
        tile.click();

        for (var i = 0; i < 15; i++) {
          var opts = $$('.opt');
          if (!opts.length) {
            if (i === 0 && !document.getElementById('again'))
              issues.push({ kind: '首頁說可以玩，進來卻沒題目' });
            break;
          }
          n++;
          var vals = opts.map(function (o) { return o.dataset.v; });
          var ask = ($('.ask') ? $('.ask').textContent : '').trim();

          var uniq = vals.filter(function (v, k) { return vals.indexOf(v) === k; });
          if (uniq.length !== vals.length) issues.push({ kind: '選項重複', ask: ask, vals: vals });

          if (['listen', 'pic', 'look', 'sound'].indexOf(game) >= 0) {
            var out = vals.filter(function (v) { return !active[v]; });
            if (out.length) issues.push({ kind: '超出已學範圍', ask: ask, out: out });
          }

          var before = spoken.length;
          var spk = document.getElementById('spk');
          if (spk) spk.click();
          var said = spoken.slice(before);
          if (['listen', 'look', 'sound', 'tone'].indexOf(game) >= 0) {
            if (!spk) issues.push({ kind: '聽力題沒有喇叭', ask: ask });
            else if (!said.length) issues.push({ kind: '按了喇叭卻沒發音', ask: ask });
          }
          /* 沒有語音的裝置，喇叭會改成把字寫出來。那段文字**不能是答案本身**，
             否則等於直接把正解印在題目上。（唸什麼是另一回事，見 speech.js 的 mode） */
          if (spk) {
            var shown = (spk.textContent || '').trim();
            if (shown && vals.indexOf(shown) >= 0)
              issues.push({ kind: '喇叭的備援文字洩漏答案', ask: ask, shown: shown });
          }

          opts[0].click();
          var rights = $$('.opt.right');
          if (rights.length !== 1) issues.push({ kind: '正解不是恰好一個', ask: ask, n: rights.length, vals: vals });
          var ans = rights[0] && rights[0].dataset.v;

          if (game === 'pic') {
            var m = ask.match(/「(.+?)」/);
            var d = window.SYMBOLS.filter(function (x) { return x.word === (m && m[1]); })[0];
            if (!d) issues.push({ kind: '題目的詞對不到符號', ask: ask });
            else {
              var also = vals.filter(function (v) { return v !== ans && d.zy.indexOf(v) >= 0; });
              if (also.length) issues.push({ kind: '不只一個答案對', ask: ask, zy: d.zy, also: also });
              if (ans !== d.s) issues.push({ kind: '正解與代表符號不符', ask: ask, ans: ans, expect: d.s });
            }
          }

          var nx = document.getElementById('nextQ');
          if (!nx) { issues.push({ kind: '沒有下一題按鈕', ask: ask }); break; }
          nx.click();
        }
      }
      this.home();
      return { game: game, questions: n, issues: issues };
    }
  };
})();

function checkAll() {
  var games = ['listen', 'pic', 'look', 'sound', 'spell', 'tone'];
  var scopes = [
    ['ㄅㄆㄇ／全部 11 組', 'bopomofo', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4],
    ['ㄅㄆㄇ／只有 ㄅㄆㄇㄈ', 'bopomofo', [0], 3],
    ['ㄅㄆㄇ／前兩組', 'bopomofo', [0, 1], 3],
    ['ㄅㄆㄇ／只有 ㄦ', 'bopomofo', [10], 2],
    ['ㄅㄆㄇ／全部韻符', 'bopomofo', [7, 8, 9, 10], 3],
    ['課本／全部 14 課', 'book', [0,1,2,3,4,5,6,7,8,9,10,11,12,13], 4],
    ['課本／只有第一課', 'book', [0], 3],
    ['課本／前兩課（預設）', 'book', [0, 1], 3],
    ['課本／第八課（只有 ㄏ）', 'book', [7], 2],
    ['課本／前七課', 'book', [0, 1, 2, 3, 4, 5, 6], 3]
  ];
  var all = [], total = 0;
  scopes.forEach(function (sc) {
    T.setOrder(sc[1]);
    var g = T.setGroups(sc[2]);
    var line = games.map(function (x) {
      var r = T.play(x, g, sc[3]);
      total += r.questions;
      r.issues.forEach(function (i) { i.scope = sc[0]; i.game = x; all.push(i); });
      return r.locked ? x + ':鎖' : x + ':' + r.questions + (r.issues.length ? '⚠' : '✓');
    }).join('  ');
    console.log(sc[0] + '（' + g.length + ' 組）→ ' + line);
  });
  if (all.length) console.warn('✗ ' + all.length + ' 個問題'), console.table(all);
  else console.log('✓ 試玩 ' + total + ' 題，零問題');
  return { ok: !all.length, total: total, issues: all };
}

console.log('已載入。跑 checkData() 檢查題庫，checkAll() 自動試玩。');
