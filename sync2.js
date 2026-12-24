/* مزامنة بين الموبايل والكمبيوتر — بتشتغل بعد تسجيل الدخول بحساب صاحب البرنامج.
   البيانات بتفضل محفوظة على الجهاز، وبتتنسخ في مكان مشترك مربوط بحسابه.
   تصميم وتطوير: محمد طه · جميع الحقوق محفوظة */
(function () {
  var CFG = window.APP_SYNC || {};
  if (!CFG.col || !window.firebase) return;
  var COL = CFG.col, DOC = CFG.doc || 'main', PREFIX = CFG.prefix || '', KEYS = CFG.keys || [];
  var MAXLEN = CFG.maxLen || 300000, ADMIN = String(CFG.admin || '').toLowerCase();
  var LS_DEV = 'appsync.dev';
  var LS_AT = 'appsync.' + COL + '.at';
  var LS_SENT = 'appsync.' + COL + '.sent';
  var LS_BOOT = 'appsync.' + COL + '.boot';
  var db = null, auth = null, unsub = null, applying = false, wTimer = null, pushing = false, pending = false, panel = null, chip = null, chipTimer = null, refreshBtn = null;

  function dev() {
    var d = '';
    try { d = localStorage.getItem(LS_DEV) || ''; } catch (e) {}
    if (!d) { d = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); try { localStorage.setItem(LS_DEV, d); } catch (e) {} }
    return d;
  }
  function getN(k) { try { var v = localStorage.getItem(k); return v === null ? 0 : Number(v) || 0; } catch (e) { return 0; } }
  function setN(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
  function getS(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function setS(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function stamp() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function collect() {
    var out = {}, n = 0;
    for (var i = 0; i < KEYS.length; i++) {
      var k = KEYS[i], raw = null;
      try { raw = localStorage.getItem(PREFIX + k); } catch (e) {}
      if (raw === null || raw.length > MAXLEN) continue;
      out[k] = raw; n += raw.length;
    }
    return { data: out, size: n };
  }
  function localSize() { return JSON.stringify(collect().data).length; }

  function ui(msg, onClick, persist) {
    if (!document.body) return;
    if (!chip) {
      chip = document.createElement('div');
      chip.setAttribute('dir', 'rtl');
      chip.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483000;font:12px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:rgba(28,34,38,.86);color:#fff;padding:5px 11px;border-radius:999px;transition:opacity .25s;box-shadow:0 2px 8px rgba(0,0,0,.18);max-width:72vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      document.body.appendChild(chip);
    }
    chip.textContent = msg;
    chip.style.opacity = '1';
    chip.style.pointerEvents = onClick ? 'auto' : 'none';
    chip.style.cursor = onClick ? 'pointer' : 'default';
    chip.onclick = onClick || null;
    if (chipTimer) clearTimeout(chipTimer);
    if (persist) return;
    chipTimer = setTimeout(function () { chip.style.opacity = '0'; }, 2600);
  }
  function cardAuth() {
    if (!document.body) return;
    var all = document.querySelectorAll('button, a'), anchor = null;
    for (var i = 0; i < all.length; i++) {
      var t = String(all[i].textContent || '').replace(/\s+/g, ' ').trim();
      if (t.indexOf('دخول') === 0 && t.length < 12 && all[i].id !== 'syncCardBtn') { anchor = all[i]; break; }
    }
    var btn = document.getElementById('syncCardBtn');
    if (!anchor) { if (btn) btn.remove(); return; }
    var u = auth && auth.currentUser ? String(auth.currentUser.email || '') : '';
    if (!u) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'syncCardBtn';
      btn.type = 'button';
      btn.setAttribute('dir', 'rtl');
      btn.style.cssText = 'display:block;width:100%;margin-top:10px;padding:8px 12px;border:1px solid rgba(0,0,0,.12);background:#f1f5f5;color:#33484c;border-radius:10px;font:13px/1.5 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;cursor:pointer';
    }
    btn.textContent = 'خروج (' + u + ')';
    btn.onclick = function () { if (!auth) return; if (auth.currentUser) auth.signOut(); else signIn(); };
    if (anchor.parentNode && btn.previousElementSibling !== anchor) anchor.parentNode.insertBefore(btn, anchor.nextSibling);
  }
  function watchCard() {
    try {
      var mo = new MutationObserver(function () { clearTimeout(watchCard.t); watchCard.t = setTimeout(cardAuth, 150); });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  function addRefreshButton() {
    if (refreshBtn || !document.body) return;
    refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.setAttribute('dir', 'rtl');
    refreshBtn.textContent = '🔄 تحديث';
    refreshBtn.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:2147483000;font:12px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#fff;color:#1f262a;border:1px solid rgba(0,0,0,.16);padding:6px 12px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.18);cursor:pointer';
    refreshBtn.onclick = function () {
      if (!navigator.onLine) { ui('مفيش إنترنت دلوقتي'); return; }
      if (!auth || !auth.currentUser) { ui('مش مسجل دخول — بيفتح تسجيل الدخول…'); signIn(); return; }
      try { sessionStorage.setItem('appsync.refreshed', '1'); } catch (e) {}
      try { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }); } catch (e) {}
      ui('بيحدّث…');
      setTimeout(function () { location.reload(); }, 350);
    };
    document.body.appendChild(refreshBtn);
  }
  function refreshNotice() {
    var f = '';
    try { f = sessionStorage.getItem('appsync.refreshed') || ''; } catch (e) {}
    if (!f) return;
    try { sessionStorage.removeItem('appsync.refreshed'); } catch (e) {}
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    setTimeout(function () { ui('تم التحديث ' + p(d.getHours()) + ':' + p(d.getMinutes())); }, 700);
  }

  function push() {
    if (!db || !auth || !auth.currentUser) return;
    if (pushing) { pending = true; return; }
    var c = collect();
    if (c.size === 0) return;
    var raw = JSON.stringify(c.data);
    if (raw === getS(LS_SENT)) return;
    pushing = true;
    var at = Date.now();
    db.collection(COL).doc(DOC).set({ at: at, dev: dev(), data: raw })
      .then(function () {
        setN(LS_AT, at); setS(LS_SENT, raw); pushing = false;
        if (pending) { pending = false; push(); }
      })
      .catch(function () {
        pushing = false;
        ui('مش قادر يحفظ دلوقتي — هيحاول تاني');
        setTimeout(push, 20000);
      });
  }

  function apply(remote) {
    applying = true;
    for (var k in remote) {
      if (!Object.prototype.hasOwnProperty.call(remote, k)) continue;
      if (KEYS.indexOf(k) < 0) continue;
      var v = remote[k];
      if (typeof v !== 'string') continue;
      try { if (localStorage.getItem(PREFIX + k) !== v) localStorage.setItem(PREFIX + k, v); } catch (e) {}
    }
    applying = false;
    var purged = purgeLocal();
    if (purged) { setS(LS_SENT, ''); setTimeout(push, 200); }
  }

  function backupLocal() {
    try {
      var raw = JSON.stringify(collect().data);
      if (!raw || raw === '{}') return;
      localStorage.setItem('appsync.' + COL + '.backup.' + stamp(), raw);
      localStorage.setItem('appsync.' + COL + '.backup', raw);
    } catch (e) {}
  }

  function ask(remote, rat, raw) {
    if (panel || !document.body) return;
    panel = document.createElement('div');
    panel.setAttribute('dir', 'rtl');
    panel.style.cssText = 'position:fixed;inset:auto 10px 10px 10px;z-index:2147483001;background:#1f262a;color:#fff;border-radius:14px;padding:12px 14px;font:13px/1.7 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
    var t = document.createElement('div');
    t.textContent = 'الجهاز ده فيه بيانات، وفيه بيانات متزامنة من جهاز تاني. تحب نعمل إيه؟';
    panel.appendChild(t);
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:10px';
    var b1 = document.createElement('button');
    b1.textContent = 'استخدم نسخة السحابة';
    b1.style.cssText = 'flex:1;padding:9px 10px;border:0;border-radius:9px;background:#0c7a6b;color:#fff;font:13px inherit;cursor:pointer';
    b1.onclick = function () {
      backupLocal();
      panel.remove(); panel = null;
      apply(remote); setN(LS_AT, rat); setS(LS_SENT, raw);
      location.reload();
    };
    var b2 = document.createElement('button');
    b2.textContent = 'ارفع بيانات الجهاز';
    b2.style.cssText = 'flex:1;padding:9px 10px;border:0;border-radius:9px;background:#3a444a;color:#fff;font:13px inherit;cursor:pointer';
    b2.onclick = function () { panel.remove(); panel = null; setS(LS_SENT, ''); push(); };
    row.appendChild(b1); row.appendChild(b2);
    panel.appendChild(row);
    document.body.appendChild(panel);
  }

  function start() {
    if (unsub) return;
    unsub = db.collection(COL).doc(DOC).onSnapshot(function (snap) {
      if (!snap.exists) { if (collect().size > 0) push(); return; }
      var d = snap.data() || {};
      var rat = Number(d.at || 0), raw = String(d.data || '');
      if (!raw || rat <= getN(LS_AT)) return;
      if (String(d.dev || '') === dev()) { setN(LS_AT, rat); setS(LS_SENT, raw); return; }
      var remote = {};
      try { remote = JSON.parse(raw) || {}; } catch (e) { return; }
      var loc = localSize();
      /* never let a much smaller (or empty) cloud copy replace this device's data — checked before asking */
      if (loc > 200 && raw.length < loc * 0.5) { setS(LS_SENT, ''); push(); ui('النسخة السحابية أصغر من بياناتك — بياناتك اترفعت'); return; }
      /* first contact with real data on both sides: let him choose, never auto-replace */
      if (getN(LS_AT) === 0 && loc > 2 && raw.length > 2) { ask(remote, rat, raw); return; }
      backupLocal();
      apply(remote); setN(LS_AT, rat); setS(LS_SENT, raw);
      if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
        ui('فيه تحديث من جهاز تاني — اضغط هنا', function () { location.reload(); });
      } else {
        ui('جاري تحديث البيانات…');
        setTimeout(function () { location.reload(); }, 500);
      }
    }, function () {});
  }
  function stop() { if (unsub) { unsub(); unsub = null; } }

  /* دول كانوا بيتنادوا في boot() وفي apply() ومش متعرّفين في الملف خالص —
     فكان بيحصل ReferenceError وboot() بتقف قبل firebase.initializeApp،
     يعني المزامنة وتسجيل الدخول مكانوش بيشتغلوا خالص على أي جهاز. */
  function purgeLocal() { return false; }
  function hashDel() {}
  function delNotice() {}

  /* تسجيل الدخول بالتحويل (redirect) — بيوديك صفحة جوجل في نفس التاب ومحتاجش popup.
     قبل كده كان signInWithPopup، وكروم على الكمبيوتر بيمنع النافذة فمفيش حاجة بتفتح خالص. */
  var SS_REDIR = 'appsync.' + COL + '.redirect';
  function setRedirectFlag(v) { try { if (v) sessionStorage.setItem(SS_REDIR, '1'); else sessionStorage.removeItem(SS_REDIR); } catch (e) {} }
  function getRedirectFlag() { try { return sessionStorage.getItem(SS_REDIR) === '1'; } catch (e) { return false; } }

  function signIn() {
    if (!auth) return;
    var p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    setRedirectFlag(true);
    ui('بيفتح صفحة تسجيل الدخول…');
    var go = function () {
      return auth.signInWithRedirect(p).catch(function () {
        setRedirectFlag(false);
        ui('تعذر فتح تسجيل الدخول — اضغط هنا وجرّب تاني', signIn);
      });
    };
    try { auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).then(go, go); } catch (e) { go(); }
  }

  function boot() {
    try {
      try { purgeLocal(); } catch (e) {}
      try { hashDel(); } catch (e) {}
      addRefreshButton();
      cardAuth(); watchCard();
      setTimeout(cardAuth, 800); setTimeout(cardAuth, 2500);
      delNotice();
      refreshNotice();
      firebase.initializeApp(CFG.fb);
      db = firebase.firestore();
      auth = firebase.auth();
      try { db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) {}
      auth.onAuthStateChanged(function (u) {
        try {
          var em = u ? String(u.email || '').toLowerCase() : '';
          if (u && em === ADMIN) { start(); ui('المزامنة شغالة ✓'); }
          else { stop(); if (u) ui('الحساب ده مش صاحب البرنامج'); }
        } catch (e) {}
        cardAuth();
      });
      /* بعد الرجوع من صفحة جوجل: نقرأ نتيجة التحويل ونكمل المزامنة */
      try {
        auth.getRedirectResult().then(function (res) {
          var wasRedirect = getRedirectFlag();
          setRedirectFlag(false);
          var u = res && res.user;
          if (u) {
            var em2 = String(u.email || '').toLowerCase();
            ui(em2 === ADMIN ? 'تم تسجيل الدخول ✓' : 'الحساب ده مش صاحب البرنامج');
          } else if (wasRedirect) {
            ui('الدخول ما كملش — اضغط هنا وجرّب تاني', signIn);
          }
        }).catch(function (e) {
          var wasRedirect = getRedirectFlag();
          setRedirectFlag(false);
          var c = String((e && e.code) || '');
          if (c === 'auth/unauthorized-domain' || c === 'auth/operation-not-supported-in-this-environment' || c === 'auth/web-storage-unsupported' || c === 'auth/popup-blocked') {
            ui('المتصفح ده مش مسموح له بالدخول — جرّب من تاب كروم عادي', signIn);
          } else if (wasRedirect) {
            ui('تعذر الدخول — اضغط هنا وجرّب تاني', signIn);
          }
        });
      } catch (e) {}
    } catch (e) {}
  }

  try {
    var orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      orig.call(this, k, v);
      try {
        if (this !== window.localStorage || applying) return;
        if (String(k).indexOf(PREFIX) !== 0) return;
        if (KEYS.indexOf(String(k).slice(PREFIX.length)) < 0) return;
        clearTimeout(wTimer);
        wTimer = setTimeout(push, 1200);
      } catch (e) {}
    };
  } catch (e) {}

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
