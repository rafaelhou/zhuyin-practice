/* ㄅㄆㄇ 練習場 · 主程式
   ─────────────────────────────────────────────────────────────
   貫穿整個站的一件事：**題目只從「已經學過的組」出**。
   大班的孩子課本才教到 ㄅㄆㄇㄈ，題目裡跳出 ㄕ 只會讓他覺得自己很笨。
   首頁最上面那排就是在選這個，所有遊戲都吃同一份設定。

   干擾選項也不是亂挑的：優先挑「長得像」或「聽起來像」的那一個，
   因為那才是他真的會犯的錯；亂挑一個八竿子打不著的，答對了也沒學到東西。
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var SYMBOLS = window.SYMBOLS, GROUPS = window.GROUPS, GAMES = window.GAMES;
  var BOOK_UNITS = window.BOOK_UNITS || [];
  var LOOKALIKE = window.LOOKALIKE, SOUNDALIKE = window.SOUNDALIKE;
  var SPELL = window.SPELL, TONES = window.TONES;
  var TONE_MARKS = window.TONE_MARKS, TONE_NAMES = window.TONE_NAMES;
  if (!SYMBOLS) return;

  var app = document.getElementById('app');
  var back = document.getElementById('back');
  var barTitle = document.getElementById('barTitle');

  /* 符號查表，speech.js 也會用到 */
  var SYM_MAP = {};
  SYMBOLS.forEach(function (d) { SYM_MAP[d.s] = d; });
  window.SYM_MAP = SYM_MAP;

  /* 每個符號有哪些「容易搞混的同伴」，先建好表，出題時直接查 */
  var CONFUSE = {};
  function addConfuse(list) {
    list.forEach(function (grp) {
      grp.syms.forEach(function (a) {
        grp.syms.forEach(function (b) {
          if (a === b) return;
          (CONFUSE[a] = CONFUSE[a] || []).push(b);
        });
      });
    });
  }
  addConfuse(LOOKALIKE);
  addConfuse(SOUNDALIKE);

  function tipFor(a, b) {
    var all = LOOKALIKE.concat(SOUNDALIKE);
    for (var i = 0; i < all.length; i++) {
      if (all[i].syms.indexOf(a) >= 0 && all[i].syms.indexOf(b) >= 0) return all[i].tip;
    }
    return '';
  }

  // ══════════════ 設定與紀錄 ══════════════
  var KEY_CFG = 'zy-cfg', KEY_STAT = 'zy-stats', KEY_KNOWN = 'zy-known';

  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* 預設照課本順序、開前兩課。剛開始學的孩子，這樣選項才不會全是沒看過的東西。
     order 兩種：'book' 照學校課本的故事單元、'bopomofo' 照 ㄅㄆㄇㄈ 傳統順序。
     兩種各自記住選了哪幾組（sel），換來換去不會把對方的選擇洗掉。 */
  var cfg = load(KEY_CFG, {
    order: 'book',
    sel: { book: [0, 1], bopomofo: [0, 1] },
    voice: '', rate: 0.7, mode: 'moe'
  });
  var stats = load(KEY_STAT, {});     // sym -> {r: 對, w: 錯}
  var known = load(KEY_KNOWN, {});    // sym -> true（孩子自己按「我記得了」）

  /* 一次性遷移。改動預設值時一定要想到「已經存過設定的人」——
     不遷移的話他們重新整理仍是舊行為，會以為新功能沒生效。
       v2：教育部錄音是後來才加的，舊設定的 mode 一定是合成語音的某一種，
           而那是在「只有合成語音可選」的前提下做的選擇。
       v3：語速預設從 0.85 調慢成 0.7。0.85 這個值其實沒真的被當成 0.85 用過——
           播錄音那條路徑當時多加了 0.15，等於一直在用原速，所以直接改掉。
       v4：加了「照課本順序」。舊設定只有 cfg.groups（ㄅㄆㄇ 的組別），
           搬進 sel.bopomofo 保留，並切到課本順序——那才是他實際在學的。 */
  if (!cfg.v || cfg.v < 4) {
    if (!cfg.v) cfg.mode = 'moe';
    if (!cfg.rate || cfg.rate === 0.85) cfg.rate = 0.7;
    if (!cfg.sel) {
      cfg.sel = { book: [0, 1], bopomofo: (cfg.groups && cfg.groups.length) ? cfg.groups : [0, 1] };
      delete cfg.groups;
    }
    if (!cfg.order) cfg.order = 'book';
    cfg.v = 4;
    save(KEY_CFG, cfg);
  }

  /* ── 分組：兩種順序共用同一套邏輯 ───────────────────────
     GROUPS 與 BOOK_UNITS 的元素形狀一樣（{id, name, syms}），
     所以下面所有東西只認 syms，不管它是第幾組還是第幾課。 */
  function units() { return cfg.order === 'book' ? BOOK_UNITS : GROUPS; }
  function selected() {
    var s = (cfg.sel && cfg.sel[cfg.order]) || [];
    /* 至少留一組，不然一題都出不了 */
    return s.length ? s : [units()[0].id];
  }
  function setSelected(ids) {
    cfg.sel = cfg.sel || {};
    cfg.sel[cfg.order] = ids;
    save(KEY_CFG, cfg);
  }
  function unitLabel(u) {
    return cfg.order === 'book' ? (u.no + '　' + u.name) : u.name;
  }

  window.Speech.cfg.rate = cfg.rate || 0.7;
  window.Speech.cfg.voice = cfg.voice || '';
  window.Speech.cfg.mode = cfg.mode || 'moe';

  function mark(sym, ok) {
    var s = stats[sym] || { r: 0, w: 0 };
    if (ok) s.r++; else s.w++;
    stats[sym] = s;
    save(KEY_STAT, stats);
  }

  /* 目前開啟的符號 */
  function activeSet() {
    var m = {}, sel = selected();
    units().forEach(function (u) {
      if (sel.indexOf(u.id) < 0) return;
      u.syms.forEach(function (s) { if (SYM_MAP[s]) m[s] = 1; });
    });
    return m;
  }
  function activeSyms() {
    var m = activeSet();
    return SYMBOLS.filter(function (d) { return m[d.s]; });
  }
  /* 這個遊戲現在湊得出題目嗎？
     不寫死「學到第幾組就開」，直接拿目前學過的符號去題庫裡算——
     否則會出現「首頁說可以玩、點進去卻是一片空白」。 */
  function canPlay(id) {
    var act = activeSet();
    var n = activeSyms().length;
    function pairOK(list) {
      return list.some(function (p) {
        return p.syms.filter(function (s) { return act[s]; }).length >= 2;
      });
    }
    switch (id) {
      case 'learn':  return true;
      /* 筆順資料是外部檔（strokes.js），沒載到就不要讓孩子點進去看空白 */
      case 'write':  return n >= 1 && !!window.STROKES &&
                            activeSyms().some(function (d) { return window.STROKES[d.s]; });
      case 'listen':
      case 'pic':    return n >= 2;
      case 'look':   return pairOK(LOOKALIKE);
      case 'sound':  return pairOK(SOUNDALIKE);
      case 'spell':  return SPELL.filter(function (x) {
                       return x.need.every(function (s) { return act[s]; });
                     }).length >= 3;
      case 'tone':   return TONES.some(function (x) {
                       return x.need.every(function (s) { return act[s]; }) &&
                              x.words.filter(Boolean).length >= 2;
                     });
    }
    return true;
  }

  // ══════════════ 小工具 ══════════════
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }

  /* 把代表詞的注音印出來，該符號染色 */
  function zyHTML(zy, sym) {
    return zy.split('').map(function (ch) {
      return ch === sym ? '<b>' + esc(ch) + '</b>' : esc(ch);
    }).join('');
  }

  function kindName(t) { return t === 'c' ? '聲符' : t === 'm' ? '介符' : '韻符'; }

  /* 怎麼唸：聲符講「像○開頭的音」，韻符直接就是那個音。
     ㄝ、ㄟ、ㄥ 沒有安全的單字可唸（見 data.js 的說明），改成指向代表詞。 */
  function howRead(d) {
    if (!d.read) return '單獨很難唸，聽「' + d.word + '」裡面那個音';
    return d.t === 'c' ? '像「' + d.read + '」開頭的那個音' : '就是「' + d.read + '」的音';
  }

  // ══════════════ 畫面切換 ══════════════
  var view = 'home';

  function go(v) {
    view = v;
    window.Speech.cancel();
    /* 離開「怎麼寫」時要把筆順動畫停掉，不然回首頁後它還在背景跑計時器 */
    if (wq && wq.stopPlay) { wq.stopPlay(); wq.stopPlay = null; }
    render();
    window.scrollTo(0, 0);
  }

  back.addEventListener('click', function () { go('home'); });

  function render() {
    back.hidden = (view === 'home');
    if (view === 'home') { barTitle.textContent = 'ㄅㄆㄇ 練習場'; return renderHome(); }
    var g = GAMES.filter(function (x) { return x.id === view; })[0];
    barTitle.textContent = g ? g.name : 'ㄅㄆㄇ 練習場';
    if (view === 'learn') return renderLearn();
    if (view === 'write') return startWrite();
    startQuiz(view);
  }

  // ══════════════ 首頁 ══════════════
  /* 課次有十四個，全部攤開會把遊戲磚擠到螢幕外（實測手機要捲 714px 才看到第一個遊戲）。
     這是家長設定一次的東西，孩子每次進來不需要看到，所以預設收起來只留一行摘要。 */
  var scopeOpen = false;

  function scopeSummary() {
    var sel = selected().slice().sort(function (a, b) { return a - b; });
    var us = units();
    var isBook = cfg.order === 'book';
    /* 從第一個開始連續選到某一課，就講「學到第幾課」，那是最常見的情況 */
    var continuous = sel.length && sel[0] === us[0].id &&
                     sel.every(function (id, i) { return id === sel[0] + i; });
    if (continuous) {
      var last = us.filter(function (u) { return u.id === sel[sel.length - 1]; })[0];
      if (!last) return sel.length + (isBook ? ' 課' : ' 組');
      return isBook ? '學到第 ' + last.no + ' 課　' + last.name
                    : '學到 ' + last.name;
    }
    return '選了 ' + sel.length + (isBook ? ' 課' : ' 組');
  }

  function renderHome() {
    var n = activeSyms().length;
    var voiceWarn = window.Speech.missing()
      ? '<div class="warn">⚠️ 這台裝置<b>找不到中文語音</b>，聽音的遊戲會改成把字寫出來，' +
        '其他遊戲不受影響。想要有聲音的話，換用 Chrome 或 Edge 再開一次。</div>'
      : '';

    var sel = selected();
    var chips = units().map(function (g) {
      var on = sel.indexOf(g.id) >= 0;
      /* ㄅㄆㄇ 那邊的組名本身就是符號串，再列一次會變成「ㄅㄆㄇㄈㄅㄆㄇㄈ」 */
      var syms = g.syms.join('');
      var sub = (g.name === syms) ? '' : '<small>' + esc(syms) + '</small>';
      return '<button type="button" class="chip' + (on ? ' on' : '') + (g.unsure ? ' unsure' : '') +
             (sub ? '' : ' plain') +
             '" data-g="' + g.id + '" aria-pressed="' + on + '">' +
             '<span>' + esc(unitLabel(g)) + '</span>' + sub + '</button>';
    }).join('');

    var orderPick =
      '<div class="orderpick" id="orderPick">' +
        '<button type="button" class="ochip' + (cfg.order === 'book' ? ' on' : '') + '" data-order="book">照學校課本</button>' +
        '<button type="button" class="ochip' + (cfg.order === 'bopomofo' ? ' on' : '') + '" data-order="bopomofo">照 ㄅㄆㄇㄈ</button>' +
      '</div>';

    var tiles = GAMES.map(function (g) {
      var locked = !canPlay(g.id);
      return '<button type="button" class="tile' + (locked ? ' locked' : '') + '" data-go="' + g.id + '"' +
             (locked ? ' data-locked="' + esc(g.need || '') + '"' : '') + '>' +
             '<span class="tico">' + g.icon + '</span>' +
             '<span class="tname">' + esc(g.name) + '</span>' +
             '<span class="tsub">' + esc(g.sub) + '</span>' +
             (locked ? '<span class="tlock">🔒 ' + esc(g.need || '還玩不了') + '</span>' : '') +
             '</button>';
    }).join('');

    app.innerHTML =
      voiceWarn +
      '<section class="scope">' +
        '<button type="button" class="scopebar' + (scopeOpen ? ' open' : '') + '" id="scopeBar">' +
          '<span class="sway">' + (cfg.order === 'book' ? '📖 照學校課本' : '🔤 照 ㄅㄆㄇㄈ') + '</span>' +
          '<span class="ssum">' + esc(scopeSummary()) + '</span>' +
          '<span class="scnt2"><b id="scnt">' + n + '</b> 個符號</span>' +
          '<span class="sarrow">' + (scopeOpen ? '▲' : '更改') + '</span>' +
        '</button>' +
        (scopeOpen ?
          '<div class="scopebody">' +
            '<h2>學到哪裡了？</h2>' +
            orderPick +
            '<p class="anote">點亮老師已經教過的，題目只會出這裡面的。</p>' +
            '<div class="chips" id="chips">' + chips + '</div>' +
            '<div class="acts">' +
              '<button type="button" class="btn ghost" id="selAll">全部打開</button>' +
              '<button type="button" class="btn ghost" id="selFirst">' +
                (cfg.order === 'book' ? '只留第一課' : '只留第一組') + '</button>' +
            '</div>' +
          '</div>' : '') +
      '</section>' +
      '<div class="grid">' + tiles + '</div>';

    document.getElementById('scopeBar').addEventListener('click', function () {
      scopeOpen = !scopeOpen;
      renderHome();
    });

    if (!scopeOpen) {
      /* 收起來的時候底下那些節點不存在，後面的綁定要跳過 */
      bindTiles();
      return;
    }

    document.getElementById('orderPick').addEventListener('click', function (e) {
      var b = e.target.closest('.ochip'); if (!b) return;
      cfg.order = b.dataset.order;
      save(KEY_CFG, cfg);
      renderHome();
    });

    document.getElementById('chips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      var g = +b.dataset.g;
      var cur = selected().slice();
      var i = cur.indexOf(g);
      if (i >= 0) {
        if (cur.length === 1) return;   // 至少要留一組，不然沒題目可出
        cur.splice(i, 1);
      } else cur.push(g);
      setSelected(cur);
      renderHome();
    });
    document.getElementById('selAll').addEventListener('click', function () {
      setSelected(units().map(function (g) { return g.id; }));
      renderHome();
    });
    document.getElementById('selFirst').addEventListener('click', function () {
      setSelected([units()[0].id]);
      renderHome();
    });

    bindTiles();
  }

  function bindTiles() {
    app.querySelector('.grid').addEventListener('click', function (e) {
      var b = e.target.closest('.tile'); if (!b) return;
      if (b.dataset.locked) {
        alert(b.dataset.locked + '。\n上面按「更改」，多點亮幾' +
              (cfg.order === 'book' ? '課' : '組') + '，它就會打開。');
        return;
      }
      go(b.dataset.go);
    });
  }

  // ══════════════ 一、認識符號（圖鑑）══════════════
  var learnIdx = -1;   // -1 = 顯示總表

  function renderLearn() {
    if (learnIdx >= 0) return renderLearnOne();

    var html = '<p class="lead">點一個符號，聽聽看它怎麼唸。<b>還沒學到的是淡的</b>，但一樣可以點進去看。</p>';

    /* 圖鑑也照當前的順序排——照課本看的時候，就要跟課本的課次一致 */
    var sel = selected();
    units().forEach(function (g) {
      var on = sel.indexOf(g.id) >= 0;
      html += '<section class="area" style="' + (on ? '' : 'opacity:.55') + '">' +
              '<h2 style="font-size:.95rem;color:var(--muted);margin:1.2rem 0 .4rem">' +
              esc(unitLabel(g)) + (on ? '' : ' · 還沒學到') + '</h2><div class="cards">';
      g.syms.forEach(function (s) {
        var d = SYM_MAP[s];
        var st = stats[s] || { r: 0, w: 0 };
        var cls = known[s] ? ' known' : (st.w >= 2 && st.w > st.r ? ' weak' : '');
        html += '<button type="button" class="card' + cls + '" data-s="' + esc(s) + '">' +
                '<span class="sym">' + esc(s) + '</span>' +
                '<span class="cp">' + d.pic + '</span>' +
                '<span class="cw">' + esc(d.word) + '</span>' +
                '</button>';
      });
      html += '</div></section>';
    });

    app.innerHTML = html;
    /* 綁在 .cards 上而不是 app 上：app 從頭到尾是同一個節點，
       綁上去的 listener 不會被 innerHTML 清掉，每次重繪都會多疊一層。 */
    Array.prototype.forEach.call(app.querySelectorAll('.cards'), function (box) {
      box.addEventListener('click', onCardClick);
    });
  }

  function onCardClick(e) {
    var b = e.target.closest('.card'); if (!b) return;
    learnIdx = SYMBOLS.map(function (d) { return d.s; }).indexOf(b.dataset.s);
    renderLearnOne();
    window.scrollTo(0, 0);
  }

  function renderLearnOne() {
    var d = SYMBOLS[learnIdx];
    var st = stats[d.s] || { r: 0, w: 0 };

    app.innerHTML =
      '<div class="navrow">' +
        '<button type="button" class="btn ghost" id="prev"' + (learnIdx === 0 ? ' disabled' : '') + '>← 前一個</button>' +
        '<span class="pos">' + (learnIdx + 1) + ' / ' + SYMBOLS.length + '</span>' +
        '<button type="button" class="btn ghost" id="next"' + (learnIdx === SYMBOLS.length - 1 ? ' disabled' : '') + '>下一個 →</button>' +
      '</div>' +
      '<div class="detail">' +
        '<div class="stage"><span class="sym">' + esc(d.s) + '</span></div>' +
        '<span class="kind">' + kindName(d.t) + '</span>' +
        '<p class="note">' + esc(howRead(d)) + '</p>' +
        '<div class="pic">' + d.pic + '</div>' +
        '<div class="wname">' + esc(d.word) + '</div>' +
        '<div class="zy">' + zyHTML(d.zy, d.s) + '</div>' +
      '</div>' +
      '<div class="btnrow">' +
        '<button type="button" class="btn" id="sayS">🔊 唸符號</button>' +
        '<button type="button" class="btn ghost" id="sayW">🔊 唸「' + esc(d.word) + '」</button>' +
      '</div>' +
      '<div class="btnrow">' +
        '<button type="button" class="btn ghost' + (known[d.s] ? '' : '') + '" id="mk">' +
          (known[d.s] ? '✓ 已經記得了（再按一下取消）' : '我記得這個了') +
        '</button>' +
        '<button type="button" class="btn ghost" id="all">回到全部</button>' +
      '</div>' +
      (st.r + st.w > 0 ? '<p class="center small dim" style="margin-top:1rem">練習紀錄：對 ' + st.r + ' 次、錯 ' + st.w + ' 次</p>' : '');

    document.getElementById('sayS').addEventListener('click', function () { window.Speech.saySym(d.s); });
    document.getElementById('sayW').addEventListener('click', function () { window.Speech.sayWord(d.word); });
    document.getElementById('prev').addEventListener('click', function () { learnIdx--; renderLearnOne(); });
    document.getElementById('next').addEventListener('click', function () { learnIdx++; renderLearnOne(); });
    document.getElementById('all').addEventListener('click', function () { learnIdx = -1; renderLearn(); });
    document.getElementById('mk').addEventListener('click', function () {
      if (known[d.s]) delete known[d.s]; else known[d.s] = 1;
      save(KEY_KNOWN, known);
      renderLearnOne();
    });

    /* 進來就唸一次，孩子不用先找按鈕 */
    window.Speech.saySym(d.s);
  }

  // ══════════════ 出題共用 ══════════════
  var ROUND = 10;
  var quiz = null;   // {game, qs, i, score, missed}

  /* 挑干擾符號：優先挑會搞混的，再補同範圍的，最後才從全部補。
     block 裡的符號不能拿來當干擾（例如它本來就出現在題目的答案裡）。 */
  function distractors(target, count, block) {
    var act = activeSet();
    block = block || {};
    var out = [], seen = {};
    seen[target] = 1;
    Object.keys(block).forEach(function (k) { seen[k] = 1; });

    function take(list) {
      shuffle(list).forEach(function (s) {
        if (out.length >= count || seen[s]) return;
        seen[s] = 1; out.push(s);
      });
    }
    take((CONFUSE[target] || []).filter(function (s) { return act[s]; }));
    take(Object.keys(act));
    take(CONFUSE[target] || []);
    take(SYMBOLS.map(function (d) { return d.s; }));
    return out.slice(0, count);
  }

  function startQuiz(game) {
    quiz = { game: game, qs: [], i: 0, score: 0, missed: [] };
    var maker = ({
      listen: qListen, pic: qPic, look: qLook, sound: qSound, spell: qSpell, tone: qTone
    })[game];

    for (var n = 0; n < ROUND * 3 && quiz.qs.length < ROUND; n++) {
      var q = maker();
      if (!q) continue;
      /* 連續兩題不要同一個答案，孩子會用「跟上一題一樣」蒙過去 */
      var last = quiz.qs[quiz.qs.length - 1];
      if (last && last.key === q.key) continue;
      quiz.qs.push(q);
    }

    if (!quiz.qs.length) {
      app.innerHTML = '<div class="result"><div class="big">🤔</div>' +
        '<p>這個遊戲需要更多符號才出得了題。</p>' +
        '<div class="btnrow"><button type="button" class="btn" id="home2">回去多選幾組</button></div></div>';
      document.getElementById('home2').addEventListener('click', function () { go('home'); });
      return;
    }
    renderQ();
  }

  function progHTML() {
    var pct = Math.round(quiz.i / quiz.qs.length * 100);
    return '<div class="prog"><div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
           '<span class="cnt">' + (quiz.i + 1) + ' / ' + quiz.qs.length + '</span></div>';
  }

  function renderQ() {
    if (quiz.i >= quiz.qs.length) return renderResult();
    var q = quiz.qs[quiz.i];
    app.innerHTML = progHTML() + q.html;
    if (q.onMount) q.onMount();

    var box = app.querySelector('.opts');
    box.addEventListener('click', function (e) {
      var b = e.target.closest('.opt');
      if (!b || box.dataset.done) return;
      box.dataset.done = '1';
      answer(q, b);
    });
  }

  function answer(q, btn) {
    var okAnswer = btn.dataset.v === q.answer;
    Array.prototype.forEach.call(app.querySelectorAll('.opt'), function (o) {
      o.classList.add('done');
      if (o.dataset.v === q.answer) o.classList.add('right');
      else if (o === btn) o.classList.add('wrong');
    });

    (q.track || []).forEach(function (s) { mark(s, okAnswer); });
    if (okAnswer) quiz.score++;
    else if (q.missKey) quiz.missed.push(q.missKey);

    /* 答完之後，選項變成「點了會唸」。
       ㄇ／ㄈ 這種聽起來很像的，光是重播正確答案沒用——
       要能來回點兩個比較，才聽得出差在哪裡。 */
    var playable = 0;
    Array.prototype.forEach.call(app.querySelectorAll('.opt'), function (o) {
      var v = o.dataset.v;
      if (!SYM_MAP[v]) return;
      playable++;
      o.classList.add('playable');
      o.addEventListener('click', function () { window.Speech.saySym(v); });
    });

    var fb = el('<div class="fb ' + (okAnswer ? 'right' : 'wrong') + '">' +
      (okAnswer ? '✨ 答對了！' : '再看一次 —— 是 <span class="sym">' + esc(q.answerLabel || q.answer) + '</span>') +
      (!okAnswer && q.tipWith ? '<span class="tip">' + esc(tipFor(q.answer, btn.dataset.v) || q.tip || '') + '</span>'
                              : (q.tip ? '<span class="tip">' + esc(q.tip) + '</span>' : '')) +
      (!okAnswer && playable >= 2 ? '<span class="tip">👆 點下面的字可以再聽一次，兩個換著聽比較聽得出來</span>' : '') +
      '</div>');
    app.appendChild(fb);

    if (q.sayOnAnswer) q.sayOnAnswer();

    var row = el('<div class="btnrow"><button type="button" class="btn" id="nextQ">' +
                 (quiz.i === quiz.qs.length - 1 ? '看成績 →' : '下一題 →') + '</button></div>');
    app.appendChild(row);
    document.getElementById('nextQ').addEventListener('click', function () {
      quiz.i++; renderQ(); window.scrollTo(0, 0);
    });
  }

  function renderResult() {
    var s = quiz.score, t = quiz.qs.length;
    var face = s === t ? '🏆' : s >= t * 0.7 ? '😃' : s >= t * 0.4 ? '🙂' : '💪';
    var word = s === t ? '全部答對！' : s >= t * 0.7 ? '很不錯！' : s >= t * 0.4 ? '有進步空間' : '再練一次就會了';

    var missHTML = '';
    if (quiz.missed.length) {
      var uniq = quiz.missed.filter(function (v, i, a) { return a.indexOf(v) === i; });
      missHTML = '<p class="miss">要再看一下的：' +
        uniq.map(function (s) { return '<span class="sym">' + esc(s) + '</span>'; }).join('') + '</p>';
    }

    app.innerHTML =
      '<div class="result">' +
        '<div class="big">' + face + '</div>' +
        '<div class="score">' + s + ' / ' + t + '</div>' +
        '<p class="dim">' + word + '</p>' + missHTML +
      '</div>' +
      '<div class="btnrow">' +
        '<button type="button" class="btn" id="again">再玩一次</button>' +
        '<button type="button" class="btn ghost" id="home3">換一個遊戲</button>' +
      '</div>';

    document.getElementById('again').addEventListener('click', function () { startQuiz(quiz.game); window.scrollTo(0, 0); });
    document.getElementById('home3').addEventListener('click', function () { go('home'); });
  }

  /* 沒有語音的裝置：喇叭改成把字寫出來，不要靜靜地什麼都沒發生 */
  function speakerHTML(fallbackText) {
    return window.Speech.missing()
      ? '<button type="button" class="speaker" id="spk"><span class="txt">' + esc(fallbackText) + '</span></button>'
      : '<button type="button" class="speaker" id="spk">🔊</button>';
  }
  /* ms：喇叭「播放中」的動畫要維持多久。唸兩次的關卡要拉長，
     不然動畫早就停了聲音還在播，看起來像壞掉。 */
  function bindSpeaker(fn, ms) {
    var b = document.getElementById('spk');
    if (!b) return;
    b.addEventListener('click', function () {
      b.classList.add('playing'); fn();
      setTimeout(function () { b.classList.remove('playing'); }, ms || 900);
    });
    setTimeout(fn, 300);   // 進題目自動唸一次
  }

  function symOpt(s) {
    return '<button type="button" class="opt" data-v="' + esc(s) + '"><span class="sym">' + esc(s) + '</span></button>';
  }

  // ══════════════ 二、聽音找符號 ══════════════
  function qListen() {
    var pool = activeSyms();
    if (pool.length < 2) return null;
    var d = pick(pool);
    /* 干擾項盡量留在「已經學過」的範圍內：學了 4 個就只出 4 選 1，
       不要為了湊滿四個選項而放進他沒看過的符號。 */
    var d1 = Math.min(3, Math.max(1, pool.length - 1));
    var opts = shuffle([d.s].concat(distractors(d.s, d1)));

    return {
      key: 'listen:' + d.s,
      answer: d.s,
      track: [d.s],
      missKey: d.s,
      tipWith: true,
      tip: howRead(d),
      html: '<p class="ask">聽聽看，是哪一個？</p>' +
            speakerHTML(d.read || d.word) +
            '<div class="opts four">' + opts.map(symOpt).join('') + '</div>',
      onMount: function () { bindSpeaker(function () { window.Speech.saySym(d.s); }); },
      sayOnAnswer: function () { setTimeout(function () { window.Speech.saySym(d.s); }, 350); }
    };
  }

  // ══════════════ 三、看圖找符號 ══════════════
  function qPic() {
    var pool = activeSyms();
    if (pool.length < 2) return null;
    var d = pick(pool);

    /* 干擾符號不能剛好也出現在這個詞的注音裡，否則會有兩個正確答案。
       例：貓 ㄇㄠ，若干擾項是 ㄠ，那「裡面有哪個音」兩個都對。 */
    var block = {};
    d.zy.split('').forEach(function (ch) { if (SYM_MAP[ch]) block[ch] = 1; });
    delete block[d.s];

    /* 能拿來當干擾的，是「學過的」扣掉「答案本身」再扣掉「block（會造成雙正解的）」。
       只用 pool.length - 1 會算多：課本第一課才 ㄚㄅㄇㄠ 四個，出「爸爸」時
       ㄚ 被 block 掉，實際只剩兩個可用，湊第三個就會去抓還沒學過的符號。 */
    var act = activeSet();
    var avail = Object.keys(act).filter(function (s) {
      return s !== d.s && !block[s];
    }).length;
    var d2 = Math.min(3, Math.max(1, avail));
    var opts = shuffle([d.s].concat(distractors(d.s, d2, block)));

    /* 聲符問「開頭」；韻符不一定在開頭（鴨子是 ㄧㄚ），改問「裡面有」 */
    var isHead = d.t === 'c' && d.zy.charAt(0) === d.s;
    var ask = isHead
      ? '「' + d.word + '」的<span class="tgt">開頭</span>是哪一個音？'
      : '「' + d.word + '」<span class="tgt">裡面</span>有哪一個音？';

    return {
      key: 'pic:' + d.s,
      answer: d.s,
      track: [d.s],
      missKey: d.s,
      tipWith: false,
      tip: d.word + '　' + d.zy,
      html: '<div class="qpic">' + d.pic + '</div>' +
            '<p class="ask">' + ask + '</p>' +
            '<div class="opts four">' + opts.map(symOpt).join('') + '</div>',
      onMount: function () { setTimeout(function () { window.Speech.sayWord(d.word); }, 300); },
      sayOnAnswer: function () { setTimeout(function () { window.Speech.saySym(d.s); }, 350); }
    };
  }

  // ══════════════ 四、長得好像 ══════════════
  function qLook() {
    var act = activeSet();
    /* 只挑「兩個都學過」的那幾組，不然是在考沒教過的東西 */
    var pairs = LOOKALIKE.filter(function (p) {
      return p.syms.filter(function (s) { return act[s]; }).length >= 2;
    });
    if (!pairs.length) return null;

    var p = pick(pairs);
    var syms = shuffle(p.syms.filter(function (s) { return act[s]; }));
    var d = SYM_MAP[syms[0]];

    return {
      key: 'look:' + d.s,
      answer: d.s,
      track: [d.s],
      missKey: d.s,
      tipWith: true,
      tip: p.tip,
      /* 不把漢字寫在題目上：ㄝ／ㄟ／ㄥ 的 read 是空的，寫出來會變成
         「哪一個是『』的音」。統一用聽的，這關本來就是在練「聽到音、選對形」。 */
      html: '<p class="ask">這兩個長得很像，聽聽看是哪一個？</p>' +
            speakerHTML(d.read || d.word) +
            '<div class="opts ' + (syms.length > 2 ? 'three' : '') + '">' + shuffle(syms).map(symOpt).join('') + '</div>',
      onMount: function () { bindSpeaker(function () { window.Speech.saySym(d.s); }); },
      sayOnAnswer: function () { setTimeout(function () { window.Speech.saySym(d.s); }, 350); }
    };
  }

  // ══════════════ 五、聽起來好像 ══════════════
  function qSound() {
    var act = activeSet();
    var pairs = SOUNDALIKE.filter(function (p) {
      return p.syms.filter(function (s) { return act[s]; }).length >= 2;
    });
    if (!pairs.length) return null;

    var p = pick(pairs);
    var syms = shuffle(p.syms.filter(function (s) { return act[s]; }));
    var d = SYM_MAP[syms[0]];

    return {
      key: 'sound:' + d.s,
      answer: d.s,
      track: [d.s],
      missKey: d.s,
      tipWith: true,
      tip: p.tip,
      html: '<p class="ask">仔細聽，是哪一個？</p>' +
            speakerHTML(d.read || d.word) +
            '<div class="opts">' + shuffle(syms).map(symOpt).join('') + '</div>',
      onMount: function () { bindSpeaker(function () { window.Speech.saySym(d.s); }); },
      sayOnAnswer: function () { setTimeout(function () { window.Speech.saySym(d.s); }, 350); }
    };
  }

  // ══════════════ 六、拼拼看 ══════════════
  function qSpell() {
    var act = activeSet();
    /* 這個字用到的符號，必須每一個都學過 */
    var pool = SPELL.filter(function (x) {
      return x.need.every(function (s) { return act[s]; });
    });
    if (pool.length < 3) return null;

    var x = pick(pool);
    var others = shuffle(pool.filter(function (y) { return y.word !== x.word; })).slice(0, 3);

    /* 兩種問法交替：看注音選圖、看圖選注音。
       只做其中一種的話，孩子很快就變成在背圖案的位置。 */
    if (Math.random() < 0.5) {
      var opts = shuffle([x].concat(others));
      return {
        key: 'spell:' + x.word,
        answer: x.word,
        track: x.need,
        missKey: x.zy,
        tip: x.zy + ' 就是「' + x.word + '」',
        html: '<div class="zy big center" style="margin:.5rem 0 1rem">' + esc(x.zy) + '</div>' +
              '<p class="ask">拼起來是哪一個？</p>' +
              '<div class="opts four">' + opts.map(function (o) {
                return '<button type="button" class="opt" data-v="' + esc(o.word) + '">' +
                       '<span class="pic">' + o.pic + '</span>' +
                       '<span class="lbl">' + esc(o.word) + '</span></button>';
              }).join('') + '</div>',
        onMount: function () { setTimeout(function () { window.Speech.sayWord(x.word); }, 300); },
        sayOnAnswer: function () { setTimeout(function () { window.Speech.sayWord(x.word); }, 350); }
      };
    }

    var opts2 = shuffle([x].concat(others));
    return {
      key: 'spell2:' + x.word,
      answer: x.zy,
      track: x.need,
      missKey: x.zy,
      tip: '「' + x.word + '」要寫成 ' + x.zy,
      html: '<div class="qpic">' + x.pic + '</div>' +
            '<p class="ask">「<span class="tgt">' + esc(x.word) + '</span>」的注音是哪一個？</p>' +
            '<div class="opts">' + opts2.map(function (o) {
              return '<button type="button" class="opt" data-v="' + esc(o.zy) + '">' +
                     '<span class="zy">' + esc(o.zy) + '</span></button>';
            }).join('') + '</div>',
      onMount: function () { setTimeout(function () { window.Speech.sayWord(x.word); }, 300); },
      sayOnAnswer: function () { setTimeout(function () { window.Speech.sayWord(x.word); }, 350); }
    };
  }

  // ══════════════ 七、第幾聲 ══════════════
  function qTone() {
    var act = activeSet();
    var pool = TONES.filter(function (x) {
      return x.need.every(function (s) { return act[s]; }) &&
             x.words.filter(Boolean).length >= 2;
    });
    if (!pool.length) return null;

    var x = pick(pool);
    /* 答案一定要挑「有字」的聲調，沒有字就唸不出來 */
    var avail = [];
    x.words.forEach(function (w, i) { if (w) avail.push(i); });
    var ti = pick(avail);
    var answer = x.base + TONE_MARKS[ti];

    var opts = TONE_MARKS.map(function (m) { return x.base + m; });

    return {
      key: 'tone:' + answer,
      answer: answer,
      track: x.need,
      missKey: answer,
      tip: '聽到的是「' + x.words[ti] + '」，' + TONE_NAMES[ti] + '。',
      html: '<p class="ask">聽到的是哪一個？</p>' +
            '<p class="center small dim" style="margin:-.6rem 0 .8rem">會唸兩次，聽不清楚可以再按喇叭</p>' +
            speakerHTML(x.words[ti]) +
            '<div class="opts four">' + opts.map(function (o, i) {
              return '<button type="button" class="opt" data-v="' + esc(o) + '">' +
                     '<span class="zy">' + esc(o) + '</span>' +
                     '<span class="lbl">' + TONE_NAMES[i] + '</span></button>';
            }).join('') + '</div>',
      /* 這一關唸的是單個漢字，一個音節太短，聽一次分不出聲調。
         唸兩次、中間停一下，而且比其他關再慢一點。 */
      onMount: function () { bindSpeaker(function () { window.Speech.sayWord(x.words[ti], toneOpt()); }, 2600); },
      sayOnAnswer: function () { setTimeout(function () { window.Speech.sayWord(x.words[ti], toneOpt()); }, 350); }
    };
  }

  /* 第幾聲專用的發音設定：在家長設定的語速之上再放慢一成五，並唸兩次。
     下限 0.3 —— 合成語音再低下去會糊掉，反而更難聽出聲調。 */
  function toneOpt() {
    return {
      repeat: 2,
      gap: 650,
      rate: Math.max(0.3, (window.Speech.cfg.rate || 0.7) * 0.85)
    };
  }

  // ══════════════ 怎麼寫：看筆順 → 自己描 ══════════════
  var WRITE_ROUND = 5;
  var wq = null;   // {syms, i, stage, tracer, cancel}

  function startWrite() {
    var pool = activeSyms().filter(function (d) { return window.STROKES && window.STROKES[d.s]; });
    if (!pool.length) { go('home'); return; }
    wq = { syms: shuffle(pool).slice(0, WRITE_ROUND), i: 0, cancel: null };
    renderWrite();
  }

  function renderWrite() {
    if (wq.i >= wq.syms.length) return renderWriteResult();
    var d = wq.syms[wq.i];
    var n = window.STROKES[d.s].length;

    app.innerHTML =
      '<div class="prog"><div class="bar-track"><div class="bar-fill" style="width:' +
        Math.round(wq.i / wq.syms.length * 100) + '%"></div></div>' +
        '<span class="cnt">' + (wq.i + 1) + ' / ' + wq.syms.length + '</span></div>' +
      '<p class="wsym">' + esc(d.s) + '<small>' + n + ' 畫</small></p>' +
      '<div class="wstage" id="wstage"></div>' +
      '<p class="wtip" id="wtip">看一次它怎麼寫</p>' +
      '<div class="btnrow">' +
        '<button type="button" class="btn ghost" id="wreplay">🔁 再看一次</button>' +
        '<button type="button" class="btn" id="wgo">✏️ 換我寫</button>' +
      '</div>';

    var stage = window.Write.makeStage(d.s);
    document.getElementById('wstage').appendChild(stage.svg);
    wq.stage = stage;

    var tip = document.getElementById('wtip');
    var replay = document.getElementById('wreplay');
    var goBtn = document.getElementById('wgo');

    /* 播放整個字的筆順。stopPlay 是總開關——animate 的 cancel 只管當下那一筆，
       筆與筆之間還有一個 setTimeout，不擋掉的話「跳過動畫」會有殘影繼續冒出來。 */
    function playAll(cb) {
      if (wq.stopPlay) wq.stopPlay();
      stage.done.innerHTML = ''; stage.active.innerHTML = ''; stage.hint.innerHTML = '';
      var k = 0, stopped = false, timer = null;
      wq.stopPlay = function () {
        stopped = true;
        if (timer) clearTimeout(timer);
        if (wq.cancel) { wq.cancel(); wq.cancel = null; }
      };
      (function step() {
        if (stopped) return;
        if (k >= n) { wq.cancel = null; if (cb) cb(); return; }
        window.Write.showStart(stage, k);
        wq.cancel = window.Write.animate(stage, k, 1.15, function () {
          if (stopped) return;
          stage.hint.innerHTML = '';
          k++;
          timer = setTimeout(step, 220);
        });
      })();
    }

    replay.addEventListener('click', function () {
      tip.className = 'wtip'; tip.textContent = '看一次它怎麼寫';
      playAll(function () { tip.textContent = '換你寫寫看'; });
    });

    /* 不鎖這顆按鈕：孩子可能已經會了，不該逼他把動畫看完 */
    goBtn.addEventListener('click', function () { beginTrace(d, stage, tip, replay, goBtn); });

    window.Speech.saySym(d.s);
    playAll(function () { tip.textContent = '換你寫寫看'; });
  }

  function beginTrace(d, stage, tip, replay, goBtn) {
    if (wq.stopPlay) { wq.stopPlay(); wq.stopPlay = null; }
    stage.done.innerHTML = ''; stage.active.innerHTML = ''; stage.hint.innerHTML = '';
    goBtn.disabled = true;
    replay.textContent = '🔁 先看一次';

    wq.tracer = window.Write.trace(stage, {
      onStroke: function (i, total) {
        tip.className = 'wtip';
        tip.innerHTML = '從 <span class="num">' + (i + 1) + '</span> 開始，用手指描過去' +
                        (total > 1 ? '（第 ' + (i + 1) + ' 畫，共 ' + total + ' 畫）' : '');
      },
      onMiss: function (why) {
        tip.className = 'wtip oops';
        tip.textContent = why === 'start' ? '要從閃爍的點開始喔' : '沒有描完，再試一次';
      },
      onDone: function () {
        tip.className = 'wtip good';
        tip.textContent = '✨ 寫好了！';
        mark(d.s, true);
        setTimeout(function () { wq.i++; renderWrite(); window.scrollTo(0, 0); }, 900);
      }
    });
  }

  function renderWriteResult() {
    app.innerHTML =
      '<div class="result"><div class="big">✏️</div>' +
        '<div class="score">' + wq.syms.length + ' 個字都寫過了</div>' +
        '<p class="dim">' + wq.syms.map(function (d) { return d.s; }).join('、') + '</p>' +
      '</div>' +
      '<div class="btnrow">' +
        '<button type="button" class="btn" id="wagain">再練幾個</button>' +
        '<button type="button" class="btn ghost" id="whome">換一個遊戲</button>' +
      '</div>';
    document.getElementById('wagain').addEventListener('click', function () { startWrite(); window.scrollTo(0, 0); });
    document.getElementById('whome').addEventListener('click', function () { go('home'); });
  }

  // ══════════════ 家長設定 ══════════════
  var panel = document.getElementById('panel');
  document.getElementById('teacher').addEventListener('click', function () {
    buildPanel();
    panel.hidden = false;
  });
  document.getElementById('closePanel').addEventListener('click', function () { panel.hidden = true; });
  panel.addEventListener('click', function (e) { if (e.target === panel) panel.hidden = true; });

  function buildPanel() {
    var sel = document.getElementById('voiceSel');
    var vs = window.Speech.voices();
    sel.innerHTML = vs.length
      ? vs.map(function (v) {
          return '<option value="' + esc(v.name) + '"' + (v.name === cfg.voice ? ' selected' : '') + '>' +
                 esc(v.name) + '（' + esc(v.lang) + '）</option>';
        }).join('')
      : '<option value="">找不到中文語音</option>';

    /* 錯得比對得多、而且錯過兩次以上的，才列出來當「要複習的」 */
    var weak = Object.keys(stats).filter(function (s) {
      return SYM_MAP[s] && stats[s].w >= 2 && stats[s].w > stats[s].r;
    }).sort(function (a, b) { return stats[b].w - stats[a].w; });

    var list = document.getElementById('reviewList');
    var hint = document.getElementById('reviewHint');
    if (weak.length) {
      /* 只列前十個。全部列出來會有三十幾個，等於沒有重點——
         家長要的是「今天先陪他看這幾個」，不是一份完整清單。 */
      var top = weak.slice(0, 10);
      hint.textContent = weak.length > top.length
        ? '錯得最多的前十個（總共 ' + weak.length + ' 個），可以在「認識符號」裡再看一次：'
        : '這幾個錯得比較多，可以在「認識符號」裡再看一次：';
      list.innerHTML = top.map(function (s) {
        return '<span class="r">' + esc(s) + '<small>錯' + stats[s].w + '</small></span>';
      }).join('');
    } else {
      hint.textContent = '還沒有需要特別複習的。答錯的會累積在這裡。';
      list.innerHTML = '';
    }
  }

  document.getElementById('voiceSel').addEventListener('change', function (e) {
    cfg.voice = e.target.value; window.Speech.cfg.voice = cfg.voice; save(KEY_CFG, cfg);
  });
  /* 滑桿旁邊顯示文字而不是數字：「0.7」對家長沒有意義，「慢」有 */
  function rateName(v) {
    return v <= 0.5 ? '最慢' : v <= 0.65 ? '很慢' : v <= 0.8 ? '慢' : v <= 0.95 ? '正常' : '快';
  }
  var rate = document.getElementById('rate');
  rate.value = cfg.rate || 0.7;
  document.getElementById('rateVal').textContent = rateName(+rate.value);
  rate.addEventListener('input', function (e) {
    cfg.rate = +e.target.value; window.Speech.cfg.rate = cfg.rate;
    document.getElementById('rateVal').textContent = rateName(cfg.rate);
    save(KEY_CFG, cfg);
  });
  /* 放開滑桿就唸一次給你聽，不然得自己去按試聽才知道調成什麼樣 */
  rate.addEventListener('change', function () { window.Speech.saySym('ㄅ'); });
  var modeSel = document.getElementById('modeSel');
  modeSel.value = cfg.mode || 'moe';
  modeSel.addEventListener('change', function (e) {
    cfg.mode = e.target.value;
    window.Speech.cfg.mode = cfg.mode;
    save(KEY_CFG, cfg);
    window.Speech.saySym('ㄅ');          // 換了就立刻唸一次，不用再去按試聽
  });

  document.getElementById('testRow').addEventListener('click', function (e) {
    var b = e.target.closest('[data-test]');
    if (b) window.Speech.saySym(b.dataset.test);
  });
  document.getElementById('clearAll').addEventListener('click', function () {
    if (!confirm('要清掉所有練習紀錄嗎？「學到哪裡了」的設定會留著。')) return;
    stats = {}; known = {};
    save(KEY_STAT, stats); save(KEY_KNOWN, known);
    buildPanel();
    if (view === 'learn') { learnIdx = -1; renderLearn(); }
  });

  /* 語音是非同步載入的，載到之後首頁的警告要跟著更新 */
  window.Speech.onVoices(function () { if (view === 'home') renderHome(); });

  render();
})();
