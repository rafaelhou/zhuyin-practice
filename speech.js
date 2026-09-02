/* 發音 —— 教育部錄音為主，語音合成為輔
   ─────────────────────────────────────────────────────────────
   37 個符號用**教育部錄的真人讀音**（audio/*.wav，CC BY 4.0，
   見 build/convert-audio.js）。那就是標準唸法，不必去猜合成語音唸成什麼。

   其餘的還是得靠合成：代表詞（爸爸）、拼出來的字（爸）、四聲的字。
   這些是漢字，合成唸得準，而且加新題目不用再去錄音。

   兩個實測過的坑：
   1. 注音符號本身（'ㄅ'）**唸得出聲音**——量過 utterance 從 start 到 end
      的時間：空字串 0ms、'ㄅ' 1008ms、'玻' 1085ms，而且 'ㄅ' 有 boundary
      事件，不是被跳過。但「有聲音」不等於「唸對」：'ㄅㄅㄅㄅㄅㄅ' 只吐得出
      一個 charIndex 0 的 boundary，'玻玻玻玻玻玻' 是逐字六個，看得出引擎把
      注音符號當成另一類 token 在處理。**它到底唸成什麼，程式量不出來。**

      第一版因此保守地改唸本音漢字（ㄅ→玻、ㄉ→德），但實際聽過的人回報
      「聽起來很怪」——唸漢字像在唸一個字而不是在唸符號，ㄋ 的「訥」、
      ㄘ 的「疵」這種冷僻字更突兀。所以改成**三種唸法可切換**（見 symText），
      預設唸符號本身，由聽得到的人決定哪一種對。
      **這類「機器量不出來、只有人耳判斷得了」的事，就該做成選項讓人選，
      不要硬挑一個然後假裝驗證過了。**
   2. 有些裝置只裝了英文語音、沒有中文語音。voices 是非同步載入的，
      要等載到東西之後才判斷，否則會在載入前誤報。
   ───────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var voices = [];
  var cfg = { voice: '', rate: 0.7, mode: 'moe' };
  var listeners = [];

  function isZh(v) { return /^zh/i.test(v.lang); }
  function isTW(v) { return /^zh[-_]?(TW|Hant|HK)/i.test(v.lang); }

  function refresh() {
    if (!('speechSynthesis' in window)) return;
    voices = speechSynthesis.getVoices() || [];
    listeners.forEach(function (f) { try { f(); } catch (e) {} });
  }

  function zhVoices() { return voices.filter(isZh); }

  /* 只有在「已經載到語音、但裡面沒有中文」時才算缺，避免載入前誤報 */
  function missing() {
    return voices.length > 0 && !voices.some(isZh);
  }

  function pick() {
    if (cfg.voice) {
      var m = voices.filter(function (v) { return v.name === cfg.voice; })[0];
      if (m) return m;
    }
    return voices.filter(isTW)[0] || zhVoices()[0] || null;
  }

  /* opt.repeat：唸幾次，opt.gap：中間隔多久（毫秒）。
     「第幾聲」那一關唸的是單個漢字，一個音節再怎麼放慢也就半秒，
     而那一關偏偏是純聽力——聽一次根本來不及分辨聲調，所以要唸兩次。
     用 onend 接續而不是 setTimeout 排程：say() 開頭會 cancel，
     排程的話第二次可能反而把第一次砍掉。 */
  function say(text, opt) {
    if (!('speechSynthesis' in window) || !text) return false;
    opt = opt || {};
    var times = Math.max(1, opt.repeat || 1);
    var gap = opt.gap || 500;
    var done = 0;

    speechSynthesis.cancel();

    function once() {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW';
      u.rate = opt.rate || cfg.rate;
      var v = pick();
      if (v) u.voice = v;
      if (times > 1) {
        u.onend = function () {
          done++;
          if (done < times) setTimeout(once, gap);
        };
      }
      speechSynthesis.speak(u);
    }
    once();
    return true;
  }

  /* 唸一個注音符號。三種唸法，家長可以在設定裡換——
     因為「哪一種聽起來才像老師唸的」只有人耳判斷得出來，程式量不出來。

       sym  唸符號本身「ㄅ」。實測引擎確實會發聲（見檔頭），
            而且 ㄝㄟㄥ 這種沒有安全漢字的符號也唸得出來。
       char 唸本音漢字「玻」。讀音確定，但聽起來像在唸一個字而不是符號，
            而且 ㄋ 的「訥」、ㄘ 的「疵」這種冷僻字會很突兀。
       both 唸「ㄅ，爸爸」。符號配代表詞，接近老師帶讀的方式。 */
  function symText(sym) {
    var d = window.SYM_MAP && window.SYM_MAP[sym];
    if (!d) return '';
    switch (cfg.mode) {
      case 'char': return d.read || d.word;
      case 'both': return d.s + '，' + d.word;
      default:     return d.s;
    }
  }

  /* 教育部錄的真人讀音（audio/<碼點>.wav，見 build/convert-audio.js）。
     這是預設，因為它就是標準讀音，不必去猜合成語音把符號唸成什麼。
     只有 37 個符號有錄音；代表詞、拼出來的字、四聲那些還是得靠合成。 */
  var clips = {};
  function playClip(sym, opt) {
    var cp = sym.charCodeAt(0).toString(16);
    var a = clips[cp];
    if (!a) {
      a = clips[cp] = new Audio('audio/' + cp + '.wav');
      a.preload = 'auto';
    }
    try {
      a.currentTime = 0;
      /* 直接照設定的速度放。原本這裡是 cfg.rate + 0.15，等於預設就用原速，
         滑桿調慢也感覺不出來——那個 +0.15 是錯的。
         preservesPitch 讓放慢之後音高不變，不然會變成低沉的怪腔。 */
      /* 下限要跟滑桿的 min 一致（0.4）。原本這裡卡在 0.5，
         滑桿拉到最慢也只會播 0.5 倍速——設定拉得到、實際卻做不到的落差最難察覺。 */
      var r = Math.max(0.4, Math.min(1.3, (opt && opt.rate) || cfg.rate));
      a.preservesPitch = true;
      a.mozPreservesPitch = true;
      a.webkitPreservesPitch = true;
      a.playbackRate = r;
      var p = a.play();
      /* 檔案不在、或瀏覽器擋自動播放時退回合成語音，不要靜靜地沒聲音 */
      if (p && p.catch) p.catch(function () { say(symText(sym), opt); });
      return true;
    } catch (e) {
      return say(symText(sym), opt);
    }
  }

  function saySym(sym, opt) {
    var d = window.SYM_MAP && window.SYM_MAP[sym];
    if (!d) return false;
    if (cfg.mode === 'moe') return playClip(sym, opt);
    var t = symText(sym);
    if (!t) return false;
    return say(t, opt);
  }

  /* 唸「拼出來的音」：注音字串唸不出來，改唸對應的漢字 */
  function sayWord(word, opt) { return say(word, opt); }

  window.Speech = {
    say: say,
    saySym: saySym,
    symText: symText,
    sayWord: sayWord,
    missing: missing,
    voices: function () { return zhVoices(); },
    cfg: cfg,
    onVoices: function (f) { listeners.push(f); f(); },
    /* 音檔也要一起停：只 cancel 語音合成的話，切換畫面時錄音還會繼續播 */
    cancel: function () {
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      for (var k in clips) if (clips.hasOwnProperty(k)) {
        try { clips[k].pause(); clips[k].currentTime = 0; } catch (e) {}
      }
    }
  };

  if ('speechSynthesis' in window) {
    refresh();
    speechSynthesis.onvoiceschanged = refresh;
  }
})();
