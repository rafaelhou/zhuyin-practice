/* 發音 —— 瀏覽器內建的語音合成（Web Speech API）
   ─────────────────────────────────────────────────────────────
   為什麼不放音檔：37 個符號 ×（本音＋代表詞）＋ 30 個拼讀字＋四聲，
   要錄一百多個檔案；而且孩子念錯的字千奇百怪，用合成才能隨時加題目。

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
  var cfg = { voice: '', rate: 0.85, mode: 'sym' };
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

  function say(text, opt) {
    if (!('speechSynthesis' in window) || !text) return false;
    opt = opt || {};
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW';
    u.rate = opt.rate || cfg.rate;
    var v = pick();
    if (v) u.voice = v;
    speechSynthesis.speak(u);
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

  function saySym(sym, opt) {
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
    cancel: function () { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
  };

  if ('speechSynthesis' in window) {
    refresh();
    speechSynthesis.onvoiceschanged = refresh;
  }
})();
