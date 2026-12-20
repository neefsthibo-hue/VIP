/* Beheerpagina van veerleillegems.be: foto's, teksten en instellingen aanpassen zonder hulp. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const MAX = 2400;      // langste zijde van de foto op de site
  const THUMB = 1000;    // langste zijde van de kleine versie (zelfde waarde als in src/worker.js)
  const QUALITY = 0.85;
  const LIMITS = { hero: 9, recent: 4 };

  const TEXTS = cats => [
    ['h', 'Homepage'],
    ['intro', 'Introzin onder "Jouw momenten, mijn beelden."', 3],
    ['over_kort', 'Over mij (kort, op de homepage)', 5],
    ['h', 'Over mij'],
    ['over_lang', 'Over mij (volledige pagina)', 10, 'Laat een lege regel tussen twee alinea\'s.'],
    ['h', 'Tekst bovenaan elke categorie'],
    ...cats.map(c => [`cat_${c.slug}`, c.title, 4]),
    ['h', 'Prijzen (optioneel)'],
    ...cats.map(c => [`prijs_${c.slug}`, `Prijs ${c.title}`, 2, 'Bv. "Vanaf € 150 · 1 uur shoot · 15 bewerkte foto\'s". Leeg = niet tonen.']),
    ['h', 'Review'],
    ['review', 'Review van een klant', 4, 'Enkel een echte review, met toestemming van de klant. Leeg = blok verbergen.'],
    ['review_naam', 'Naam en soort shoot', 1, 'Bijvoorbeeld: Lien & Tom · huwelijk'],
  ];
  const SETTINGS = [
    ['email', 'E-mailadres op de site', 'email', 'Laat leeg om geen e-mailadres te tonen.'],
    ['facebook', 'Link naar je Facebookpagina', 'url', 'Begint met https://www.facebook.com/ — leeg = geen Facebookknop.'],
    ['w3f_key', 'Sleutel voor het contactformulier', 'text', 'Gratis aan te maken op web3forms.com. Berichten komen dan in je mailbox.'],
    ['telefoon', 'Gsm-nummer (bellen en WhatsApp)', 'tel', 'Bv. 0470 12 34 56. Leeg = niet tonen.'],
    ['h', 'Wettelijke gegevens'],
    ['adres', 'Adres van je zaak', 'text', 'Verplicht op je site zodra je als zelfstandige (ook in bijberoep) werkt.'],
    ['kbo', 'Ondernemingsnummer', 'text', 'Bv. 0123.456.789. Verschijnt onderaan elke pagina.'],
  ];

  let content = null;
  let cats = [];
  let cat = '';
  let demo = false;
  let dirty = null; // 'teksten' | 'instellingen' | null

  /* ---------------------------------------------------------------- meldingen */

  let toastTimer;
  function toast(msg, bad = false) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = `toast show${bad ? ' bad' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, bad ? 5000 : 2600);
  }

  class Expired extends Error {}

  function showExpired(offline) {
    $('#expired-msg').textContent = offline
      ? 'Geen internetverbinding. Probeer opnieuw zodra je weer online bent.'
      : 'Je bent afgemeld (na een tijdje gebeurt dat automatisch). Log opnieuw in om verder te gaan.';
    $('#expired').hidden = false;
  }
  $('#reload').addEventListener('click', () => location.reload());

  /* ---------------------------------------------------------------- server */

  async function call(action, body, query = '') {
    if (demo) return demoCall(action, body, query);
    const opts = { credentials: 'same-origin', headers: {} };
    if (action !== 'me') {
      opts.method = 'POST';
      if (body instanceof FormData) opts.body = body;
      else { opts.body = JSON.stringify(body || {}); opts.headers['content-type'] = 'application/json'; }
    }
    let r;
    try {
      r = await fetch(`/api/admin/${action}${query}`, opts);
    } catch {
      throw new Expired(navigator.onLine === false ? 'offline' : '');
    }
    const isJson = (r.headers.get('content-type') || '').includes('application/json');
    if (r.status === 401 || r.status === 403 || r.redirected) throw new Expired('');
    if (!isJson) {
      if (r.status >= 500) throw new Error('De website antwoordde niet goed. Probeer het zo meteen opnieuw.');
      throw new Expired('');
    }
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Er liep iets mis.');
    return data;
  }

  /** Nieuwe inhoud van de server; de categorieën zitten erin, want Veerle kan ze zelf aanpassen. */
  function setContent(c) {
    content = c;
    if (Array.isArray(c.cats) && c.cats.length) cats = c.cats;
    if (cat !== 'veerle' && !cats.some(k => k.slug === cat)) cat = cats[0].slug;
  }

  async function run(fn) {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof Expired) showExpired(err.message === 'offline');
      else toast(err.message || 'Er liep iets mis.', true);
      return null;
    }
  }

  /* ---- voorbeeldmodus: alles blijft in het geheugen van de browser ---- */

  function demoCall(action, body, query) {
    const c = content;
    const q = new URLSearchParams(query);
    const portfolio = id => c.photos.some(p => p.id === id && cats.some(k => k.slug === p.cat));
    if (action === 'me') return { email: 'voorbeeld', content: c, cats };
    if (action === 'upload') {
      const id = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      const full = URL.createObjectURL(body.get('full')), thumb = URL.createObjectURL(body.get('thumb'));
      if (q.get('cat') === 'veerle') c.photos = c.photos.filter(p => p.cat !== 'veerle');
      c.photos.push({ id, cat: q.get('cat'), src: full, thumb, w: +q.get('w'), h: +q.get('h'), alt: '', t: Date.now() });
      return { content: c, id };
    }
    if (action === 'delete') {
      c.photos = c.photos.filter(p => p.id !== body.id);
      c.hero = c.hero.filter(id => id !== body.id);
      c.recent = c.recent.filter(id => id !== body.id);
    }
    if (action === 'move') {
      const i = c.photos.findIndex(p => p.id === body.id);
      if (i >= 0 && body.dir === 'first') {
        const [p] = c.photos.splice(i, 1);
        const j = c.photos.findIndex(x => x.cat === p.cat);
        c.photos.splice(j < 0 ? c.photos.length : j, 0, p);
      } else if (i >= 0) {
        let j = i + body.dir;
        while (j >= 0 && j < c.photos.length && c.photos[j].cat !== c.photos[i].cat) j += body.dir;
        if (j >= 0 && j < c.photos.length) [c.photos[i], c.photos[j]] = [c.photos[j], c.photos[i]];
      }
    }
    if (action === 'flag' && portfolio(body.id)) {
      const list = c[body.list], has = list.includes(body.id);
      if (body.on && !has) {
        if (list.length >= LIMITS[body.list]) return { content: c, error: `Maximaal ${LIMITS[body.list]} foto's. Haal er eerst een weg.` };
        list.push(body.id);
      }
      if (!body.on && has) c[body.list] = list.filter(id => id !== body.id);
    }
    if (action === 'order' && body.list in LIMITS) {
      const ids = c[body.list], i = ids.indexOf(body.id), j = i + (body.dir === -1 ? -1 : 1);
      if (i >= 0 && j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    if (action === 'alt') { const p = c.photos.find(p => p.id === body.id); if (p) p.alt = body.alt; }
    if (action === 'texts') Object.assign(c.texts, body.texts);
    return { content: c };
  }

  /* ---------------------------------------------------------------- tabbladen */

  const tabs = $$('.tabs [role=tab]');
  function selectTab(tab, focus = false) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(`#${t.getAttribute('aria-controls')}`).hidden = !on;
    }
    if (focus) tab.focus();
    updateSavebar();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t));
    t.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); selectTab(tabs[(i + d + tabs.length) % tabs.length], true); }
    });
  });

  /* ---------------------------------------------------------------- foto's */

  function renderChips() {
    const box = $('#chips');
    const all = [...cats, { slug: 'veerle', title: 'Foto van jezelf' }];
    box.replaceChildren(...all.map(c => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('role', 'radio');
      b.dataset.cat = c.slug;
      const n = content.photos.filter(p => p.cat === c.slug).length;
      b.append(c.title);
      if (c.slug !== 'veerle') { const s = document.createElement('small'); s.textContent = n; b.append(s); }
      b.setAttribute('aria-checked', String(c.slug === cat));
      b.tabIndex = c.slug === cat ? 0 : -1;
      b.addEventListener('click', () => { cat = c.slug; renderChips(); renderPhotos(); });
      return b;
    }));
    box.onkeydown = e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const i = all.findIndex(c => c.slug === cat);
      cat = all[(i + d + all.length) % all.length].slug;
      renderChips(); renderPhotos();
      $(`.chip[data-cat="${cat}"]`).focus();
    };
  }

  /* ---- volgorde van de slider en "Recent werk" op de homepage ---- */

  const ORDER = [
    ['hero', 'Slider bovenaan', 'Op een computer staan er 3 naast elkaar. Het mooist zijn 3, 6 of 9 foto\'s.',
      'Nog geen foto\'s gekozen. De site toont dan je eerste 6 foto\'s. Vink bij een foto hieronder "Slider" aan.', 'Uit de slider halen'],
    ['recent', 'Recent werk', 'Volgorde op de site: links boven, rechts boven, links onder, rechts onder.',
      'Nog niets gekozen. Je nieuwste foto\'s staan er dan vanzelf.', 'Uit Recent werk halen'],
  ];

  function renderOrder() {
    $('#order').replaceChildren(...ORDER.map(([list, title, hint, none, out]) => {
      const photos = content[list].map(id => content.photos.find(p => p.id === id)).filter(Boolean);
      const wrap = document.createElement('div');
      wrap.className = 'olist';
      wrap.dataset.list = list;
      const h = document.createElement('h2');
      h.textContent = title;
      const n = document.createElement('small');
      n.textContent = `${photos.length} van ${LIMITS[list]}`;
      h.append(n);
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = photos.length ? hint : none;
      wrap.append(h, note);
      if (photos.length) {
        const ul = document.createElement('ul');
        ul.className = 'strip';
        ul.setAttribute('aria-label', title);
        photos.forEach((p, i) => ul.append(slot(list, p, i, photos.length, out)));
        wrap.append(ul);
      }
      return wrap;
    }));
  }

  function slot(list, p, i, n, out) {
    const li = $('#slot-tpl').content.firstElementChild.cloneNode(true);
    li.dataset.id = p.id;
    const img = $('img', li);
    img.src = p.thumb || p.src;
    img.alt = p.alt || '';
    $('b', li).textContent = i + 1;
    const prev = $('.prev', li), next = $('.next', li), x = $('.x', li);
    prev.disabled = i === 0;
    next.disabled = i === n - 1;
    x.setAttribute('aria-label', out);
    x.title = out;
    prev.addEventListener('click', () => reorder(li, list, p.id, -1));
    next.addEventListener('click', () => reorder(li, list, p.id, 1));
    x.addEventListener('click', () => reorder(li, list, p.id, 0));
    return li;
  }

  async function reorder(li, list, id, dir) {
    li.classList.add('busy');
    const r = await run(() => (dir ? call('order', { list, id, dir }) : call('flag', { id, list, on: false })));
    li.classList.remove('busy');
    if (!r) return;
    setContent(r.content);
    renderChips();
    renderPhotos();
    if (!dir) { toast(list === 'hero' ? 'Uit de slider gehaald.' : 'Uit Recent werk gehaald.'); return; }
    const moved = $(`#order [data-list="${list}"] .slot[data-id="${id}"]`);
    const btn = moved && $(dir < 0 ? '.prev' : '.next', moved);
    (btn && !btn.disabled ? btn : moved && $(dir < 0 ? '.next' : '.prev', moved))?.focus();
  }

  function renderPhotos() {
    renderOrder();
    const solo = cat === 'veerle';
    const list = content.photos.filter(p => p.cat === cat);
    const title = cats.find(c => c.slug === cat)?.title || '';
    $('#cat-hint').textContent = solo
      ? 'Deze foto staat bij "Over mij". Een nieuwe foto vervangt de vorige.'
      : `De eerste 3 foto's draaien mee in de knop op de homepage; de eerste staat in het midden. Nieuwe foto's komen achteraan.`;
    $('#upload-label').textContent = solo ? (list.length ? 'Andere foto kiezen' : 'Foto kiezen') : "Foto's toevoegen";
    $('#files').multiple = !solo;
    const counts = $('#counts');
    counts.textContent = solo ? '' :
      `Slider bovenaan: ${content.hero.length} van ${LIMITS.hero} · Recent werk: ${content.recent.length} van ${LIMITS.recent}`;
    const tips = [];
    if (!solo && content.hero.length % 3) tips.push('Tip: kies 3, 6 of 9 slider-foto\'s. Op een computer staan er 3 naast elkaar.');
    if (!solo && content.recent.length < LIMITS.recent) tips.push('Bij "Recent werk" vullen je nieuwste foto\'s de lege plaatsen aan.');
    for (const t of tips) { const s = document.createElement('small'); s.textContent = t; counts.append(s); }
    $('#empty').hidden = list.length > 0;
    $('#cards').replaceChildren(...list.map((p, i) => card(p, i, list.length, solo)));
    renderCatman(); // aantallen per categorie blijven zo kloppen
  }

  function card(p, i, n, solo) {
    const li = $('#card-tpl').content.firstElementChild.cloneNode(true);
    li.dataset.id = p.id;
    if (solo) li.classList.add('solo');
    const img = $('img', li);
    img.src = p.thumb || p.src;
    img.alt = p.alt || '';
    const pos = $('.pos', li);
    pos.textContent = solo ? 'Jouw foto' : `Foto ${i + 1}`;
    if (!solo && i === 0) { const em = document.createElement('em'); em.textContent = 'omslag'; pos.append(em); }

    const prev = $('.prev', li), next = $('.next', li), first = $('.first', li);
    if (solo) { $('.move', li).remove(); $('.flags', li).remove(); $('.alt', li).remove(); $('.mv', li).remove(); }
    else {
      const sel = $('.mv select', li);
      sel.id = `mv-${p.id}`;
      $('.mv', li).htmlFor = sel.id;
      for (const k of cats) sel.add(new Option(k.title, k.slug, false, k.slug === p.cat));
      sel.addEventListener('change', () => {
        const to = cats.find(k => k.slug === sel.value);
        act(li, 'photo_cat', { id: p.id, cat: sel.value }, `Verplaatst naar ${to ? to.title : 'de andere categorie'}.`);
      });
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
      first.disabled = i === 0;
      prev.addEventListener('click', () => act(li, 'move', { id: p.id, dir: -1 }));
      next.addEventListener('click', () => act(li, 'move', { id: p.id, dir: 1 }));
      first.addEventListener('click', () => act(li, 'move', { id: p.id, dir: 'first' }, 'Staat nu vooraan.'));
      for (const box of $$('[data-flag]', li)) {
        const list = box.dataset.flag;
        box.checked = content[list].includes(p.id);
        box.addEventListener('change', () => act(li, 'flag', { id: p.id, list, on: box.checked }));
      }
    }

    const alt = $('.alt input', li) || document.createElement('input');
    alt.value = p.alt || '';
    alt.addEventListener('change', async () => {
      const r = await run(() => call('alt', { id: p.id, alt: alt.value.trim() }));
      if (r) { setContent(r.content); toast('Beschrijving bewaard.'); }
    });
    alt.addEventListener('keydown', e => { if (e.key === 'Enter') alt.blur(); });

    const confirm = $('.confirm', li);
    $('.del', li).addEventListener('click', () => { confirm.hidden = false; $('.no', confirm).focus(); });
    $('.no', confirm).addEventListener('click', () => { confirm.hidden = true; $('.del', li).focus(); });
    $('.yes', confirm).addEventListener('click', () => act(li, 'delete', { id: p.id }, 'Foto verwijderd.'));
    return li;
  }

  async function act(li, action, body, done) {
    li.classList.add('busy');
    const r = await run(() => call(action, body));
    li.classList.remove('busy');
    if (!r) { renderPhotos(); return; }
    setContent(r.content);
    renderChips();
    renderPhotos();
    if (r.error) toast(r.error, true);
    else if (done) toast(done);
    if (action === 'move') $(`.card[data-id="${body.id}"] ${body.dir === -1 ? '.prev' : body.dir === 1 ? '.next' : '.pos'}`)?.focus?.();
  }

  /* ---- categorieën toevoegen, hernoemen, verschuiven en verwijderen ---- */

  const MAX_CATS = 8;

  function openCatman(open) {
    $('#catman').hidden = !open;
    $('#catman-open').setAttribute('aria-expanded', String(open));
    if (open) { renderCatman(); $('#catman-h').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else $('#catman-open').focus();
  }
  $('#catman-open').addEventListener('click', () => openCatman($('#catman').hidden));
  $('#catman-close').addEventListener('click', () => openCatman(false));

  function renderCatman() {
    if ($('#catman').hidden) return;
    $('#catlist').replaceChildren(...cats.map((k, i) => crow(k, i)));
    const full = cats.length >= MAX_CATS;
    $('#catadd-btn').disabled = full;
    for (const el of $$('#catadd input')) el.disabled = full;
    const note = $('#catadd-note');
    note.hidden = !full;
    note.textContent = full ? `Je hebt het maximum van ${MAX_CATS} categorieën bereikt. Verwijder er eerst een.` : '';
  }

  function crow(k, i) {
    const li = $('#crow-tpl').content.firstElementChild.cloneNode(true);
    li.dataset.slug = k.slug;
    $('.cn', li).textContent = i + 1;
    const title = $('[name=title]', li), sub = $('[name=sub]', li), save = $('.save', li);
    title.id = `ct-${k.slug}`; title.closest('label').htmlFor = title.id;
    sub.id = `cs-${k.slug}`; sub.closest('label').htmlFor = sub.id;
    title.value = k.title;
    sub.value = k.sub || '';
    const changed = () => { save.hidden = title.value.trim() === k.title && sub.value.trim() === (k.sub || ''); };
    title.addEventListener('input', changed);
    sub.addEventListener('input', changed);
    const doSave = async () => {
      if (save.hidden) return;
      if (!title.value.trim()) { toast('Geef de categorie een naam.', true); title.focus(); return; }
      const r = await catAct('cat_edit', { slug: k.slug, title: title.value, sub: sub.value }, 'Categorie bewaard.');
      if (r && !r.error) $(`#ct-${k.slug}`)?.focus();
    };
    save.addEventListener('click', doSave);
    for (const el of [title, sub]) el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSave(); } });

    const up = $('.up', li), down = $('.down', li);
    up.disabled = i === 0;
    down.disabled = i === cats.length - 1;
    const move = async dir => {
      const r = await catAct('cat_move', { slug: k.slug, dir });
      const row = r && $(`.crow[data-slug="${k.slug}"]`);
      const btn = row && $(dir < 0 ? '.up' : '.down', row);
      (btn && !btn.disabled ? btn : row && $(dir < 0 ? '.down' : '.up', row))?.focus();
    };
    up.addEventListener('click', () => move(-1));
    down.addEventListener('click', () => move(1));

    const inCat = () => content.photos.filter(p => p.cat === k.slug).length;
    const n0 = inCat();
    $('.count', li).textContent = n0 === 1 ? '1 foto' : `${n0} foto's`;
    const del = $('.del', li), confirm = $('.confirm', li);
    del.addEventListener('click', () => {
      const n = inCat();
      if (n) { toast(`Er staan nog ${n === 1 ? '1 foto' : `${n} foto's`} in ${k.title}. Verplaats of verwijder die eerst.`, true); return; }
      if (cats.length <= 1) { toast('Je hebt minstens één categorie nodig.', true); return; }
      $('span', confirm).textContent = `Categorie "${k.title}" verwijderen? De tekst en prijs van deze categorie verdwijnen ook.`;
      confirm.hidden = false;
      $('.no', confirm).focus();
    });
    $('.no', confirm).addEventListener('click', () => { confirm.hidden = true; del.focus(); });
    $('.yes', confirm).addEventListener('click', async () => {
      const r = await catAct('cat_delete', { slug: k.slug }, `Categorie "${k.title}" verwijderd.`);
      if (r && !r.error) ($('#catlist .crow input') || $('#catadd-title')).focus();
    });
    return li;
  }

  async function catAct(action, body, done) {
    const box = $('#catman');
    box.classList.add('busy');
    const r = await run(() => call(action, body));
    box.classList.remove('busy');
    if (!r) return null;
    setContent(r.content);
    renderChips();
    renderPhotos();
    renderForms();
    if (r.error) toast(r.error, true);
    else if (done) toast(done);
    return r;
  }

  $('#catadd').addEventListener('submit', async e => {
    e.preventDefault();
    const title = $('#catadd-title'), sub = $('#catadd-sub');
    if (!title.value.trim()) { toast('Geef de nieuwe categorie een naam.', true); title.focus(); return; }
    const name = title.value.trim();
    const r = await catAct('cat_add', { title: title.value, sub: sub.value });
    if (!r || r.error) return;
    title.value = '';
    sub.value = '';
    cat = r.slug || cat;
    renderChips();
    renderPhotos();
    openCatman(false);
    toast(`"${name}" is toegevoegd. Voeg er nu foto's aan toe.`);
    $(`.chip[data-cat="${cat}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  });

  /* ---- opladen: eerst verkleinen in de browser, dan versturen ---- */

  async function decode(file) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  }

  function resize(source, max) {
    const w0 = source.naturalWidth || source.width, h0 = source.naturalHeight || source.height;
    const k = Math.min(1, max / Math.max(w0, h0));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w0 * k);
    canvas.height = Math.round(h0 * k);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  const toBlob = canvas => new Promise((ok, fail) =>
    canvas.toBlob(b => (b ? ok(b) : fail(new Error('Kon de foto niet verkleinen.'))), 'image/jpeg', QUALITY));

  async function prepare(file) {
    let source;
    try { source = await decode(file); }
    catch { throw new Error(`"${file.name}" kan niet gelezen worden. Kies een JPG- of PNG-foto.`); }
    const big = resize(source, MAX);
    const small = resize(big, THUMB);
    source.close?.();
    return { full: await toBlob(big), thumb: await toBlob(small), w: big.width, h: big.height };
  }

  $('#files').addEventListener('change', async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const target = cat;
    const box = $('.uploader'), bar = $('#progress-bar'), text = $('#progress-text');
    box.classList.add('busy');
    $('#progress').hidden = false;
    let ok = 0;
    for (const [i, file] of files.entries()) {
      text.textContent = files.length > 1 ? `Foto ${i + 1} van ${files.length} wordt opgeladen…` : 'Foto wordt opgeladen…';
      bar.style.width = `${(i / files.length) * 100 + 5}%`;
      const r = await run(async () => {
        const f = await prepare(file);
        const form = new FormData();
        form.append('full', f.full, 'foto.jpg');
        form.append('thumb', f.thumb, 'klein.jpg');
        return call('upload', form, `?cat=${encodeURIComponent(target)}&w=${f.w}&h=${f.h}`);
      });
      if (!r) { if (!$('#expired').hidden) break; continue; }
      ok++;
      setContent(r.content);
      if (cat === target) renderPhotos();
      renderChips();
    }
    bar.style.width = '100%';
    setTimeout(() => { $('#progress').hidden = true; bar.style.width = '0'; }, 600);
    box.classList.remove('busy');
    if (ok) toast(ok === 1 ? 'Foto toegevoegd.' : `${ok} foto's toegevoegd.`);
    if (ok && target !== 'veerle') $('#cards').lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* ---------------------------------------------------------------- teksten en instellingen */

  function field(key, label, { rows = 0, type = 'text', help = '' } = {}) {
    const wrap = document.createElement('label');
    wrap.className = 'field';
    wrap.htmlFor = `f-${key}`;
    const span = document.createElement('span');
    span.textContent = label;
    const input = document.createElement(rows > 1 ? 'textarea' : 'input');
    input.id = `f-${key}`;
    input.name = key;
    if (rows > 1) input.rows = rows; else input.type = type;
    if (type === 'email') input.autocomplete = 'email';
    input.maxLength = 5000;
    input.value = content.texts[key] || '';
    wrap.append(span, input);
    if (help) { const s = document.createElement('small'); s.textContent = help; wrap.append(s); }
    return wrap;
  }

  function renderForms() {
    const typed = {};
    if (dirty) for (const el of $$('#f-teksten [name], #f-instellingen [name]')) typed[el.name] = el.value;
    const ft = $('#f-teksten');
    ft.replaceChildren(...TEXTS(cats).map(([key, label, rows, help]) => {
      if (key === 'h') { const h = document.createElement('h3'); h.textContent = label; return h; }
      return field(key, label, { rows, help });
    }));
    const fs = $('#f-instellingen');
    fs.replaceChildren(...SETTINGS.map(([key, label, type, help]) => {
      if (key === 'h') { const h = document.createElement('h3'); h.textContent = label; return h; }
      return field(key, label, { type, help });
    }));
    for (const [k, v] of Object.entries(typed)) { const el = document.getElementById(`f-${k}`); if (el) el.value = v; }
  }

  for (const [id, name] of [['#f-teksten', 'teksten'], ['#f-instellingen', 'instellingen']]) {
    $(id).addEventListener('input', () => { dirty = name; updateSavebar(); });
    $(id).addEventListener('submit', e => { e.preventDefault(); save(); });
  }

  function current() {
    return $$('.tabs [role=tab]').find(t => t.getAttribute('aria-selected') === 'true').id.slice(4);
  }

  function updateSavebar() {
    $('#savebar').hidden = !(dirty && dirty === current());
  }

  function validate(form) {
    let bad = null;
    for (const el of $$('input', form)) {
      const wrap = el.closest('.field');
      wrap.classList.remove('invalid');
      $('.err', wrap)?.remove();
      const v = el.value.trim();
      let msg = '';
      if (el.name === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) msg = 'Dit lijkt geen geldig e-mailadres.';
      if (el.name === 'facebook' && v && !/^https:\/\/(www\.|m\.)?facebook\.com\/\S+$/.test(v)) msg = 'Plak de volledige link, die begint met https://www.facebook.com/';
      if (el.name === 'telefoon' && v && !/^(\+|00|0)[\d\s./-]{8,18}$/.test(v)) msg = 'Dit lijkt geen geldig telefoonnummer.';
      if (el.name === 'kbo' && v && !/^(BE)?\s?[01][\d\s.]{9,13}$/i.test(v)) msg = 'Een ondernemingsnummer heeft 10 cijfers en begint met 0 of 1.';
      if (msg) {
        wrap.classList.add('invalid');
        el.setAttribute('aria-invalid', 'true');
        const s = document.createElement('small');
        s.className = 'err';
        s.textContent = msg;
        wrap.append(s);
        bad ||= el;
      } else el.removeAttribute('aria-invalid');
    }
    bad?.focus();
    return !bad;
  }

  async function save() {
    const form = $(`#f-${dirty}`);
    if (!form || !validate(form)) return;
    const texts = {};
    for (const el of $$('input, textarea', form)) texts[el.name] = el.name === 'over_lang' || el.tagName === 'TEXTAREA' ? el.value.replace(/\r/g, '').trim() : el.value.trim();
    const btn = $('#save');
    btn.disabled = true;
    $('#save-state').textContent = 'Bezig met bewaren…';
    const r = await run(() => call('texts', { texts }));
    btn.disabled = false;
    $('#save-state').textContent = 'Niet-bewaarde wijzigingen';
    if (!r) return;
    setContent(r.content);
    dirty = null;
    updateSavebar();
    toast('Bewaard. Je ziet het meteen op de site.');
  }
  $('#save').addEventListener('click', save);

  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------------------------------------------------------- starten */

  async function start() {
    let me = null;
    try {
      me = await call('me');
    } catch (err) {
      if (window.VI_DEMO_SEED) {
        demo = true;
        content = structuredClone(window.VI_DEMO_SEED);
        cats = window.VI_DEMO_CATS;
        me = demoCall('me');
        $('#demo').hidden = false;
        $('#logout').hidden = true;
      } else {
        $('#loading').hidden = true;
        showExpired(err instanceof Expired && err.message === 'offline');
        return;
      }
    }
    content = me.content;
    cats = me.cats;
    cat = cats[0].slug;
    $('#who').textContent = me.email;
    $('#who2').textContent = me.email;
    $('#loading').hidden = true;
    renderChips();
    renderPhotos();
    renderForms();
    selectTab(tabs[0]);
  }

  start();
})();
