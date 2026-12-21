# Ghid Complet pentru Începători — prod.dil0 Studio Storefront & Admin

Acest ghid explică pas cu pas cum personalizezi, administrezi, testezi și publici gratuit platforma **prod.dil0** (versiune finală de producție, fără mod demo).

---

## 1. Două linkuri complet separate (Clienți vs. Admin)
1. **Linkul public pentru clienți:** `https://domeniul-tau/`
   - Clienții văd exclusiv magazinul de beat-uri (`Catalog`, `Licenses`, `Services`, `Orders`) în format curat cu fotografii landscape `4:3`.
   - Nu există niciun buton sau link către panoul de administrare în meniu sau footer.
2. **Linkul tău privat de Studio Admin:** `https://domeniul-tau/studio-admin` (sau `/admin`)
   - De aici modifici orice text, titlu, culoare, font, poză, beat, preț, licență și comandă.
   - Poți copia ambele linkuri cu un singur click direct din bara de sus a panoului Admin.

## 2. Personalizare completă tip Shopify (`Storefront Customizer`)
1. Intră pe `/studio-admin` și apasă **Storefront Customizer** (sau **Edit Theme & Copy**).
2. **Colors, Fonts & Style:**
   - Alege tema implicită **Forest Emerald & Rose** (verde închis + emerald + roz), **Velvet Rose & Noir**, **Rose Accent on Dark Pine**, sau ajustează manual orice culoare din cele 8 color-pickere.
   - Schimbă fonturile, colțurile (sharp/soft/rounded) și intensitatea animațiilor.
3. **Section Toggles & Photos:**
   - Ascunde sau afișează orice secțiune (bara de anunțuri, catalogul, licențele, serviciile).
   - Încarcă propria fotografie Hero de studio (`4:3` landscape) direct din computer.
4. **Header, Announcement & Hero / Catalog / Footer Text:**
   - Modifică fiecare propoziție, titlu, kicker, etichete de meniu (`Catalog`, `Licenses`, `Services`, `Orders`), text de buton, mesaj de căutare și linkurile de Instagram / YouTube / Spotify / SoundCloud / Discord.

## 3. Cum încarci, editezi și ștergi beat-uri
1. Din `/studio-admin` → **Upload Beat** încarci cover-ul dorit (`4:3` landscape, se adaptează automat cu `object-cover`), preview-ul cu tag, plus fișierele private (`MP3`, `WAV`, `Trackout Stems ZIP`).
2. **Soft Delete:** Apasă **Delete** pe un beat → dispare instant din magazin, dar clienții anteriori își păstrează contractele și descărcările. Îl poți restaura oricând din **Deleted / Trash**.
3. **Permanent Delete:** Șterge definitiv un beat (protejat cu blocare automată dacă beat-ul are deja comenzi plătite).

## 4. Plăți PayPal reale (Fără Demo Mode)
Platforma este pregătită de producție (`NO DEMO`):
- **Basic Lease ($49.99):** Hosted Button `PZJ83EHPPB5LN`
- **Exclusive Lease ($299.99):** Hosted Button `QB2KMZ75PUNU6`
- **Custom Beat Lease ($399.00):** Hosted Button `2Z9VQHNBSGEG8`
- **Mix & Master ($69.99):** Hosted Button `QY6K8NED58S4J`

Pentru confirmare automată în timp real prin **PayPal Orders API v2** și eliminare automată a beat-urilor vândute exclusiv:
1. Intră în https://developer.paypal.com/dashboard/ → **Apps & Credentials** → **Live**.
2. Copiază **Secret Key** și setează în variabilele de mediu `PAYPAL_CLIENT_SECRET=...`.
3. Adaugă webhook-ul `https://domeniul-tau/api/webhooks/paypal` (`PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.REFUNDED`) și setează `PAYPAL_WEBHOOK_ID=...`.

## 5. Email-uri automate & Notificări Gmail
1. Creează un cont gratuit pe **Resend** (https://resend.com — 3.000 email-uri/lună gratuit).
2. Verifică domeniul tău cu înregistrările DNS (SPF/DKIM) și setează `RESEND_API_KEY`, `EMAIL_FROM`, și `ADMIN_NOTIFICATION_EMAIL="adresa.ta@gmail.com"`.

## 6. Cea mai ușoară metodă 100% GRATUITĂ de publicare & Domeniul `proddilo`
1. **Încărcare cod pe GitHub (Gratuit):** Creează un repo privat gratuit pe GitHub și urcă codul proiectului.
2. **Hosting Node.js 100% Gratuit (fără card obligatoriu pe Render):**
   - Creează cont gratuit pe **Render.com** → **New Web Service** → conectează repo-ul GitHub.
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Adaugă variabilele de mediu (`NODE_ENV=production`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, `RESEND_API_KEY`, `ADMIN_NOTIFICATION_EMAIL`).
   - *Notă tehnică importantă:* planurile 100% gratuite de pe Render/Koyeb au disc efemer (la repornire fișierele locale din `data/` și `storage/` se resetează dacă nu ai disc persistent). Pentru stocare permanentă fără costuri poți folosi un disc persistent (~$1–$7/lună) sau baza de date gratuită PostgreSQL (Neon/Supabase) + Cloudflare R2 (10 GB gratuit/lună) la scalare.
3. **Domeniul `proddilo`:**
   - **Subdomeniu 100% gratuit:** `proddilo.onrender.com` sau `proddilo.koyeb.app` (sau `proddilo.duckdns.org` redirecționat gratis către hosting).
   - **Domeniu propriu `.com` (`proddilo.com`):** domeniile de top `.com` nu sunt gratuite la registrare; cele mai ieftine prețuri reale (fără adaos și fără taxă de privacy) sunt pe **Cloudflare Registrar** (~$11.17/an) sau **Porkbun** (~$11.81/an), cu verificare instantanee a disponibilității înainte de achiziție.
