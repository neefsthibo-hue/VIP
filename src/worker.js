/**
 * veerleillegems.be — Cloudflare Worker
 *
 * - Serveert de website uit /public en vult elke pagina in met de inhoud uit R2 (content.json).
 * - Serveert de foto's die Veerle oplaadt (R2: foto/<id>.jpg) op /foto/<id>.jpg.
 * - Beheer-API op /api/admin/* voor /beheer. Die paden worden afgeschermd door Cloudflare Access
 *   (login met een code per e-mail). De Worker controleert de Access-handtekening zelf ook nog.
 */
import SEED from './seed.json';
import META from './cats.json';

const DEFAULT_CATS = META.cats.map(({ slug, title, sub }) => ({ slug, title, sub }));
const SEO = Object.fromEntries(META.cats.filter(c => c.seo).map(c => [c.slug, c.seo])); // titel in Google voor de vijf eerste categorieën
const SPECIAL = ['veerle']; // 'veerle' = haar eigen portret voor "Over mij"
const TEXT_KEYS = Object.keys(SEED.texts);
const MAX_CATS = 8;
// Adressen die al een andere betekenis hebben en dus geen categorie mogen worden
const RESERVED = new Set(['index', 'home', 'over-mij', 'contact', 'privacy', '404', 'categorie', 'beheer', 'api', 'foto',
  'css', 'js', 'img', 'fonts', 'sitemap', 'robots', 'veerle', 'cdn-cgi', 'www']);
const MAX_UPLOAD = 15 * 1024 * 1024;
const THUMB = 1000; // langste zijde van de kleine versie (zelfde waarde als in public/beheer/beheer.js)
const LIMITS = { hero: 9, recent: 4 };
const TYPES = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    if (url.hostname.startsWith('www.')) { // www.veerleillegems.be → veerleillegems.be
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }
    try {
      if (path === '/beheer' || path.startsWith('/beheer/') || path.startsWith('/api/admin/')) {
        const who = await checkAccess(req, env, url);
        if (!who) return new Response('Geen toegang. Log in via /beheer.', { status: 403 });
        if (path.startsWith('/api/admin/')) return await admin(req, env, path.slice('/api/admin/'.length), who);
        const res = await env.ASSETS.fetch(req);
        return withHeaders(res, { 'cache-control': 'no-store' });
      }
      if (path.startsWith('/foto/')) return await photo(req, env, ctx, path.slice('/foto/'.length));
      if (path === '/api/content') return json(await load(env));

      const c = await load(env);
      if (path === '/sitemap.xml') return sitemap(c);
      // Categoriepagina's komen allemaal uit één sjabloon, zodat Veerle zelf categorieën kan toevoegen
      const m = /^\/([a-z0-9-]+)(\.html)?\/?$/.exec(path);
      const cat = m && c.cats.find(k => k.slug === m[1]);
      if (cat) {
        if (path !== `/${cat.slug}`) return Response.redirect(new URL(`/${cat.slug}${url.search}`, url).toString(), 301);
        return await categoryPage(req, env, c, cat);
      }
      // Het sjabloon zelf is geen pagina
      const hidden = path === '/categorie' || path === '/categorie.html';

      // Pagina's worden bij elk bezoek ingevuld: vraag ze zonder If-None-Match op,
      // anders krijgt de bezoeker een oude versie (304) terwijl de inhoud veranderd is.
      const page = /(^|\/)[^.\/]*$|\.html$/.test(path);
      const res = await env.ASSETS.fetch(hidden ? assetRequest(req, '/niet-gevonden') : page ? stripConditional(req) : req);
      if (!(res.headers.get('content-type') || '').includes('text/html')) return res;
      return render(res, c, { path });
    } catch (err) {
      console.error(err);
      if (path.startsWith('/api/')) return json({ error: 'Er liep iets mis. Probeer het zo meteen opnieuw.' }, 500);
      return new Response('Er liep iets mis. Probeer het zo meteen opnieuw.', { status: 500 });
    }
  },
};

/* ------------------------------------------------------------------ inhoud */

function normalize(c) {
  const out = structuredClone(SEED);
  if (c && typeof c === 'object') {
    out.texts = { ...SEED.texts, ...(c.texts || {}) };
    if (Array.isArray(c.photos)) out.photos = c.photos.filter(p => p && p.id && p.src);
    if (Array.isArray(c.hero)) out.hero = c.hero;
    if (Array.isArray(c.recent)) out.recent = c.recent;
  }
  out.cats = cleanCats(c && c.cats) || structuredClone(DEFAULT_CATS);
  const ids = new Set(out.photos.map(p => p.id));
  out.hero = out.hero.filter(id => ids.has(id));
  out.recent = out.recent.filter(id => ids.has(id));
  return out;
}

const cleanTitle = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
const cleanSub = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);

function cleanCats(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set(), out = [];
  for (const k of list) {
    if (!k || typeof k.slug !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(k.slug)) continue;
    const title = cleanTitle(k.title);
    if (!title || seen.has(k.slug) || RESERVED.has(k.slug)) continue;
    seen.add(k.slug);
    out.push({ slug: k.slug, title, sub: cleanSub(k.sub) });
  }
  return out.length ? out.slice(0, MAX_CATS) : null;
}

/** 'Gezin & kids' → 'gezin-en-kids' */
function slugify(s) {
  const base = String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' en ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36).replace(/-+$/, '');
  return base || 'categorie';
}

async function load(env) {
  const obj = await env.BUCKET.get('content.json');
  return normalize(obj ? await obj.json() : null);
}

/** Lees-wijzig-schrijf met een etag-controle, zodat twee wijzigingen elkaar niet overschrijven. */
async function update(env, change) {
  for (let i = 0; i < 12; i++) {
    if (i) await new Promise(r => setTimeout(r, 15 + Math.random() * 40 * i)); // even wachten en opnieuw proberen
    const obj = await env.BUCKET.get('content.json');
    const c = normalize(obj ? await obj.json() : null);
    const result = await change(c);
    const opts = { httpMetadata: { contentType: 'application/json' } };
    if (obj) opts.onlyIf = { etagMatches: obj.etag };
    const put = await env.BUCKET.put('content.json', JSON.stringify(c), opts);
    if (put) return { content: c, result };
  }
  throw new Error('Kon de wijziging niet bewaren (conflict).');
}

/* ------------------------------------------------------------------ pagina's invullen */

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

const thumbWidth = p => Math.round(p.w * Math.min(1, THUMB / Math.max(p.w, p.h || 1)));

/** <img> met een kleine en een grote versie, zodat gsm's niet de volledige foto hoeven te laden. */
function imgTag(p, { lazy = true, style = '', alt = p.alt, sizes = '100vw', cls = '', full = false } = {}) {
  const small = p.thumb && p.thumb !== p.src ? p.thumb : '';
  let tag = `<img${cls ? ` class="${cls}"` : ''} src="${esc(small || p.src)}"`;
  if (small && p.w) tag += ` srcset="${esc(small)} ${thumbWidth(p)}w, ${esc(p.src)} ${p.w | 0}w" sizes="${sizes}"`;
  if (small && full) tag += ` data-full="${esc(p.src)}"`;
  return tag + ` alt="${esc(alt)}" width="${p.w | 0}" height="${p.h | 0}"` +
    `${lazy ? ' loading="lazy"' : ''}${style ? ` style="${style}"` : ''}>`;
}

function views(c) {
  const byId = new Map(c.photos.map(p => [p.id, p]));
  const inCat = cat => c.photos.filter(p => p.cat === cat);
  const slugs = new Set(c.cats.map(k => k.slug));
  const portfolio = c.photos.filter(p => slugs.has(p.cat));
  const newest = [...portfolio].sort((a, b) => (b.t || 0) - (a.t || 0));
  let hero = c.hero.map(id => byId.get(id)).filter(Boolean);
  if (!hero.length) hero = portfolio.slice(0, 6);
  let recent = c.recent.map(id => byId.get(id)).filter(Boolean);
  for (const p of newest) { if (recent.length >= 4) break; if (!recent.includes(p)) recent.push(p); }
  return { inCat, hero, recent, insta: newest.slice(0, 6), portrait: inCat('veerle')[0] };
}

function render(res, c, ctx = {}) {
  const v = views(c);
  const here = ctx.path || '/';
  const cur = href => (href === here ? ' aria-current="page"' : '');
  const t = c.texts;
  const fb = /^https:\/\/(www\.|m\.)?facebook\.com\//.test(t.facebook || '') ? t.facebook : '';
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.email || '') ? t.email : '';
  const tel = phone(t.telefoon);

  const rw = new HTMLRewriter()
    .on('[data-text]', {
      element(el) {
        const k = el.getAttribute('data-text');
        if (k in t) el.setInnerContent(t[k]);
      },
    })
    .on('[data-text-multi]', {
      element(el) {
        const k = el.getAttribute('data-text-multi');
        const html = String(t[k] || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean).map(s => `<p>${esc(s)}</p>`).join('');
        el.setInnerContent(html, { html: true });
      },
    })
    // Optionele blokken (review, prijs, adres, ondernemingsnummer, ...) verdwijnen als ze leeg zijn
    .on('[data-section]', { element(el) { if (!String(t[el.getAttribute('data-section')] || '').trim()) el.remove(); } })
    .on('[data-slot]', {
      element(el) {
        const slot = el.getAttribute('data-slot');
        if (slot === 'hero') el.setInnerContent(v.hero.map(p => imgTag(p, { lazy: false, sizes: '(min-width:900px) 34vw, 100vw' })).join(''), { html: true });
        if (slot === 'dial') el.setInnerContent(dialHtml(c, v), { html: true });
        if (slot === 'menu') {
          const links = [['/', 'Home'], ...c.cats.map(k => [`/${k.slug}`, k.title]), ['/over-mij', 'Over mij'], ['/contact', 'Contact']];
          el.setInnerContent(links.map(([h, t]) => `<a href="${h}"${cur(h)}>${esc(t)}</a>`).join(''), { html: true });
        }
        if (slot === 'catnav') el.setInnerContent(c.cats.map(k => `<a href="/${k.slug}"${cur(`/${k.slug}`)}>${esc(k.title)}</a>`).join(''), { html: true });
        if (slot === 'recent') {
          const r = v.recent;
          const col = (list, ratios) => `<div>${list.map((p, i) => p ? imgTag(p, { style: `aspect-ratio:${ratios[i]}`, sizes: '(min-width:900px) 40vw, 50vw' }) : '').join('')}</div>`;
          el.setInnerContent(col([r[0], r[2]], ['4/5', '3/4']) + col([r[1], r[3]], ['3/4', '4/5']), { html: true });
        }
        if (slot === 'insta') el.setInnerContent(v.insta.map(p => imgTag(p, { sizes: '(min-width:900px) 17vw, 33vw' })).join(''), { html: true });
        if (slot === 'gallery') {
          const list = v.inCat(el.getAttribute('data-cat'));
          el.setInnerContent(list.length
            ? list.map(p => `<button aria-label="Vergroot: ${esc(p.alt || 'foto')}">${imgTag(p, { sizes: '(min-width:900px) 33vw, 50vw', full: true })}</button>`).join('')
            : '<p class="empty">Hier komen binnenkort foto\'s.</p>', { html: true });
        }
        if (slot === 'portret' && v.portrait) el.replace(imgTag(v.portrait, { alt: 'Veerle Illegems', cls: 'portrait', sizes: '(min-width:900px) 40vw, 100vw' }), { html: true });
      },
    })
    .on('a[data-fb]', { element(el) { fb ? el.setAttribute('href', fb) : el.remove(); } })
    .on('a[data-email]', {
      element(el) {
        if (!email) return el.remove();
        el.setAttribute('href', `mailto:${email}`);
        el.removeAttribute('hidden');
        el.setInnerContent(email);
      },
    })
    // Knop "Contact opnemen": opent een nieuwe mail naar het adres uit /beheer
    .on('a[data-mailknop]', {
      element(el) {
        if (!email) return el.remove();
        el.setAttribute('href', `mailto:${email}?subject=${encodeURIComponent('Aanvraag via de website')}`);
        el.removeAttribute('hidden');
      },
    })
    .on('a[data-tel]', {
      element(el) {
        if (!tel) return el.remove();
        el.setAttribute('href', `tel:${tel}`);
        el.removeAttribute('hidden');
        el.setInnerContent(String(t.telefoon).trim());
      },
    })
    .on('a[data-wa]', {
      element(el) {
        if (!tel) return el.remove();
        el.setAttribute('href', `https://wa.me/${tel.replace(/^\+/, '')}`);
        el.removeAttribute('hidden');
      },
    })
    // Nette adressen: liefde.html → /liefde (de bestanden zelf blijven .html voor de voorbeeldweergave)
    .on('a[href$=".html"], a[href*=".html#"]', {
      element(el) {
        const m = /^([a-z-]+)\.html(#.*)?$/.exec(el.getAttribute('href') || '');
        if (m) el.setAttribute('href', (m[1] === 'index' ? '/' : `/${m[1]}`) + (m[2] || ''));
      },
    });

  const out = withHeaders(rw.transform(res), { 'cache-control': 'no-cache' });
  out.headers.delete('etag');
  out.headers.delete('last-modified');
  out.headers.delete('content-length');
  return out;
}

/** Draaiknop op de homepage: per categorie de eerste drie foto's (midden = omslag). Zelfde opmaak als dial_html() in tools/build.py. */
function dialHtml(c, v) {
  const step = 360 / c.cats.length;
  const count = n => (n ? `${n} ${n === 1 ? 'beeld' : 'beelden'}` : 'Binnenkort');
  const labels = c.cats.map(({ slug, title, sub }, i) =>
    `<button type="button" class="dl" aria-pressed="${i ? 'false' : 'true'}" data-href="/${slug}" data-sub="${esc(sub)}" ` +
    `data-count="${count(v.inCat(slug).length)}" style="--a:${i * step}deg">${esc(title)}</button>`).join('');
  const groups = c.cats.map(({ slug, title }, i) => {
    const figs = v.inCat(slug).slice(0, 3).map((p, j) =>
      `<figure class="${['c-m', 'c-l', 'c-r'][j]}">${imgTag(p, { sizes: '(min-width:900px) 400px, 56vw' })}</figure>`).join('');
    return `<a class="fg${i ? '' : ' on'}" href="/${slug}" aria-label="Bekijk alles in ${esc(title)}">` +
      `${figs || '<figure class="c-m"><div class="ph">Binnenkort</div></figure>'}</a>`;
  }).join('');
  const { slug, title, sub } = c.cats[0];
  return `<div class="dial" role="group" aria-label="Kies een soort shoot"><span class="tick" aria-hidden="true"></span>${labels}` +
    `<div class="hub"><i>${esc(title)}</i><small>${count(v.inCat(slug).length)}</small></div></div>` +
    `<div class="flowbox"><div class="stage">${groups}</div>` +
    `<div class="foot"><span class="sub">${esc(sub)}</span><a class="more" href="/${slug}">Alles in ${esc(title)}</a></div></div>`;
}

/** Categoriepagina: het sjabloon public/categorie.html met de gegevens van deze categorie erin. */
async function categoryPage(req, env, c, cat) {
  const res = await env.ASSETS.fetch(assetRequest(req, '/categorie'));
  if (!res.ok) throw new Error('Sjabloon voor categoriepagina ontbreekt');
  const intro = String(c.texts[`cat_${cat.slug}`] || '').trim();
  const sub = cat.sub ? ` (${cat.sub.toLowerCase()})` : '';
  const fill = {
    SLUG: cat.slug,
    TITLE: cat.title,
    LABEL: cat.sub ? `Portfolio · ${cat.sub}` : 'Portfolio',
    SEO: SEO[cat.slug] || `${cat.title} · fotografie in Hoevenen & omgeving`,
    DESC: `${cat.title}${sub}: ${intro ? `${intro} ` : ''}Veerle Illegems, fotografe in Hoevenen en omgeving.`,
  };
  const html = (await res.text()).replace(/%%(SLUG|TITLE|LABEL|SEO|DESC)%%/g, (_, k) => esc(fill[k]));
  return render(new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }), c, { path: `/${cat.slug}` });
}

function sitemap(c) {
  const site = 'https://veerleillegems.be';
  const paths = ['/', ...c.cats.map(k => `/${k.slug}`), '/over-mij', '/contact', '/privacy'];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    paths.map(p => `  <url><loc>${site}${p}</loc></url>\n`).join('') + '</urlset>\n';
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'no-cache' } });
}

/** Een ander bestand uit /public opvragen, zonder de voorwaarden van de browser (anders kan er een lege 304 terugkomen). */
function assetRequest(req, path) {
  const headers = new Headers(req.headers);
  for (const h of ['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since']) headers.delete(h);
  return new Request(new URL(path, req.url), { method: 'GET', headers, redirect: 'manual' });
}

/** '0470 12 34 56' → '+32470123456' (voor bel- en WhatsApp-links) */
function phone(raw) {
  let n = String(raw || '').replace(/[^\d+]/g, '');
  if (n.startsWith('00')) n = '+' + n.slice(2);
  else if (n.startsWith('0')) n = '+32' + n.slice(1);
  return /^\+\d{8,15}$/.test(n) ? n : '';
}

function stripConditional(req) {
  const headers = new Headers(req.headers);
  for (const h of ['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since']) headers.delete(h);
  return new Request(req.url, { method: req.method, headers, redirect: 'manual' });
}

/* ------------------------------------------------------------------ foto's */

async function photo(req, env, ctx, name) {
  if (!/^[a-z0-9-]{4,64}\.(jpg|webp|png)$/.test(name)) return new Response('Niet gevonden', { status: 404 });
  const cache = caches.default;
  const hit = await cache.match(req);
  if (hit) return hit;
  const obj = await env.BUCKET.get(`foto/${name}`);
  if (!obj) return new Response('Niet gevonden', { status: 404 });
  const res = new Response(obj.body, {
    headers: {
      'content-type': obj.httpMetadata?.contentType || 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
      etag: obj.httpEtag,
    },
  });
  ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

/* ------------------------------------------------------------------ beheer-API */

async function admin(req, env, action, who) {
  if (action === 'me' && req.method === 'GET') {
    const content = await load(env);
    return json({ email: who.email, content, cats: content.cats });
  }
  if (req.method !== 'POST') return json({ error: 'Methode niet toegestaan' }, 405);

  if (action === 'upload') {
    // Verwacht een formulier met 'full' (max. 2400 px) en 'thumb' (max. 1000 px), al verkleind in de browser.
    const url = new URL(req.url);
    const cat = url.searchParams.get('cat');
    if (!SPECIAL.includes(cat) && !(await load(env)).cats.some(k => k.slug === cat)) return json({ error: 'Onbekende categorie' }, 400);
    const form = await req.formData().catch(() => null);
    const full = form?.get('full'), thumb = form?.get('thumb');
    if (!(full instanceof File) || !(thumb instanceof File)) return json({ error: 'Geen foto ontvangen' }, 400);
    const ext = TYPES[full.type], text = TYPES[thumb.type];
    if (!ext || !text) return json({ error: 'Enkel JPG, WEBP of PNG' }, 415);
    if (!full.size || full.size > MAX_UPLOAD || thumb.size > MAX_UPLOAD) return json({ error: 'Bestand te groot' }, 413);
    const id = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`;
    await env.BUCKET.put(`foto/${id}.${ext}`, full.stream(), { httpMetadata: { contentType: full.type } });
    await env.BUCKET.put(`foto/${id}-s.${text}`, thumb.stream(), { httpMetadata: { contentType: thumb.type } });
    const w = clampInt(url.searchParams.get('w')), h = clampInt(url.searchParams.get('h'));
    const alt = String(url.searchParams.get('alt') || '').slice(0, 200);
    const removed = [];
    const { content } = await update(env, c => {
      if (cat === 'veerle') {
        for (const p of c.photos.filter(p => p.cat === 'veerle')) removed.push(p);
        c.photos = c.photos.filter(p => p.cat !== 'veerle');
      }
      c.photos.push({ id, cat, src: `/foto/${id}.${ext}`, thumb: `/foto/${id}-s.${text}`, w, h, alt, t: Date.now() });
    });
    await removeFiles(env, removed);
    return json({ content, id });
  }

  const data = await req.json().catch(() => ({}));

  if (action === 'delete') {
    let gone = null;
    const { content } = await update(env, c => {
      gone = c.photos.find(p => p.id === data.id) || null;
      c.photos = c.photos.filter(p => p.id !== data.id);
      c.hero = c.hero.filter(id => id !== data.id);
      c.recent = c.recent.filter(id => id !== data.id);
    });
    if (gone) await removeFiles(env, [gone]);
    return json({ content });
  }

  if (action === 'move') {
    const dir = data.dir === -1 ? -1 : 1;
    const { content } = await update(env, c => {
      const i = c.photos.findIndex(p => p.id === data.id);
      if (i < 0) return;
      if (data.dir === 'first') { // vooraan zetten = omslagfoto van de categorie
        const [p] = c.photos.splice(i, 1);
        const j = c.photos.findIndex(q => q.cat === p.cat);
        c.photos.splice(j < 0 ? c.photos.length : j, 0, p);
        return;
      }
      const cat = c.photos[i].cat;
      let j = i + dir;
      while (j >= 0 && j < c.photos.length && c.photos[j].cat !== cat) j += dir;
      if (j < 0 || j >= c.photos.length) return;
      [c.photos[i], c.photos[j]] = [c.photos[j], c.photos[i]];
    });
    return json({ content });
  }

  if (action === 'flag') {
    const list = data.list;
    if (!(list in LIMITS)) return json({ error: 'Onbekende lijst' }, 400);
    let error = '';
    const { content } = await update(env, c => {
      if (!c.photos.some(p => p.id === data.id && c.cats.some(k => k.slug === p.cat))) return;
      const has = c[list].includes(data.id);
      if (data.on && !has) {
        if (c[list].length >= LIMITS[list]) { error = `Maximaal ${LIMITS[list]} foto's. Haal er eerst een weg.`; return; }
        c[list].push(data.id);
      }
      if (!data.on && has) c[list] = c[list].filter(id => id !== data.id);
    });
    return json({ content, error });
  }

  if (action === 'order') {
    // Volgorde binnen de slider of "Recent werk": wissel een foto met zijn buur
    const list = data.list;
    if (!(list in LIMITS)) return json({ error: 'Onbekende lijst' }, 400);
    const dir = data.dir === -1 ? -1 : 1;
    const { content } = await update(env, c => {
      const ids = c[list], i = ids.indexOf(data.id), j = i + dir;
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
    });
    return json({ content });
  }

  if (action === 'alt') {
    const { content } = await update(env, c => {
      const p = c.photos.find(p => p.id === data.id);
      if (p) p.alt = String(data.alt || '').slice(0, 200);
    });
    return json({ content });
  }

  if (action === 'texts') {
    const incoming = data.texts || {};
    const { content } = await update(env, c => {
      const keys = [...TEXT_KEYS.filter(k => !/^(cat|prijs)_/.test(k)), ...c.cats.flatMap(k => [`cat_${k.slug}`, `prijs_${k.slug}`])];
      for (const k of keys) if (typeof incoming[k] === 'string') c.texts[k] = incoming[k].slice(0, 5000);
    });
    return json({ content });
  }

  /* ---- categorieën ---- */

  if (action === 'cat_add') {
    const title = cleanTitle(data.title), sub = cleanSub(data.sub);
    if (!title) return json({ error: 'Geef de categorie een naam.' }, 400);
    let error = '', slug = '';
    const { content } = await update(env, c => {
      error = '';
      if (c.cats.length >= MAX_CATS) { error = `Je kunt maximaal ${MAX_CATS} categorieën hebben.`; return; }
      if (c.cats.some(k => k.title.toLowerCase() === title.toLowerCase())) { error = 'Er bestaat al een categorie met die naam.'; return; }
      const base = slugify(title);
      slug = base;
      for (let n = 2; RESERVED.has(slug) || c.cats.some(k => k.slug === slug); n++) slug = `${base}-${n}`;
      c.cats.push({ slug, title, sub });
      c.texts[`cat_${slug}`] ??= '';
      c.texts[`prijs_${slug}`] ??= '';
    });
    return json({ content, error, slug: error ? '' : slug });
  }

  if (action === 'cat_edit') {
    const title = cleanTitle(data.title), sub = cleanSub(data.sub);
    if (!title) return json({ error: 'Geef de categorie een naam.' }, 400);
    let error = '';
    const { content } = await update(env, c => {
      error = '';
      const k = c.cats.find(k => k.slug === data.slug);
      if (!k) { error = 'Deze categorie bestaat niet meer.'; return; }
      if (c.cats.some(o => o !== k && o.title.toLowerCase() === title.toLowerCase())) { error = 'Er bestaat al een categorie met die naam.'; return; }
      k.title = title;
      k.sub = sub;
    });
    return json({ content, error });
  }

  if (action === 'cat_move') {
    const dir = data.dir === -1 ? -1 : 1;
    const { content } = await update(env, c => {
      const i = c.cats.findIndex(k => k.slug === data.slug), j = i + dir;
      if (i < 0 || j < 0 || j >= c.cats.length) return;
      [c.cats[i], c.cats[j]] = [c.cats[j], c.cats[i]];
    });
    return json({ content });
  }

  if (action === 'cat_delete') {
    let error = '';
    const { content } = await update(env, c => {
      error = '';
      if (!c.cats.some(k => k.slug === data.slug)) return;
      const n = c.photos.filter(p => p.cat === data.slug).length;
      if (n) { error = `Er staan nog ${n === 1 ? '1 foto' : `${n} foto's`} in. Verplaats of verwijder die eerst.`; return; }
      if (c.cats.length <= 1) { error = 'Je hebt minstens één categorie nodig.'; return; }
      c.cats = c.cats.filter(k => k.slug !== data.slug);
      delete c.texts[`cat_${data.slug}`];
      delete c.texts[`prijs_${data.slug}`];
    });
    return json({ content, error });
  }

  if (action === 'photo_cat') {
    // Foto naar een andere categorie verplaatsen; hij komt daar achteraan
    let error = '';
    const { content } = await update(env, c => {
      error = '';
      const i = c.photos.findIndex(p => p.id === data.id);
      if (i < 0 || !c.cats.some(k => k.slug === c.photos[i].cat)) return;
      if (!c.cats.some(k => k.slug === data.cat)) { error = 'Deze categorie bestaat niet meer.'; return; }
      if (c.photos[i].cat === data.cat) return;
      const [p] = c.photos.splice(i, 1);
      p.cat = data.cat;
      c.photos.push(p);
    });
    return json({ content, error });
  }

  return json({ error: 'Onbekende actie' }, 404);
}

async function removeFiles(env, photos) {
  const keys = photos.flatMap(p => [p.src, p.thumb]).filter(k => k && k.startsWith('/foto/')).map(k => k.slice(1));
  if (keys.length) await env.BUCKET.delete(keys);
}

const clampInt = v => Math.max(0, Math.min(20000, parseInt(v, 10) || 0));

/* ------------------------------------------------------------------ Cloudflare Access */

let certs = { at: 0, keys: [] };

async function checkAccess(req, env, url) {
  // Lokaal testen met `npm run dev`: zet DEV=1 in .dev.vars (werkt enkel op localhost).
  if (env.DEV === '1' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return { email: 'test@localhost' };
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  try {
    const [h, p, s] = token.split('.');
    const header = JSON.parse(b64text(h));
    const payload = JSON.parse(b64text(p));
    const team = `https://${env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
    if (Date.now() - certs.at > 3600_000 || !certs.keys.some(k => k.kid === header.kid)) {
      const r = await fetch(`${team}/cdn-cgi/access/certs`);
      certs = { at: Date.now(), keys: (await r.json()).keys || [] };
    }
    const jwk = certs.keys.find(k => k.kid === header.kid);
    if (!jwk || header.alg !== 'RS256') return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64bytes(s), new TextEncoder().encode(`${h}.${p}`));
    const aud = [].concat(payload.aud || []);
    if (!ok || !aud.includes(env.ACCESS_AUD) || payload.iss !== team || payload.exp * 1000 < Date.now()) return null;
    return { email: payload.email || '' };
  } catch {
    return null;
  }
}

function b64bytes(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, ch => ch.charCodeAt(0));
}
const b64text = s => new TextDecoder().decode(b64bytes(s));

/* ------------------------------------------------------------------ hulpjes */

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

function withHeaders(res, headers) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
  return out;
}
