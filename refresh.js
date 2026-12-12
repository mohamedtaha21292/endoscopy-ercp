/* زر «تحديث»: بيجيب آخر نسخة من السحابة وبيتأكد إن البرنامج نفسه محدّث.
   تصميم وتطوير: محمد طه · جميع الحقوق محفوظة */
(function () {
  var ID = 'rfBtn';
  function pill(msg) {
    var p = document.getElementById('rfToast');
    if (!p) {
      p = document.createElement('div');
      p.id = 'rfToast';
      p.setAttribute('dir', 'rtl');
      p.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:2147483000;font:12px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:rgba(28,34,38,.86);color:#fff;padding:5px 11px;border-radius:999px;transition:opacity .25s;box-shadow:0 2px 8px rgba(0,0,0,.18);max-width:72vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      document.body.appendChild(p);
    }
    p.textContent = msg;
    p.style.opacity = '1';
    clearTimeout(pill._t);
    pill._t = setTimeout(function () { p.style.opacity = '0'; }, 2400);
  }
  function add() {
    if (document.getElementById(ID) || !document.body) return;
    var b = document.createElement('button');
    b.id = ID;
    b.type = 'button';
    b.setAttribute('dir', 'rtl');
    b.textContent = '🔄 تحديث';
    b.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:2147483000;font:12px/1.6 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#fff;color:#1f262a;border:1px solid rgba(0,0,0,.16);padding:6px 12px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.18);cursor:pointer';
    b.onclick = function () {
      if (!navigator.onLine) { pill('مفيش إنترنت دلوقتي'); return; }
      try { sessionStorage.setItem('apprefresh', '1'); } catch (e) {}
      try { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }); } catch (e) {}
      b.textContent = '🔄 بيحدّث…';
      setTimeout(function () { location.reload(); }, 350);
    };
    document.body.appendChild(b);
  }
  function notice() {
    var f = '';
    try { f = sessionStorage.getItem('apprefresh') || ''; } catch (e) {}
    if (!f) return;
    try { sessionStorage.removeItem('apprefresh'); } catch (e) {}
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    setTimeout(function () { pill('تم التحديث ' + p(d.getHours()) + ':' + p(d.getMinutes())); }, 700);
  }
  function start() { add(); notice(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
