/* مزامنة بين الموبايل والكمبيوتر.
   البيانات بتفضل محفوظة على الجهاز، وبتتنسخ كمان في مكان مشترك عشان تظهر على الجهازين.
   تصميم وتطوير: محمد طه · جميع الحقوق محفوظة */
(function () {
  var CFG = window.APP_SYNC || {};
  if (!CFG.col) return;
  var BASE = CFG.base, KEY = CFG.key, COL = CFG.col, DOC = CFG.doc || 'main';
  var PREFIX = CFG.prefix || '', KEYS = CFG.keys || [];
  var MAXLEN = CFG.maxLen || 300000, POLL = CFG.pollMs || 30000;
  var LS_DEV = 'appsync.dev';
  var LS_AT = 'appsync.' + COL + '.at';
  var LS_SENT = 'appsync.' + COL + '.sent';
  var LS_BOOT = 'appsync.' + COL + '.boot';
  var chip = null, chipTimer = null, wTimer = null, applying = false, pushing = false, pending = false, panel = null;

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
  function busy() {
    try {
      var a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
      if (document.querySelector('.sheet.on, .sheet.open, .sheet.show, dialog[open], .modal.on, .modal.show')) return true;
    } catch (e) {}
    return false;
  }

  function ui(msg, sticky, onClick) {
    if (!document.body) return;
    if (!chip) {
      chip = document.createElement('div');
      chip.setAttribute('dir', 'rtl');
      chip.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483000;font:12px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:rgba(28,34,38,.84);color:#fff;padding:4px 10px;border-radius:999px;opacity:0;transition:opacity .25s;pointer-events:none;max-width:70vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 8px rgba(0,0,0,.18)';
      document.body.appendChild(chip);
    }
    chip.textContent = msg;
    chip.style.opacity = '1';
    chip.style.pointerEvents = onClick ? 'auto' : 'none';
    chip.style.cursor = onClick ? 'pointer' : 'default';
    chip.onclick = onClick || null;
    if (chipTimer) clearTimeout(chipTimer);
    if (!sticky) chipTimer = setTimeout(function () { chip.style.opacity = '0'; }, 1800);
  }

  function ask(remote, rat, raw) {
    if (panel || !document.body) return;
    panel = document.createElement('div');
    panel.setAttribute('dir', 'rtl');
    panel.style.cssText = 'position:fixed;inset:auto 10px 10px 10px;z-index:2147483001;background:#1f262a;color:#fff;border-radius:14px;padding:12px 14px;font:13px/1.7 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
    var t = document.createElement('div');
    t.textContent = 'الجهاز ده فيه بيانات، وفيه بيانات تانية متزامنة من جهاز تاني. تحب نعمل إيه؟';
    panel.appendChild(t);
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:10px';
    var b1 = document.createElement('button');
    b1.textContent = 'استخدم نسخة السحابة';
    b1.style.cssText = 'flex:1;padding:9px 10px;border:0;border-radius:9px;background:#0c7a6b;color:#fff;font:13px inherit;cursor:pointer';
    b1.onclick = function () {
      try { setS('appsync.' + COL + '.backup', JSON.stringify(collect().data)); } catch (e) {}
      var body = JSON.stringify({ fields: { at: { integerValue: String(Date.now()) }, dev: { stringValue: 'bak-' + dev() }, data: { stringValue: JSON.stringify(collect().data) } } });
      fetch(BASE + '/' + COL + '/bak-' + dev() + '?key=' + KEY, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: body }).catch(function () {});
      panel.remove(); panel = null;
      apply(remote); setN(LS_AT, rat); setS(LS_SENT, raw);
      location.reload();
    };
    var b2 = document.createElement('button');
    b2.textContent = 'ارفع بيانات الجهاز';
    b2.style.cssText = 'flex:1;padding:9px 10px;border:0;border-radius:9px;background:#3a444a;color:#fff;font:13px inherit;cursor:pointer';
    b2.onclick = function () { panel.remove(); panel = null; setS(LS_SENT, ''); push(true); ui('تم رفع بيانات الجهاز ✓'); };
    row.appendChild(b1); row.appendChild(b2);
    panel.appendChild(row);
    document.body.appendChild(panel);
  }

  function push(silent) {
    if (pushing) { pending = true; return; }
    var c = collect();
    if (c.size === 0) return;
    var raw = JSON.stringify(c.data);
    if (raw === getS(LS_SENT)) return;
    pushing = true;
    var at = Date.now();
    var body = JSON.stringify({ fields: { at: { integerValue: String(at) }, dev: { stringValue: dev() }, data: { stringValue: raw } } });
    fetch(BASE + '/' + COL + '/' + DOC + '?key=' + KEY, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: body })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function () {
        setN(LS_AT, at); setS(LS_SENT, raw); pushing = false;
        if (!silent) ui('اتحفظ على السحابة ✓');
        if (pending) { pending = false; push(true); }
      })
      .catch(function () {
        pushing = false;
        ui('مش قادر يحفظ دلوقتي — هيحاول تاني', false);
        setTimeout(function () { push(true); }, 20000);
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
  }

  function pull(first) {
    fetch(BASE + '/' + COL + '/' + DOC + '?key=' + KEY, { method: 'GET', cache: 'no-store' })
      .then(function (r) { return r.status === 404 ? null : r.json(); })
      .then(function (j) {
        if (!j) { if (collect().size > 0) push(true); return; }
        var f = j.fields || {};
        var rat = f.at && f.at.integerValue ? Number(f.at.integerValue) : 0;
        var raw = f.data && f.data.stringValue ? f.data.stringValue : '';
        if (!raw || rat <= getN(LS_AT)) return;
        var remote = {};
        try { remote = JSON.parse(raw) || {}; } catch (e) { return; }
        var loc = collect();
        if (loc.size > 0 && raw.length < loc.size * 0.5) { setS(LS_SENT, ''); push(true); return; }
        if (first && getN(LS_AT) === 0 && loc.size > 0) { ask(remote, rat, raw); return; }
        apply(remote); setN(LS_AT, rat); setS(LS_SENT, raw);
        if (busy()) ui('فيه تحديث من جهاز تاني — اضغط هنا', true, function () { location.reload(); });
        else { ui('جاري تحديث البيانات…'); setTimeout(function () { location.reload(); }, 500); }
      })
      .catch(function () {});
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
        wTimer = setTimeout(function () { push(false); }, 1200);
      } catch (e) {}
    };
  } catch (e) {}

  function start() {
    var boot = '';
    try { boot = sessionStorage.getItem(LS_BOOT) || ''; } catch (e) {}
    if (!boot) { try { sessionStorage.setItem(LS_BOOT, '1'); } catch (e) {} pull(true); }
    else pull(false);
    setInterval(function () { if (document.visibilityState === 'visible' && !panel) pull(false); }, POLL);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && !panel) pull(false); });
    window.addEventListener('online', function () { push(true); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
