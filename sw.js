/* ============================================================
   קובץ שירות — ניהול פניות ומשימות, תאגיד הרי נצרת

   העיקרון שמנחה את הקובץ הזה: טריות לפני מהירות.
   מערכת שבה שלושים ושמונה עובדים נתקעים על גרסה ישנה
   גרועה בהרבה ממערכת שנטענת חצי שניה לאט יותר.

   לכן:
   • הקובץ הראשי נטען תמיד מהרשת כשיש קליטה. המטמון
     משמש אך ורק כגיבוי כשאין רשת.
   • פניות לבסיס הנתונים ולאחסון התמונות אינן נוגעות
     במטמון כלל — אף פעם. פניה ישנה שתוצג מהמטמון היא
     נזק חמור בהרבה מטעינה איטית.
   • ספריות חיצוניות וגופנים נשמרים במטמון ומתרעננים
     ברקע. הם כמעט לעולם לא משתנים, והם מה שמאט את
     הפתיחה בשטח.
   • גרסה חדשה תופסת פיקוד מיד, בלי להמתין לסגירת
     כל הלשוניות.

   מילוט: פתיחת הכתובת עם ‎?sw=off‎ מבטלת את הרישום
   ומוחקת את כל המטמון. ראו גם את הקוד בקובץ הראשי.
   ============================================================ */

const SW_VERSION = '2026-11-26-1';
const SHELL_CACHE  = 'shell-' + SW_VERSION;
const ASSET_CACHE  = 'assets-' + SW_VERSION;
const SHELL_KEY    = 'app-shell';   /* מפתח קבוע, לא תלוי בנתיב */

/* מארחים שמותר לשמור במטמון — ספריות וגופנים בלבד */
const CACHEABLE_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'unpkg.com'
];

self.addEventListener('install', event => {
  /* לא טוענים מראש כלום: הקובץ הראשי ייתפס בטעינה הראשונה */
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(k => k !== SHELL_CACHE && k !== ASSET_CACHE)
          .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'PURGE') {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    })());
  }
  if (data.type === 'VERSION' && event.source) {
    event.source.postMessage({ type: 'VERSION', version: SW_VERSION });
  }
});

function isNavigation(request, url) {
  if (request.mode === 'navigate') return true;
  if (request.destination === 'document') return true;
  return url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
}

self.addEventListener('fetch', event => {
  const request = event.request;

  /* רק קריאות. כל שליחה לשרת עוברת ישירות. */
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  /* בסיס הנתונים והתמונות — לעולם לא מהמטמון */
  if (url.hostname.endsWith('.supabase.co') ||
      url.hostname.endsWith('.supabase.in')) return;

  /* הקובץ הראשי — רשת קודם, מטמון רק כגיבוי */
  if (isNavigation(request, url)) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put(SHELL_KEY, fresh.clone());
        }
        return fresh;
      } catch (err) {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(SHELL_KEY);
        if (cached) return cached;
        return new Response(
          '<!DOCTYPE html><html lang="he" dir="rtl"><meta charset="utf-8">' +
          '<body style="font-family:system-ui;text-align:center;padding:40px">' +
          '<h2>אין חיבור לרשת</h2><p>המערכת דורשת חיבור לאינטרנט. ' +
          'נסו שוב כשתהיה קליטה.</p></body></html>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
    })());
    return;
  }

  /* האייקונים וקובץ ההגדרות — מטמון עם רענון ברקע */
  const sameOrigin = url.origin === self.location.origin;
  const cacheable = CACHEABLE_HOSTS.includes(url.hostname) ||
    (sameOrigin && /\.(png|svg|ico|webmanifest|json)$/.test(url.pathname));
  if (!cacheable) return;

  event.respondWith((async () => {
    const cache = await caches.open(ASSET_CACHE);
    const cached = await cache.match(request);
    const network = fetch(request).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await network) || new Response('', { status: 504 });
  })());
});
