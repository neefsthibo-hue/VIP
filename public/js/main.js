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

  /* ---- portfolio: draai aan de knop ---- */
  const dial = $('.dial');
  if (dial) {
    const box = dial.closest('.knobbox');
    const labels = $$('.dl', dial), groups = $$('.fg', box), stage = $('.stage', box);
    const hubTitle = $('.hub i', dial), hubCount = $('.hub small', dial);
    const sub = $('.foot .sub', box), all = $('.foot .more', box);
    const n = labels.length, step = 360 / n;
    const mod = i => ((i % n) + n) % n;
    const shortest = (from, to) => { let d = mod(to - from); if (d > n / 2) d -= n; return d; };
    let cur = 0, rot = 0;

    const place = () => labels.forEach((b, i) => b.style.setProperty('--a', `${i * step - rot}deg`));
    const show = i => { // wissel de foto's en de teksten naar categorie i
      if (i === cur) return;
      const dir = Math.sign(shortest(cur, i)) || 1, old = groups[cur], next = groups[i];
      next.classList.add('park'); // de nieuwe foto's klaarzetten aan de kant waar ze vandaan komen
      next.style.setProperty('--dir', dir);
      void next.offsetWidth;
      next.classList.remove('park');
      old.style.setProperty('--dir', -dir);
      old.classList.remove('on');
      next.classList.add('on');
      labels[cur].setAttribute('aria-pressed', 'false');
      labels[i].setAttribute('aria-pressed', 'true');
      cur = i;
      const b = labels[i];
      hubTitle.textContent = b.textContent;
      hubCount.textContent = b.dataset.count;
      sub.textContent = b.dataset.sub;
      all.href = b.dataset.href;
      all.textContent = `Alles in ${b.textContent}`;
    };
    const turnTo = i => { const d = shortest(cur, mod(i)); if (!d) return; rot += d * step; place(); show(mod(i)); };

    let drag = null, dragged = false;
    labels.forEach((b, i) => b.addEventListener('click', () => { if (!dragged) turnTo(i); }));
    dial.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      turnTo(cur + d);
      labels[cur].focus();
    });

    // De knop zelf ronddraaien met muis of vinger; loslaten klikt hem vast op de dichtste stand
    const angle = e => {
      const r = dial.getBoundingClientRect();
      return Math.atan2(e.clientX - (r.left + r.width / 2), (r.top + r.height / 2) - e.clientY) * 180 / Math.PI;
    };
    dial.addEventListener('pointerdown', e => {
      if (e.button) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, last: angle(e), turned: 0, rot0: rot, live: false };
      dragged = false;
    });
    dial.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.live) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
        drag.live = dragged = true;
        dial.setPointerCapture(e.pointerId);
        dial.classList.add('grab');
      }
      let a = angle(e), da = a - drag.last;
      if (da > 180) da -= 360;
      if (da < -180) da += 360;
      drag.last = a;
      drag.turned += da;
      rot = drag.rot0 - drag.turned;
      place();
      show(mod(Math.round(rot / step)));
    });
    const release = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const live = drag.live;
      drag = null;
      if (!live) return;
      dial.classList.remove('grab');
      rot = Math.round(rot / step) * step;
      place();
      setTimeout(() => { dragged = false; });
    };
    dial.addEventListener('pointerup', release);
    dial.addEventListener('pointercancel', release);

    // Over de foto's vegen draait de knop één stand verder
    let swipe = null, swiped = false;
    stage.addEventListener('pointerdown', e => { swipe = { id: e.pointerId, x: e.clientX, y: e.clientY }; swiped = false; });
    stage.addEventListener('pointerup', e => {
      if (!swipe || e.pointerId !== swipe.id) return;
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { swiped = true; turnTo(cur + (dx < 0 ? 1 : -1)); }
    });
    stage.addEventListener('pointercancel', () => { swipe = null; });
    stage.addEventListener('click', e => { if (swiped) { e.preventDefault(); swiped = false; } }, true);
    stage.addEventListener('dragstart', e => e.preventDefault());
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

  /* ---- scroll-effecten: zacht in beeld en wat diepte (niet bij "minder beweging") ---- */
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    // Foto's bij "Recent werk" krijgen een kader, zodat de foto erin kan meebewegen
    $$('.stagger img').forEach(img => {
      const box = document.createElement('span');
      box.className = 'pz';
      img.replaceWith(box);
      box.append(img);
    });
    $$('.gallery').forEach(g => g.classList.add('depth'));

    // In beeld schuiven: elk blok één keer, kort na elkaar binnen dezelfde groep
    const reveal = new IntersectionObserver(list => list.forEach(e => {
      if (e.isIntersecting || e.boundingClientRect.bottom < 0) { e.target.classList.add('in'); reveal.unobserve(e.target); }
    }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    [
      ['.intro, .pagehead, .quote, .cta, .about .txt, .contact .txt, .legaltext', ':scope > *'],
      ['.head', ':scope > div > *, :scope > a'],
      ['.knobbox', ':scope > *'],
      ['.about .wrap', ':scope > .ph, :scope > img'],
      ['.steps', ':scope > div'],
      ['.insta', ':scope > .label, :scope > .handle'],
      ['.grid6', ':scope > img'],
      ['.stagger > div', ':scope > .pz'],
      ['.contact .wrap', ':scope > form'],
      ['.gallery', ':scope > button', 3],
    ].forEach(([parents, kids, cols]) => $$(parents).forEach(p => {
      p.querySelectorAll(kids).forEach((el, i) => {
        el.classList.add('rv');
        el.style.setProperty('--i', cols ? i % cols : Math.min(i, 5));
        reveal.observe(el);
      });
    }));

    // Diepte: foto's bewegen iets trager dan de pagina, de tweede kolom van "Recent werk" sneller
    const hero = $('.hero'), slides = $('.hero .slides');
    if (hero && slides) hero.classList.add('depth');
    const depth = new Map();
    $$('.stagger > div + div').forEach(el => depth.set(el, 'col'));
    $$('.pz img, .gallery.depth button img').forEach(el => depth.set(el, 'img'));
    const seen = new Set();
    const watch = new IntersectionObserver(list => list.forEach(e => {
      if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target);
    }), { rootMargin: '120px 0px' });
    depth.forEach((_, el) => watch.observe(el.closest('.pz, button') || el));
    const target = box => (box.matches('.pz, button') ? box.firstElementChild : box);

    let ticking = false;
    const frame = () => {
      ticking = false;
      const vh = innerHeight;
      if (hero && slides) {
        const y = Math.min(scrollY, hero.offsetHeight);
        slides.style.transform = y > 0 ? `translate3d(0,${(y * 0.22).toFixed(1)}px,0)` : '';
      }
      seen.forEach(box => {
        const el = target(box), r = box.getBoundingClientRect();
        const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2)));
        if (depth.get(el) === 'col') el.style.transform = `translate3d(0,${(p * Math.min(70, innerWidth * 0.06)).toFixed(1)}px,0)`;
        else if (depth.get(el) === 'img') el.style.setProperty('--py', `${(p * r.height * 0.05).toFixed(1)}px`);
      });
    };
    const kick = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
    addEventListener('scroll', kick, { passive: true });
    addEventListener('resize', kick);
    kick();
  }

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
