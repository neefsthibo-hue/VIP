/* Veerle Illegems Photography — menu, slider, lightbox en contactformulier */
{
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* Lege, optionele blokken verbergen (op de echte site doet de server dit al) */
  $$('[data-section]').forEach(s => { const t = $('[data-text]', s); if (t && !t.textContent.trim()) s.remove(); });
  $$('a[data-tel], a[data-wa]').forEach(a => { if (a.getAttribute('href') === '#') a.remove(); });

  /* Facebook-links zonder adres verbergen (op de echte site doet de server dit al) */
  $$('a[data-fb]').forEach(a => { if (a.getAttribute('href') === '#') a.remove(); });

  /* ---- menu ---- */
  const menu = $('#menu');
  const openBtn = $('.menu-btn');
  const setMenu = open => {
    if (!menu) return;
    menu.hidden = !open;
    openBtn?.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('locked', open);
    if (open) $('.close', menu)?.focus(); else openBtn?.focus();
  };
  openBtn?.addEventListener('click', () => setMenu(true));
  $('.close', menu || document)?.addEventListener('click', () => setMenu(false));
  $$('#menu a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  /* ---- hero-slider ---- */
  const slides = $('.slides');
  if (slides) {
    const prev = $('.ctrl .prev'), next = $('.ctrl .next'), count = $('.ctrl .count');
    const pages = () => Math.max(1, Math.round(slides.scrollWidth / slides.clientWidth));
    const page = () => Math.min(pages(), Math.round(slides.scrollLeft / slides.clientWidth) + 1);
    const pad = n => String(n).padStart(2, '0');
    const update = () => {
      count.textContent = `${pad(page())} / ${pad(pages())}`;
      prev.disabled = page() === 1;
      next.disabled = page() === pages();
    };
    const go = d => slides.scrollTo({ left: slides.scrollLeft + d * slides.clientWidth, behavior: 'smooth' });
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    slides.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    slides.tabIndex = 0;
    slides.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });
    addEventListener('resize', update);
    update();
  }

  /* ---- lightbox voor de galerij ---- */
  const lb = $('#lb');
  const shots = $$('.gallery button');
  if (lb && shots.length) {
    const img = $('img', lb), count = $('.count', lb);
    let i = 0, last = null;
    const show = n => {
      i = (n + shots.length) % shots.length;
      const s = $('img', shots[i]);
      img.src = s.dataset.full || s.currentSrc || s.src;
      img.alt = s.alt;
      count.textContent = `${i + 1} / ${shots.length}`;
    };
    const open = n => { last = document.activeElement; show(n); lb.hidden = false; document.body.classList.add('locked'); $('.x', lb).focus(); };
    const close = () => { lb.hidden = true; document.body.classList.remove('locked'); last?.focus(); };
    shots.forEach((b, n) => b.addEventListener('click', () => open(n)));
    $('.x', lb).addEventListener('click', close);
    $('.prev', lb).addEventListener('click', () => show(i - 1));
    $('.next', lb).addEventListener('click', () => show(i + 1));
    lb.addEventListener('click', e => { if (e.target === lb) close(); });
    addEventListener('keydown', e => {
      if (lb.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') show(i + 1);
      if (e.key === 'ArrowLeft') show(i - 1);
    });
  }

  addEventListener('keydown', e => { if (e.key === 'Escape' && menu && !menu.hidden) setMenu(false); });

  /* ---- contactformulier (Web3Forms) ---- */
  $$('form[data-form]').forEach(form => {
    const status = $('.status', form);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const key = form.dataset.key;
      if (!key || key.startsWith('JOUW')) {
        status.textContent = 'Het formulier is nog niet gekoppeld. Stuur intussen een bericht via Instagram.';
        return;
      }
      status.textContent = 'Bezig met versturen…';
      const data = new FormData(form);
      data.append('access_key', key);
      try {
        const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', body: data });
        if (!r.ok) throw new Error();
        form.reset();
        status.textContent = 'Bedankt! Je bericht is verstuurd. Ik neem snel contact met je op.';
      } catch {
        status.textContent = 'Versturen lukte niet. Stuur je bericht via Instagram of e-mail.';
      }
    });
  });
}
