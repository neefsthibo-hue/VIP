# Website Veerle Illegems Photography

De website van Veerle, met een eigen beheerpagina op **veerleillegems.be/beheer**. Daar kan ze zelf foto's opladen, verschuiven en verwijderen, teksten aanpassen en instellingen wijzigen, zonder dat iemand code moet aanraken.

**Hoe het werkt**

- Alles draait als één Cloudflare Worker. De pagina's staan in `public/`. De Worker vult ze bij elk bezoek in met wat Veerle in de beheerpagina heeft ingesteld.
- Foto's en de inhoud (`content.json`) staan in Cloudflare R2, de opslag van Cloudflare.
- Bij het opladen verkleint de beheerpagina elke foto al op de gsm. Er gaan twee versies naar de server: een grote van max. 2400 px en een kleine van max. 1000 px. Gsm's laden zo enkel de kleine versie.
- De beheerpagina wordt afgeschermd door Cloudflare Access: je logt in met je e-mailadres en een code die je per mail krijgt. Er is geen wachtwoord om te vergeten. De Worker controleert die login zelf ook nog een keer. Zonder geldige login antwoordt de server altijd "Geen toegang".

**Kosten**

| Wat | Prijs |
|---|---|
| Domein veerleillegems.be | ± € 8 à 10 per jaar, bij je registrar |
| Cloudflare Workers, R2, Access, Email Routing | Gratis binnen de gratis limieten |

De gratis limiet van R2 is 10 GB opslag. Eén foto (beide versies samen) is ongeveer 1 MB, dus er passen er duizenden in. Bij het activeren van R2 vraagt Cloudflare eenmalig een betaalmethode. Binnen de gratis limiet wordt die niet aangesproken.

---

## Snelste weg: via GitHub (zonder terminal)

1. **Maak de opslag aan:** ga in het Cloudflare-dashboard naar **R2** en activeer R2. Maak daarna een bucket met de naam **`veerle-fotos`**. Doe dit vóór stap 4, anders mislukt de eerste deploy.
2. **Maak een nieuwe repository** op GitHub, bijvoorbeeld `veerle-website`, en kies **Private**.
3. **Laad de bestanden op:** kies **Add file → Upload files** en sleep de **inhoud** van deze map erin, dus niet de map zelf. `wrangler.jsonc` moet bovenaan in de repository staan. Kies daarna **Commit changes**.
4. **Koppel de repository aan Cloudflare:** ga naar **Workers & Pages → Create application → Import a repository**. Kies je GitHub-account en deze repository.
   - Projectnaam: **`veerle-illegems`**, dezelfde naam als in `wrangler.jsonc`
   - Build command: leeg laten
   - Deploy command: `npx wrangler deploy`
   - Root directory: leeg laten
   - Kies **Save and Deploy**.
5. De site staat dan op `https://veerle-illegems.<jouw-subdomein>.workers.dev`.

Elke wijziging die je in GitHub bewaart (commit), zet Cloudflare automatisch online. Voor stap 4 en 5 hieronder pas je `wrangler.jsonc` aan **in GitHub**: open het bestand, klik op het potloodje, wijzig en commit. De `npm`-commando's heb je dan niet nodig.

## Stap 1 — Lokaal testen (optioneel)

Je hebt Node.js 20 of nieuwer nodig.

```bash
npm install
copy .dev.vars.example .dev.vars      # op Mac/Linux: cp .dev.vars.example .dev.vars
npm run dev
```

Open daarna deze twee adressen:

- http://localhost:8787 is de website.
- http://localhost:8787/beheer/ is de beheerpagina. Lokaal werkt ze zonder login, maar enkel op localhost.

Wat je lokaal oplaadt, blijft op je computer (in de map `.wrangler`).

## Stap 2 — R2 activeren en de opslag aanmaken

1. Ga in het Cloudflare-dashboard naar **Storage & databases → R2 → Overview** en activeer R2.
2. Maak daarna in deze map de opslag aan:

```bash
npx wrangler login
npx wrangler r2 bucket create veerle-fotos
```

## Stap 3 — Online zetten

```bash
npm run deploy
```

De site staat dan op `https://veerle-illegems.<jouw-subdomein>.workers.dev`. Op dat adres geeft `/beheer` bewust "Geen toegang", tot je stap 5 hebt gedaan.

## Stap 4 — Het domein koppelen

1. Registreer **veerleillegems.be** voorlopig op je eigen naam. Na het cadeau laat je de houder wijzigen naar Veerle.
2. Kies in het Cloudflare-dashboard **Add a domain**, vul `veerleillegems.be` in en kies het **Free**-plan.
3. Cloudflare toont twee nameservers. Vul die bij je registrar in bij *nameservers / DNS-servers*.
4. Wacht tot het domein in Cloudflare op **Active** staat. Dat duurt enkele minuten tot maximaal een dag.
5. Haal in `wrangler.jsonc` de `//` weg voor de 4 regels onder "STAP 4" en voer dan opnieuw uit:

```bash
npm run deploy
```

Cloudflare maakt zelf de DNS-records en het certificaat (https) aan. www.veerleillegems.be stuurt automatisch door naar veerleillegems.be.

## Stap 5 — De beheerpagina beveiligen (Cloudflare Access)

1. Open **Zero Trust** in het dashboard. De eerste keer kies je een teamnaam (bv. `veerle-illegems`) en het **Free**-abonnement (tot 50 gebruikers).
2. Kijk bij **Settings → Authentication → Login methods** of **One-time PIN** aanstaat. Normaal is dat standaard zo.
3. Ga naar **Access controls → Applications → Create new application → Self-hosted**.
   - Naam: `Beheer website Veerle`
   - Voeg **drie** adressen toe (*Add public hostname*), telkens met domein `veerleillegems.be`:
     - pad `beheer`
     - pad `beheer/*`
     - pad `api/admin/*`
   - Sessieduur: **1 maand**, zodat Veerle niet telkens een code moet ingeven.
4. Bij **Policies** maak je een regel aan: Action **Allow**, Include → **Emails** → je eigen e-mailadres. Later voeg je dat van Veerle toe.
5. Bewaar. Open daarna de applicatie en kopieer de **Application Audience (AUD) Tag**. Je teamdomein vind je bij **Settings → Custom pages** (of bovenaan in Zero Trust) en ziet eruit als `veerle-illegems.cloudflareaccess.com`.
6. Vul beide in `wrangler.jsonc` in:

```jsonc
"vars": {
  "ACCESS_TEAM_DOMAIN": "veerle-illegems.cloudflareaccess.com",
  "ACCESS_AUD": "plak-hier-de-AUD-tag"
}
```

7. Voer `npm run deploy` uit.
8. Test: open https://veerleillegems.be/beheer. Je krijgt het inlogscherm van Cloudflare. Vul je e-mailadres in en daarna de code uit je mailbox.

## Stap 6 — Contactformulier koppelen (Web3Forms)

1. Ga naar **web3forms.com** en vul het e-mailadres in waar de aanvragen moeten toekomen. Om te testen kan dat het jouwe zijn, later dat van Veerle.
2. Je krijgt een *Access Key* per mail.
3. Plak die sleutel in **/beheer → Instellingen → Sleutel voor het contactformulier** en kies **Bewaren**.
4. Test het formulier op de site.

## Stap 7 — Eigen e-mailadres (later, als Veerle beslist heeft)

1. Ga in Cloudflare naar het domein en kies **Email → Email Routing → Enable**.
2. Kies **Custom address**, bv. `hallo@veerleillegems.be`, met als bestemming haar gewone mailbox (bv. Gmail). Bevestig daarna de link in de mail die ze krijgt.
3. Vul het adres in bij **/beheer → Instellingen → E-mailadres op de site**.

Email Routing stuurt mails die binnenkomen op dat adres door naar haar mailbox. Verzenden vanaf dat adres hoort er niet bij.

## Al eerder gedeployed?

Heb je vóór deze versie al teksten bewaard in /beheer, dan blijven die staan. Kijk dan bij **Teksten** of er nog tekst tussen [haakjes] staat, en maak het veld **Review** leeg zolang er geen echte review is.

## Overdracht aan Veerle

- Voeg in Zero Trust haar e-mailadres toe aan de policy van stap 5. Laat het jouwe erin staan als je haar wil kunnen helpen.
- Laat de houder van het domein wijzigen naar Veerle bij je registrar.
- De Worker kan in jouw Cloudflare-account blijven. Veerle heeft enkel `/beheer` nodig.

---

## Handleiding voor Veerle

**Inloggen:** surf naar **veerleillegems.be/beheer** en vul je e-mailadres in. Je krijgt een code per mail; vul die in. Daarna blijf je een maand ingelogd op dat toestel.

**Foto's**

- Kies bovenaan een categorie, of *Foto van jezelf* voor bij Over mij.
- **Categorieën toevoegen of aanpassen** (knop onder de categorieën): een nieuwe categorie toevoegen (naam + onderschrift), een naam wijzigen, de volgorde veranderen met de pijltjes of een lege categorie verwijderen. Een nieuwe categorie krijgt meteen een eigen pagina en verschijnt in het menu, op de draaiknop en in het contactformulier. Maximaal 8.
- **Categorie** bij een foto: kies een andere categorie om de foto te verplaatsen. Hij komt daar achteraan.
- Kies **Foto's toevoegen**. Je mag er meerdere tegelijk kiezen. Ze worden automatisch verkleind.
- De **eerste 3 foto's** van een categorie verschijnen bij "Draai aan de knop" op de homepage; de eerste (de omslag) staat in het midden. Met **‹ ›** schuif je een foto één plaats op. **Vooraan zetten** maakt er meteen de omslag van.
- **Slider**: de grote foto's bovenaan de homepage. Je kiest er maximaal 9. Het mooist is 3, 6 of 9, want op een computer staan er 3 naast elkaar.
- **Volgorde van de slider en Recent werk**: bovenaan bij Foto's staan ze allebei op een rij. Met **‹ ›** schuif je een foto één plaats op, met **×** haal je hem eruit.
- **Recent werk**: maximaal 4 foto's op de homepage. Kies je er minder, dan vullen je nieuwste foto's de rest aan.
- **Beschrijving**: een paar woorden over wat er op de foto staat. Dat helpt Google en mensen met een schermlezer.
- **Verwijderen** vraagt eerst of je het zeker bent.
- De 6 nieuwste foto's verschijnen vanzelf in het blokje "Volg mee op Instagram".

**Teksten:** pas aan wat je wil en kies **Bewaren**. Een nieuwe categorie krijgt hier ook een eigen tekst en prijsveld. Wil je een nieuwe alinea, laat dan een lege regel. Vervang alles wat nog tussen [haakjes] staat. Laat je de review leeg, dan verdwijnt dat blok van de site.

**Prijzen (bij Teksten):** per categorie kun je een prijsindicatie invullen, bv. "Vanaf € 150 · 1 uur shoot · 15 bewerkte foto's". Leeg = niet tonen.

**Instellingen:** hier vul je je e-mailadres, je Facebooklink, je gsm-nummer (voor bellen en WhatsApp) en de sleutel van het contactformulier in. Laat je een veld leeg, dan verschijnt het niet op de site.

**Wettelijke gegevens:** werk je als zelfstandige (ook in bijberoep), dan moeten je adres en ondernemingsnummer op je site staan. Vul ze in bij Instellingen; ze verschijnen dan onderaan elke pagina en in de privacyverklaring.

Alles wat je bewaart, staat meteen online. Herlaad de site als je het niet direct ziet.

---

## Voor later (technisch)

| Bestand | Wat |
|---|---|
| `src/worker.js` | Serveert en vult de pagina's in, de foto's en de beheer-API, en controleert de login |
| `public/` | Website (HTML, CSS, JS, vaste afbeeldingen) en `public/beheer/` (beheerpagina) |
| `public/categorie.html` | Sjabloon voor elke categoriepagina; de Worker vult `%%SLUG%%`, `%%TITLE%%`, ... in. Op zich geen pagina (geeft 404) |
| `src/seed.json` | Startinhoud, zolang er nog niets bewaard is |
| `tools/build.py` | Maakt de HTML-pagina's en `seed.json` opnieuw aan (`npm run build`, vraagt Python 3) |

- **Back-up van de inhoud:**
  `npx wrangler r2 object get veerle-fotos/content.json --file backup.json --remote`
- **Opmaak of pagina's aanpassen:** pas `tools/build.py` of `public/css/style.css` aan en voer `npm run deploy` uit. Wat Veerle in de beheerpagina invulde, blijft bewaard: dat staat in R2, niet in de bestanden.
- **Categorieën:** Veerle beheert ze zelf in /beheer; ze staan in `content.json` (veld `cats`). De lijst `CATS` in `tools/build.py` is enkel de start, zolang er nog niets bewaard is. Menu, draaiknop, lijst op de categoriepagina's, keuzelijst in het contactformulier en `sitemap.xml` maakt de Worker uit die inhoud. Oude adressen als `/liefde.html` sturen door naar `/liefde`.
- **Lokaal testen met het domein in `wrangler.jsonc`:** start met `npx wrangler dev --local-upstream 127.0.0.1:8787`, anders werkt `DEV=1` niet (de Worker ziet dan het echte domein).
