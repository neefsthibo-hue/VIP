"""Genereert de pagina's van veerleillegems.be in ../public/ en de startinhoud in ../src/seed.json.

De pagina's bevatten vaste plekken (data-slot, data-text, ...) die de Worker op Cloudflare
bij elk bezoek invult met wat Veerle in /beheer heeft ingesteld. Zonder Worker (bv. als
voorbeeld) tonen ze gewoon de startinhoud hieronder.
"""
from pathlib import Path
from html import escape
import json
import re

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public'
IG = 'https://www.instagram.com/veerle.illegems'
SITE = 'https://veerleillegems.be'
AREA = ['Hoevenen', 'Stabroek', 'Kapellen', 'Ekeren', 'Brasschaat', 'Antwerpen']

SEO = {  # titel in Google per categorie
    'liefde': 'Huwelijksfotograaf Hoevenen & Antwerpen',
    'mensen': 'Portretfotograaf Hoevenen & Antwerpen',
    'dieren': 'Huisdierenfotograaf Hoevenen & Antwerpen',
    'events': 'Eventfotograaf Hoevenen & Antwerpen',
    'kunst': 'Fine art & conceptuele fotografie',
}

CATS = [
    # slug, titel, onderschrift, foto's (bestand, beschrijving) — de eerste foto is de omslag
    ('liefde', 'Liefde', 'Huwelijk & koppels', [
        ('trouwwagen', 'Voeten van de bruid uit het raam van een witte trouwwagen'),
        ('bruid-boeket', 'Bruid met een boeket droogbloemen'),
        ('koppel-zwanger', 'Zwangerschapsportret van een koppel in zwart-wit'),
    ]),
    ('mensen', 'Mensen', 'Portret', [
        ('hoed', 'Vrouw met een hoed in zwart-wit'),
        ('portret-zwartwit', 'Zwart-witportret van een vrouw in een donkere studio'),
        ('closeup', 'Close-upportret van een vrouw'),
        ('rozen', 'Portret met rode rozen'),
        ('waterval', 'Vrouw met opgeheven armen bij een waterval'),
        ('jeansjas', 'Beschilderde jeansjas met zonnebloem en vlinder'),
        ('spiegeling', 'Man met een spiegeling in zwart-wit'),
    ]),
    ('dieren', 'Dieren', 'Dierenvriend', [
        ('teckel', 'Teckel op een bospad in de herfst'),
        ('herder', 'Herder in close-up'),
        ('border-collie', 'Border collie in zwart-wit'),
        ('witte-hond', 'Witte hond in de herfstbladeren'),
        ('chihuahua', 'Chihuahua in zwart-wit'),
    ]),
    ('events', 'Events', 'Podium & feest', [
        ('zangeres', 'Zangeres op een donker podium'),
    ]),
    ('kunst', 'Kunst', 'Art · fotografie', [
        ('wolk', 'Vrouw met een wolk voor het gezicht'),
        ('rode-tule', 'Benen in rode tule tussen rozenblaadjes'),
        ('schilderij', 'Rode schilderijen met koikarpers'),
        ('sinaasappel', 'Stilleven met sinaasappel en blauwe bessen'),
        ('bessen', 'Donker stilleven met bessen'),
        ('slak', 'Slak op hout in zwart-wit'),
    ]),
]
HERO = ['portret-zwartwit', 'bruid-boeket', 'herder', 'rozen', 'border-collie', 'wolk']
RECENT = ['rozen', 'koppel-zwanger', 'border-collie', 'rode-tule']
INSTA = ['sinaasappel', 'witte-hond', 'spiegeling', 'jeansjas', 'waterval', 'bessen']  # de 6 'nieuwste'

TEXTS = {
    # Concepten in Veerles stijl; zij past ze aan in /beheer. Geen review: die komt pas als er een echte is.
    'intro': 'Fotografe in Hoevenen en omgeving voor liefde, mensen, dieren, events en kunst.',
    'over_kort': ('Ik fotografeer wat mensen raakt: liefde, mensen, dieren, events en kunst. '
                  'Ik hou van licht en schaduw, van zwart-wit en van beelden met een verhaal. '
                  'Tijdens een shoot neem ik de tijd, zodat je je op je gemak voelt en gewoon jezelf kunt zijn.'),
    'over_lang': ('Ik ben Veerle, fotografe uit Hoevenen. Fotograferen is voor mij momenten vasthouden die anders voorbijgaan: '
                  'een blik, een hand die een andere vastneemt, een hond die even stilzit.\n\n'
                  'Mijn beelden zijn vaak donker en intiem, met veel zwart-wit en een kleuraccent hier en daar. '
                  'Ik werk graag met natuurlijk licht en met de plek die bij jou past.\n\n'
                  'Een shoot met mij is rustig en ontspannen. Je hoeft niet te kunnen poseren: ik help je waar nodig '
                  'en laat je zo veel mogelijk jezelf zijn.'),
    'review': '',
    'review_naam': '',
    'email': '',
    'facebook': '',
    'w3f_key': '',
    'telefoon': '',
    'adres': '',
    'kbo': '',
}
CAT_TEXTS = {
    'liefde': 'Jullie trouwdag, een verloving of een zwangerschapsshoot: ik leg de grote momenten vast, en vooral de kleine daartussen.',
    'mensen': 'Een portret dat echt over jou gaat. In de studio of op locatie, in kleur of in zwart-wit.',
    'dieren': 'Je hond, kat of paard hoort er gewoon bij. Ik neem de tijd, zodat ook je dier zich op zijn gemak voelt.',
    'events': 'Een optreden, een feest of een bijzondere dag: ik fotografeer de sfeer zoals ze echt was.',
    'kunst': 'Vrij werk en concepten waarin ik mijn eigen beeldtaal zoek. Heb je een idee? Ik denk graag mee.',
}
for slug, *_ in CATS:
    TEXTS[f'cat_{slug}'] = CAT_TEXTS[slug]
    TEXTS[f'prijs_{slug}'] = ''


HOT = ("<script type=\"module\">const h=self.claude?.hot,$=i=>document.getElementById(i),v=e=>/checkbox|radio/.test(e.type)?e.checked:e.value,was={},t={},L=new Promise(r=>addEventListener('DOMContentLoaded',r)).then(()=>document.querySelectorAll('input,textarea,select').forEach(e=>{if(/^[cr]|-o/.test(e.type)||!/[^a-z](file|select-m.*|pass(wd|words?|code|phrase|port)?|pwd|[a-z]*(secret|token)|(api|private)[\\W_]*keys?|cc(n.*)?|(credit|debit)?card(n.*)?|cv[vc]|security[\\W_]*(code|num.*)|ssn|iban|pin(code)?|t?otp|(account|routing)[\\W_]*n(um(ber)?|o)|one-time)[^a-z]/i.test(['',e.type,e.id,e.name,e.autocomplete,e.ariaLabel,e.placeholder,e.labels?.[0]?.textContent,''].join().replace(/[A-Z]+/g,c=>' '+c)))was[e.id]=v(e)}));let n=0;for(const x of['keydown','pointerdown'])addEventListener(x,e=>e.isTrusted&&(n=0),true);addEventListener('input',e=>{t[e.target.id]=1;h?.snapshot(()=>({_:Object.keys(t).filter(i=>i in was&&$(i)).map(i=>[i,was[i],v($(i))]),n:n+1}))},true);h?.ready(async d=>{await L;if((n=d.n|0)<9)d._?.forEach(([i,a,b])=>{const e=$(i),c=e&&v(e);if(e&&was[i]===a&&c!==b)if(b===!!b)e.click();else if(e.value=b,e.value!==b)e.value=c;else for(const x of['input','change'])e.dispatchEvent(new Event(x,{bubbles:true}))})})</script>")

ICON_MENU = '<svg aria-hidden="true" width="28" height="12" viewBox="0 0 28 12" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M0 1h28M0 11h28"/></svg>'
ICON_X = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M2 2l18 18M20 2L2 20"/></svg>'
ARROW_L = '<svg aria-hidden="true" width="34" height="10" viewBox="0 0 34 10" fill="none" stroke="currentColor" stroke-width="1"><path d="M34 5H1M6 .5L1 5l5 4.5"/></svg>'
ARROW_R = '<svg aria-hidden="true" width="34" height="10" viewBox="0 0 34 10" fill="none" stroke="currentColor" stroke-width="1"><path d="M0 5h33M28 .5L33 5l-5 4.5"/></svg>'
ICON_IG = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.2" cy="6.8" r=".6" fill="currentColor"/></svg>'
ICON_FB = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3.5h-2.2A3.3 3.3 0 0 0 9.5 6.8V20.5M6.5 11h7.5"/></svg>'

PHOTOS = {f: a for c in CATS for f, a in c[3]}


def src(f):
    return f'img/{f}.jpg'


def img(f, extra=''):
    return f'<img src="{src(f)}" alt="{escape(PHOTOS[f])}" width="400" height="533" loading="lazy"{extra}>'


# ---------- stukken die de Worker opnieuw invult (zelfde opmaak als in src/worker.js) ----------

def hero_html():
    return ''.join(f'<img src="{src(f)}" alt="{escape(PHOTOS[f])}" width="400" height="533">' for f in HERO)


def count_text(n):
    return f'{n} {"beeld" if n == 1 else "beelden"}' if n else 'Binnenkort'


def dial_html():
    """Draaiknop met per categorie de eerste drie foto's (midden = omslag, dan links, dan rechts)."""
    step = 360 / len(CATS)
    labels = ''.join(
        f'<button type="button" class="dl" aria-pressed="{"false" if i else "true"}" data-href="{slug}.html" '
        f'data-sub="{escape(sub)}" data-count="{count_text(len(photos))}" style="--a:{i * step:g}deg">{title}</button>'
        for i, (slug, title, sub, photos) in enumerate(CATS))
    groups = ''
    for i, (slug, title, _, photos) in enumerate(CATS):
        figs = ''.join(f'<figure class="{c}">{img(f)}</figure>' for (f, _), c in zip(photos, ('c-m', 'c-l', 'c-r')))
        groups += f'<a class="fg{"" if i else " on"}" href="{slug}.html" aria-label="Bekijk alles in {title}">{figs or "<figure class=\"c-m\"><div class=\"ph\">Binnenkort</div></figure>"}</a>'
    slug, title, sub, photos = CATS[0]
    return (f'<div class="dial" role="group" aria-label="Kies een soort shoot"><span class="tick" aria-hidden="true"></span>{labels}'
            f'<div class="hub"><i>{title}</i><small>{count_text(len(photos))}</small></div></div>'
            f'<div class="flowbox"><div class="stage">{groups}</div>'
            f'<div class="foot"><span class="sub">{escape(sub)}</span><a class="more" href="{slug}.html">Alles in {title}</a></div></div>')


def recent_html():
    r = RECENT
    return (f'<div>{img(r[0], " style=\"aspect-ratio:4/5\"")}{img(r[2], " style=\"aspect-ratio:3/4\"")}</div>'
            f'<div>{img(r[1], " style=\"aspect-ratio:3/4\"")}{img(r[3], " style=\"aspect-ratio:4/5\"")}</div>')


def insta_html():
    return ''.join(img(f) for f in INSTA)


def gallery_html(photos):
    return ''.join(f'<button aria-label="Vergroot: {escape(a)}">{img(f)}</button>' for f, a in photos)


def paras(text):
    return ''.join(f'<p>{escape(p.strip())}</p>' for p in text.split('\n\n') if p.strip())


# ---------- gedeelde delen ----------

def head(title, desc, search, path='', extra=''):
    url = SITE + path
    return f'''<!DOCTYPE html>
<html lang="nl-BE">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)}</title>
<meta name="claude:search" content="{escape(search)}">
<meta name="description" content="{escape(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="nl_BE">
<meta property="og:url" content="{url}">
<meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(desc)}">
<meta property="og:image" content="{SITE}/img/portret-zwartwit.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="img/logo.svg" type="image/svg+xml">
<link rel="preload" href="fonts/bodoni-moda-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/hanken-grotesk-latin-300-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="css/fonts.css">
<link rel="stylesheet" href="css/style.css">
{extra}</head>
<body>
'''


def top(solid=False, current=''):
    links = [('index.html', 'Home')] + [(f'{c[0]}.html', c[1]) for c in CATS] + [('over-mij.html', 'Over mij'), ('contact.html', 'Contact')]
    nav = ''.join(f'<a href="{h}"{" aria-current=\"page\"" if h == current else ""}>{t}</a>' for h, t in links)
    return f'''<header class="top{' solid' if solid else ''}">
  <button class="menu-btn" aria-label="Menu openen" aria-expanded="false" aria-controls="menu">{ICON_MENU}</button>
  <a class="brand" href="index.html"><b>Veerle Illegems</b><small>PHOTOGRAPHY</small></a>
  <a class="to-contact" href="contact.html">Contact</a>
</header>
<div class="menu" id="menu" hidden role="dialog" aria-modal="true" aria-label="Menu">
  <button class="close" aria-label="Menu sluiten">{ICON_X}</button>
  <nav>{nav}</nav>
  <div class="sub"><a href="{IG}">Instagram</a><a href="#" data-fb>Facebook</a><span class="note">Hoevenen &amp; omgeving</span></div>
</div>
'''


FOOTER = f'''<footer>
  <img src="img/logo.svg" alt="" width="44" height="44">
  <nav aria-label="Voettekst"><a href="index.html#portfolio">Portfolio</a><a href="over-mij.html">Over mij</a><a href="over-mij.html#werkwijze">Werkwijze</a><a href="contact.html">Contact</a><a href="privacy.html">Privacy</a></nav>
  <div class="soc"><a href="{IG}" aria-label="Instagram">{ICON_IG}</a><a href="#" data-fb aria-label="Facebook">{ICON_FB}</a></div>
  <small>© 2026 Veerle Illegems Photography · Hoevenen &amp; omgeving</small>
  <small class="legal"><span data-section="adres"><span data-text="adres"></span></span><span data-section="kbo">Ondernemingsnummer <span data-text="kbo"></span></span></small>
</footer>
'''


def end(form=False):
    return f'<script src="js/main.js"></script>\n{HOT if form else ""}\n</body>\n</html>\n'


def contact_block(prefix, heading=True):
    opts = ''.join(f'<option>{c[1]}</option>' for c in CATS) + '<option>Cadeaubon</option><option>Iets anders</option>'
    h = '<h2>Klaar om jouw momenten <em>vast te leggen?</em></h2>' if heading else '<h2>Vertel me over <em>jouw shoot</em></h2>'
    return f'''<section class="contact dark" id="contact">
  <div class="wrap">
    <div class="txt">
      <span class="label">Contact</span>
      {h}
      <p>Vertel me wat je in gedachten hebt. Ik neem zo snel mogelijk contact met je op.</p>
      <div>
        <a href="#" data-email hidden></a>
        <a href="#" data-tel hidden></a>
        <a href="#" data-wa hidden>Stuur een WhatsApp</a>
        <a href="{IG}">Instagram · @veerle.illegems</a>
      </div>
    </div>
    <form data-form data-key="JOUW-WEB3FORMS-SLEUTEL">
      <input type="hidden" name="subject" value="Nieuwe aanvraag via de website">
      <input type="checkbox" name="botcheck" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="two">
        <label for="{prefix}-naam">Naam<input id="{prefix}-naam" name="naam" type="text" autocomplete="name" required></label>
        <label for="{prefix}-mail">E-mail<input id="{prefix}-mail" name="email" type="email" autocomplete="email" required></label>
      </div>
      <div class="two">
        <label for="{prefix}-soort">Soort shoot<select id="{prefix}-soort" name="soort">{opts}</select></label>
        <label for="{prefix}-datum">Gewenste datum<input id="{prefix}-datum" name="datum" type="text" placeholder="optioneel"></label>
      </div>
      <label for="{prefix}-bericht">Jouw verhaal<textarea id="{prefix}-bericht" name="bericht" rows="3" required></textarea></label>
      <button class="btn lilac" type="submit">Versturen</button>
      <p class="fine">Je gegevens gebruik ik alleen om je aanvraag te beantwoorden. Lees meer in de <a href="privacy.html">privacyverklaring</a>.</p>
      <p class="status" role="status" aria-live="polite"></p>
    </form>
  </div>
</section>
'''


STEPS = '''<section class="sand" id="werkwijze">
  <div class="wrap">
    <div class="head"><div><span class="label">Zo werkt het</span><h2>Van eerste berichtje <em>tot jouw beelden</em></h2></div></div>
    <div class="steps">
      <div><b>01</b><strong>Kennismaken</strong><p>We bespreken wat je wil laten vastleggen, waar en wanneer.</p></div>
      <div><b>02</b><strong>De shoot</strong><p>Ontspannen en op jouw tempo, op een plek die bij jou past.</p></div>
      <div><b>03</b><strong>Jouw beelden</strong><p>Je krijgt een zorgvuldig bewerkte selectie om te bewaren en te delen.</p></div>
    </div>
  </div>
</section>
'''

QUOTE = f'''<section class="dark quote" data-section="review">
  <span class="mark" aria-hidden="true">“</span>
  <p data-text="review">{escape(TEXTS['review'])}</p>
  <span class="label" data-text="review_naam">{escape(TEXTS['review_naam'])}</span>
</section>
'''

PORTRAIT = '<div class="ph" data-slot="portret" role="img" aria-label="Plaats voor een foto van Veerle">Foto van Veerle</div>'


# ---------- pagina's ----------

def home():
    ld = json.dumps({
        '@context': 'https://schema.org', '@type': 'ProfessionalService',
        'name': 'Veerle Illegems Photography', 'url': SITE + '/', 'image': SITE + '/img/portret-zwartwit.jpg',
        'logo': SITE + '/img/logo.svg', 'description': 'Fotografe voor huwelijken, portretten, huisdieren, events en fine art.',
        'areaServed': [{'@type': 'Place', 'name': a} for a in AREA], 'sameAs': [IG],
    }, ensure_ascii=False)
    return (head('Fotograaf Hoevenen & Antwerpen · Veerle Illegems Photography',
                 'Veerle Illegems is fotografe in Hoevenen, Stabroek, Kapellen, Ekeren, Brasschaat en Antwerpen: huwelijk, portret, huisdieren, events en fine art.',
                 'Portfoliowebsite van een fotografe met een fotoslider, een draaiknop om tussen vijf fotocategorieën te wisselen, recent werk, een over-mij-blok, werkwijze en een contactformulier. Donkere en ivoorkleurige vlakken met een elegante schreefletter. Vergelijkbaar met een trouw- of portretfotografensite.',
                 '/', f'<script type="application/ld+json">{ld}</script>\n')
            + f'''<section class="hero">
  <div class="scrim" aria-hidden="true"></div>
{top()}  <div class="slides" data-slot="hero" aria-label="Uitgelichte foto's">{hero_html()}</div>
  <div class="ctrl"><button class="prev" aria-label="Vorige foto's">{ARROW_L}</button><span class="count">01 / 02</span><button class="next" aria-label="Volgende foto's">{ARROW_R}</button></div>
</section>

<section class="intro">
  <span class="label">Fotografie · Hoevenen &amp; omgeving</span>
  <h1>Jouw momenten, <em>mijn beelden.</em></h1>
  <p data-text="intro">{escape(TEXTS['intro'])}</p>
  <a class="btn" href="#portfolio">Bekijk het portfolio</a>
</section>

<section class="knob" id="portfolio">
  <div class="head"><div><span class="label">Portfolio</span><h2>Draai aan <em>de knop</em></h2></div><p>Elke stand is een ander soort shoot. Kies er een en het werk schuift mee.</p></div>
  <div class="knobbox" data-slot="dial">{dial_html()}</div>
</section>

<section class="dark work">
  <div class="wrap">
    <div class="head"><div><span class="label">Uit het portfolio</span><h2>Recent <em>werk</em></h2></div><a class="more" href="{IG}">Meer op Instagram</a></div>
    <div class="stagger" data-slot="recent">{recent_html()}</div>
  </div>
</section>

<section class="about">
  <div class="wrap">
    {PORTRAIT}
    <div class="txt">
      <span class="label">Over mij</span>
      <h2>Hoi, ik ben <em>Veerle</em></h2>
      <p data-text="over_kort">{escape(TEXTS['over_kort'])}</p>
      <span class="sign">Veerle</span>
      <a class="more" href="over-mij.html">Meer over mij</a>
    </div>
  </div>
</section>

{STEPS}
{QUOTE}
<section class="insta">
  <span class="label">Volg mee op Instagram</span>
  <a class="handle" href="{IG}">@veerle.illegems</a>
  <div class="grid6" data-slot="insta">{insta_html()}</div>
</section>

{contact_block('h')}
{FOOTER}'''
            + end(form=True))


def cat_page(slug, title, sub, photos):
    catnav = ''.join(f'<a href="{s}.html"{" aria-current=\"page\"" if s == slug else ""}>{t}</a>' for s, t, _, _ in CATS)
    return (head(f'{SEO[slug]} · Veerle Illegems',
                 f'{title} ({sub.lower()}): {CAT_TEXTS[slug]} Veerle Illegems, fotografe in Hoevenen en omgeving.',
                 f'Portfoliopagina van een fotografe met de categorie {title}: een fotogalerij die je kunt vergroten, links naar de andere categorieën en een knop om contact op te nemen. Donkere kop en ivoorkleurige achtergrond.',
                 f'/{slug}')
            + top(solid=True, current=f'{slug}.html')
            + f'''
<section class="pagehead">
  <span class="label">Portfolio · {escape(sub)}</span>
  <h1>{title}</h1>
  <p data-text="cat_{slug}">{escape(TEXTS[f"cat_{slug}"])}</p>
  <p class="price" data-section="prijs_{slug}"><span class="label">Prijs</span><span data-text="prijs_{slug}"></span></p>
</section>
<nav class="catnav" aria-label="Categorieën">{catnav}</nav>
<section>
  <div class="gallery" data-slot="gallery" data-cat="{slug}">{gallery_html(photos)}</div>
</section>

<section class="dark cta">
  <span class="label">Ook zo'n shoot?</span>
  <h2>Laten we jouw verhaal <em>vastleggen</em></h2>
  <p>Vertel me wat je in gedachten hebt, dan bekijken we samen de mogelijkheden.</p>
  <a class="btn lilac" href="contact.html">Neem contact op</a>
</section>

<div class="lb" id="lb" hidden role="dialog" aria-modal="true" aria-label="Foto vergroot">
  <img alt="">
  <button class="x" aria-label="Sluiten">{ICON_X}</button>
  <button class="prev" aria-label="Vorige foto">{ARROW_L}</button>
  <button class="next" aria-label="Volgende foto">{ARROW_R}</button>
  <span class="count"></span>
</div>
{FOOTER}'''
            + end())


def about_page():
    return (head('Over mij · Veerle Illegems Photography',
                 'Maak kennis met Veerle Illegems, fotografe in Hoevenen en omgeving.',
                 'Over-mij-pagina van een fotografe met een plaats voor haar portret, een persoonlijke tekst, de werkwijze in drie stappen, een klantenreview en een knop om contact op te nemen.',
                 '/over-mij')
            + top(solid=True, current='over-mij.html')
            + f'''
<section class="about">
  <div class="wrap">
    {PORTRAIT}
    <div class="txt">
      <span class="label">Over mij</span>
      <h1 class="serif" style="font-size:clamp(40px,5vw,72px)">Hoi, ik ben <em>Veerle</em></h1>
      <div class="paras" data-text-multi="over_lang">{paras(TEXTS['over_lang'])}</div>
      <span class="sign">Veerle</span>
    </div>
  </div>
</section>

{STEPS}
{QUOTE}
<section class="cta">
  <span class="label">Contact</span>
  <h2>Zin om <em>samen te werken?</em></h2>
  <p style="color:#4A4448">Vertel me wat je in gedachten hebt, dan bekijken we samen de mogelijkheden.</p>
  <a class="btn" href="contact.html">Neem contact op</a>
</section>
{FOOTER}'''
            + end())


def contact_page():
    return (head('Contact · fotoshoot aanvragen · Veerle Illegems',
                 'Plan een fotoshoot met Veerle Illegems, fotografe in Hoevenen en omgeving. Ook cadeaubonnen.',
                 'Contactpagina van een fotografe met een aanvraagformulier voor een fotoshoot (naam, e-mail, soort shoot, datum en bericht), plus Instagram.',
                 '/contact')
            + top(solid=True, current='contact.html')
            + '''
<section class="pagehead">
  <span class="label">Contact</span>
  <h1>Zeg <em>hallo</em></h1>
  <p>Een huwelijk, een portret, je trouwe viervoeter of een event: vertel me waar je aan denkt.</p>
</section>
'''
            + contact_block('c', heading=False)
            + FOOTER
            + end(form=True))


def privacy_page():
    return (head('Privacyverklaring · Veerle Illegems Photography',
                 'Hoe Veerle Illegems Photography omgaat met je persoonsgegevens.',
                 'Privacyverklaring van een fotografe: welke gegevens het contactformulier verzamelt, waarvoor, hoe lang, en welke rechten je hebt.',
                 '/privacy')
            + top(solid=True)
            + f'''
<section class="pagehead">
  <span class="label">Privacy</span>
  <h1>Privacy&shy;verklaring</h1>
</section>
<section class="legaltext">
  <h2>Wie ben ik?</h2>
  <p>Deze website is van Veerle Illegems (Veerle Illegems Photography), fotografe in Hoevenen. <span data-section="adres">Adres: <span data-text="adres"></span>. </span><span data-section="kbo">Ondernemingsnummer: <span data-text="kbo"></span>. </span>Vragen over je gegevens stel je via het <a href="contact.html">contactformulier</a><span data-section="email"> of per e-mail naar <span data-text="email"></span></span>.</p>
  <h2>Welke gegevens verzamel ik?</h2>
  <p>Enkel wat je zelf invult in het contactformulier: je naam, je e-mailadres, het soort shoot, een gewenste datum en je bericht.</p>
  <h2>Waarvoor gebruik ik ze?</h2>
  <p>Om je vraag te beantwoorden, een voorstel of offerte te maken en de shoot met je te plannen. Ik verkoop je gegevens niet en stuur je geen reclame zonder je toestemming.</p>
  <h2>Wie verwerkt ze nog?</h2>
  <p>Het formulier wordt doorgestuurd via Web3Forms naar mijn mailbox. De website draait bij Cloudflare. Deze site gebruikt geen cookies om je te volgen en laadt geen advertenties of trackers.</p>
  <h2>Hoe lang bewaar ik ze?</h2>
  <p>Zolang dat nodig is voor je aanvraag en de opvolging ervan. Word je klant, dan bewaar ik wat nodig is voor de boekhouding zo lang als de wet vraagt.</p>
  <h2>Foto's op deze site</h2>
  <p>Sta je op een foto op deze site en wil je dat die verdwijnt? Laat het weten, dan haal ik ze weg.</p>
  <h2>Jouw rechten</h2>
  <p>Je mag je gegevens altijd inkijken, laten verbeteren of laten verwijderen. Ben je niet tevreden over hoe ik met je gegevens omga, dan kun je een klacht indienen bij de <a href="https://www.gegevensbeschermingsautoriteit.be">Gegevensbeschermingsautoriteit</a>.</p>
</section>
{FOOTER}'''
            + end())


def notfound_page():
    # Kan op elk adres verschijnen (bv. /a/b), dus alle links absoluut maken
    html = (head('Pagina niet gevonden · Veerle Illegems Photography', 'Deze pagina bestaat niet (meer).',
                 'Foutpagina van een fotografenwebsite met een link naar de homepage.', '/404')
            .replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"')
            + top(solid=True)
            + '''
<section class="pagehead">
  <span class="label">404</span>
  <h1>Oeps.</h1>
  <p>Deze pagina bestaat niet (meer). Misschien vind je wat je zoekt in het portfolio.</p>
  <a class="btn" href="index.html">Naar de homepage</a>
</section>
''' + FOOTER + end())
    return re.sub(r'(href|src)="(?!https?:|#|/|mailto:|tel:)([^"]+)"', r'\1="/\2"', html)


def sitemap():
    paths = ['/'] + [f'/{c[0]}' for c in CATS] + ['/over-mij', '/contact', '/privacy']
    urls = ''.join(f'  <url><loc>{SITE}{p}</loc></url>\n' for p in paths)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n'


ROBOTS = f"""User-agent: *
Disallow: /beheer
Disallow: /api/

Sitemap: {SITE}/sitemap.xml
"""


def seed():
    photos, t = [], {f: 6 - i for i, f in enumerate(INSTA)}
    for slug, _, _, items in CATS:
        for f, a in items:
            photos.append({'id': f, 'cat': slug, 'src': f'/img/{f}.jpg', 'w': 400, 'h': 533, 'alt': a, 't': t.get(f, 0)})
    return {'v': 1, 'texts': TEXTS, 'photos': photos, 'hero': HERO, 'recent': RECENT}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'index.html').write_text(home(), encoding='utf-8')
    for c in CATS:
        (OUT / f'{c[0]}.html').write_text(cat_page(*c), encoding='utf-8')
    (OUT / 'over-mij.html').write_text(about_page(), encoding='utf-8')
    (OUT / 'contact.html').write_text(contact_page(), encoding='utf-8')
    (OUT / 'privacy.html').write_text(privacy_page(), encoding='utf-8')
    (OUT / '404.html').write_text(notfound_page(), encoding='utf-8')
    (OUT / 'sitemap.xml').write_text(sitemap(), encoding='utf-8')
    (OUT / 'robots.txt').write_text(ROBOTS, encoding='utf-8')
    (ROOT / 'src').mkdir(exist_ok=True)
    (ROOT / 'src' / 'seed.json').write_text(json.dumps(seed(), ensure_ascii=False, indent=1), encoding='utf-8')
    meta = {'cats': [{'slug': s, 'title': t, 'sub': sub} for s, t, sub, _ in CATS]}
    (ROOT / 'src' / 'cats.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
    print('ok:', sorted(p.name for p in OUT.glob('*.html')))


if __name__ == '__main__':
    main()
