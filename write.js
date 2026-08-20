/* 怎麼寫 —— 筆順動畫與描寫練習
   ─────────────────────────────────────────────────────────────
   筆順資料來自教育部開放部件（見 strokes.js），每一筆有兩份資料：
     d  輪廓（這一筆長什麼樣）
     t  中線（筆尖從哪走到哪）
     w  平均寬度

   動畫的原理：沿著中線畫一條粗線，再用輪廓當 clip-path 把它剪出形狀，
   然後用 stroke-dasharray 讓那條線「長出來」。線寬取 w×1.15 ——
   太細會露出沒填到的角落，太粗則會在起筆處先冒出一塊。

   描寫的判定：把中線等距取樣成一串檢查點，手指必須**依序**碰到每一個。
   依序是關鍵：只看「有沒有碰到」的話，在筆畫上來回亂抹也會過。
   容差放得很寬（比筆畫本身還寬），五歲的手指沒那麼準，
   這一關要練的是「從哪裡起筆、往哪個方向走」，不是寫得漂不漂亮。
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var VB = 1024;                 // 座標系
  var TOL = 135;                 // 一般檢查點的容差
  var TOL_START = 165;           // 起筆點放寬一點，不然孩子常常按不準就一直失敗
  var SAMPLE_STEP = 70;          // 檢查點的間距

  function el(tag, attrs) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) e.setAttribute(k, attrs[k]);
    return e;
  }

  /* 沿著折線等距取樣，回傳檢查點。
     track 有時只有兩個點（直線筆畫），所以一定要自己插值，不能直接拿原始點當檢查點。 */
  function sample(track, step) {
    var pts = [], i, L, n, j;
    if (track.length === 1) return [{ x: track[0][0], y: track[0][1] }];
    pts.push({ x: track[0][0], y: track[0][1] });
    for (i = 1; i < track.length; i++) {
      var x0 = track[i - 1][0], y0 = track[i - 1][1];
      var x1 = track[i][0], y1 = track[i][1];
      L = Math.hypot(x1 - x0, y1 - y0);
      n = Math.max(1, Math.round(L / step));
      for (j = 1; j <= n; j++) pts.push({ x: x0 + (x1 - x0) * j / n, y: y0 + (y1 - y0) * j / n });
    }
    return pts;
  }

  function trackLength(track) {
    var L = 0;
    for (var i = 1; i < track.length; i++) L += Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]);
    return L;
  }

  function polyPoints(track) {
    return track.map(function (p) { return p[0] + ',' + p[1]; }).join(' ');
  }

  /* 中線的兩端各往外延伸半個筆寬。
     楷體的撇捺有筆鋒，中線只到「筆畫中心」的兩端，尖端那一塊會填不到
     （實測 ㄔ 只覆蓋 87%）。反正外面有 clip 擋著，延伸不會溢出輪廓。 */
  function extend(track, w) {
    if (track.length < 2) return track;
    var t = track.map(function (p) { return [p[0], p[1]] });
    var d = w * 0.5;
    function push(from, to, out) {
      var dx = to[0] - from[0], dy = to[1] - from[1];
      var L = Math.hypot(dx, dy) || 1;
      out[0] = to[0] + dx / L * d;
      out[1] = to[1] + dy / L * d;
    }
    var head = [0, 0], tail = [0, 0];
    push(t[1], t[0], head);
    push(t[t.length - 2], t[t.length - 1], tail);
    return [head].concat(t, [tail]);
  }

  /* ── 建立畫布 ───────────────────────────────────────── */
  function makeStage(sym, opts) {
    opts = opts || {};
    var strokes = (window.STROKES || {})[sym];
    var svg = el('svg', { viewBox: '0 0 ' + VB + ' ' + VB, class: 'wsvg' });
    svg.setAttribute('aria-label', '注音符號 ' + sym + ' 的筆順');

    /* 田字格：幫孩子定位，也讓「這一撇要落在哪」有參照 */
    svg.appendChild(el('rect', { x: 8, y: 8, width: VB - 16, height: VB - 16, class: 'wgrid-box' }));
    svg.appendChild(el('line', { x1: VB / 2, y1: 8, x2: VB / 2, y2: VB - 8, class: 'wgrid-line' }));
    svg.appendChild(el('line', { x1: 8, y1: VB / 2, x2: VB - 8, y2: VB / 2, class: 'wgrid-line' }));

    var defs = el('defs', {});
    svg.appendChild(defs);

    /* 淡淡的整個字，當作描寫時的底 */
    var ghost = el('g', { class: 'wghost' });
    if (strokes) strokes.forEach(function (st) { ghost.appendChild(el('path', { d: st.d })); });
    svg.appendChild(ghost);

    var done = el('g', { class: 'wdone' });
    svg.appendChild(done);

    var active = el('g', { class: 'wactive' });
    svg.appendChild(active);

    var ink = el('path', { class: 'wink', d: '' });
    svg.appendChild(ink);

    var hint = el('g', { class: 'whint' });
    svg.appendChild(hint);

    return { svg: svg, defs: defs, ghost: ghost, done: done, active: active, ink: ink, hint: hint, strokes: strokes, sym: sym };
  }

  /* 把某一筆「畫完」的樣子放進 done 群組 */
  function paintDone(stage, i) {
    stage.done.appendChild(el('path', { d: stage.strokes[i].d }));
  }

  /* 播放第 i 筆的動畫，結束後呼叫 cb */
  function animate(stage, i, speed, cb) {
    var st = stage.strokes[i];
    var uid = 'wclip-' + Math.random().toString(36).slice(2, 8);

    var cp = el('clipPath', { id: uid });
    cp.appendChild(el('path', { d: st.d }));
    stage.defs.appendChild(cp);

    var g = el('g', { 'clip-path': 'url(#' + uid + ')' });
    var line = el('polyline', {
      points: polyPoints(extend(st.t, st.w)),
      fill: 'none',
      'stroke-width': Math.round(st.w * 1.15),
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      class: 'wgrow'
    });
    g.appendChild(line);
    stage.active.appendChild(g);

    var L = trackLength(extend(st.t, st.w));
    var dur = Math.max(420, L * (speed || 1.15));
    line.style.strokeDasharray = L;
    line.style.strokeDashoffset = L;
    line.getBoundingClientRect();          // 強制 reflow，不然 transition 不會跑
    line.style.transition = 'stroke-dashoffset ' + dur + 'ms linear';
    line.style.strokeDashoffset = '0';

    var t = setTimeout(function () {
      /* 動畫收尾：把這一筆換成填滿的實體，避免 clip 邊緣殘留鋸齒 */
      if (g.parentNode) g.parentNode.removeChild(g);
      if (cp.parentNode) cp.parentNode.removeChild(cp);
      paintDone(stage, i);
      if (cb) cb();
    }, dur + 60);

    return function cancel() {
      clearTimeout(t);
      if (g.parentNode) g.parentNode.removeChild(g);
      if (cp.parentNode) cp.parentNode.removeChild(cp);
    };
  }

  /* 起筆提示：一個會呼吸的圓點加上筆序號 */
  function showStart(stage, i) {
    stage.hint.innerHTML = '';
    var st = stage.strokes[i];
    var p = st.t[0];
    stage.hint.appendChild(el('circle', { cx: p[0], cy: p[1], r: 46, class: 'wstart' }));
    var tx = el('text', { x: p[0], y: p[1] + 15, class: 'wstartn' });
    tx.textContent = (i + 1);
    stage.hint.appendChild(tx);
  }
  function clearHint(stage) { stage.hint.innerHTML = ''; }

  /* 把當前這一筆用淺色描出來，讓孩子知道現在要寫哪一筆 */
  function showTarget(stage, i) {
    var old = stage.active.querySelector('.wtarget');
    if (old) old.parentNode.removeChild(old);
    stage.active.appendChild(el('path', { d: stage.strokes[i].d, class: 'wtarget' }));
  }

  /* ── 描寫 ────────────────────────────────────────────── */
  function trace(stage, opts) {
    opts = opts || {};
    var i = 0;                 // 目前第幾筆
    var checks = null;         // 這一筆的檢查點
    var nextIdx = 0;
    var drawing = false;
    var inkPts = [];

    function startStroke() {
      if (i >= stage.strokes.length) { if (opts.onDone) opts.onDone(); return; }
      checks = sample(stage.strokes[i].t, SAMPLE_STEP);
      nextIdx = 0;
      showTarget(stage, i);
      showStart(stage, i);
      if (opts.onStroke) opts.onStroke(i, stage.strokes.length);
    }

    function toSvg(ev) {
      var r = stage.svg.getBoundingClientRect();
      return {
        x: (ev.clientX - r.left) / r.width * VB,
        y: (ev.clientY - r.top) / r.height * VB
      };
    }

    function down(ev) {
      if (i >= stage.strokes.length) return;
      var p = toSvg(ev);
      /* 起點沒對就不算開始——「從哪裡起筆」正是這一關在教的事 */
      if (Math.hypot(p.x - checks[0].x, p.y - checks[0].y) > TOL_START) {
        if (opts.onMiss) opts.onMiss('start');
        return;
      }
      drawing = true;
      inkPts = [p];
      nextIdx = 1;
      stage.ink.setAttribute('d', 'M' + p.x + ' ' + p.y);
      clearHint(stage);
      try { stage.svg.setPointerCapture(ev.pointerId); } catch (e) {}
      ev.preventDefault();
    }

    function move(ev) {
      if (!drawing) return;
      var p = toSvg(ev);
      inkPts.push(p);
      stage.ink.setAttribute('d', 'M' + inkPts.map(function (q) { return q.x + ' ' + q.y; }).join('L'));
      /* 依序通過檢查點。允許一次跨過好幾個（手指快的時候），
         但不能跳過還沒碰到的前一個——所以只從 nextIdx 往後推進。 */
      while (nextIdx < checks.length &&
             Math.hypot(p.x - checks[nextIdx].x, p.y - checks[nextIdx].y) <= TOL) {
        nextIdx++;
      }
      if (nextIdx >= checks.length) finish(true);
      ev.preventDefault();
    }

    function up() {
      if (!drawing) return;
      finish(nextIdx >= checks.length);
    }

    function finish(ok) {
      drawing = false;
      stage.ink.setAttribute('d', '');
      var t = stage.active.querySelector('.wtarget');
      if (t) t.parentNode.removeChild(t);
      if (ok) {
        paintDone(stage, i);
        i++;
        if (i >= stage.strokes.length) {
          clearHint(stage);
          if (opts.onDone) opts.onDone();
        } else {
          startStroke();
        }
      } else {
        if (opts.onMiss) opts.onMiss('incomplete');
        startStroke();       // 同一筆重來
      }
    }

    stage.svg.addEventListener('pointerdown', down);
    stage.svg.addEventListener('pointermove', move);
    stage.svg.addEventListener('pointerup', up);
    stage.svg.addEventListener('pointercancel', up);

    startStroke();

    return {
      reset: function () {
        i = 0; drawing = false;
        stage.done.innerHTML = ''; stage.active.innerHTML = ''; stage.ink.setAttribute('d', '');
        startStroke();
      },
      /* 給自動測試用：直接餵一串座標，回傳有沒有過 */
      _feed: function (pts) {
        var r = stage.svg.getBoundingClientRect();
        function ev(p) {
          return { clientX: r.left + p.x / VB * r.width, clientY: r.top + p.y / VB * r.height,
                   pointerId: 1, preventDefault: function () {} };
        }
        down(ev(pts[0]));
        for (var k = 1; k < pts.length; k++) move(ev(pts[k]));
        var wasDrawing = drawing;
        up();
        return { started: wasDrawing || !drawing, stroke: i };
      },
      get index() { return i; }
    };
  }

  window.Write = {
    makeStage: makeStage,
    animate: animate,
    trace: trace,
    showStart: showStart,
    showTarget: showTarget,
    paintDone: paintDone,
    sample: sample,
    VB: VB
  };
})();
