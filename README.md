# Bike Service OS

Aplikacja serwisu rowerowego. Klient loguje się numerem klienta i hasłem, a potem widzi model 3D swojego roweru, historię serwisów, kosztorysy, terminy, paszport roweru i kartę lojalnościową. Serwisant prowadzi te dane w tym samym interfejsie, a różnice wynikają z uprawnień.

| Widok | Klient | Serwisant |
| --- | --- | --- |
| Przed logowaniem | marki, systemy e-bike, usługi, kontakt | to samo |
| Rower | model 3D, historia części, zgłoszenie problemu | wpisy, korekty, edycja i dodawanie części |
| Kalendarz | prosi o termin, odwołuje, widzi stan naprawy | plan tygodnia i miesiąca, nadchodzące serwisy, szybki zapis osoby bez konta, kroki z cennika i kosztorys wizyty, przyjęcie roweru, karty serwisowe z listą zadań |
| Kosztorysy | akceptuje lub odrzuca | diagnoza, lista pozycji, wysyłka, zakończenie |
| Paszport | gwarancja, przeglądy, płatny PDF z wyciągiem i kosztorysami (89 zł za rower), płatny model „Twój rower w 3D” (49 zł za rower) | dodaje gwarancję, zapisuje przeglądy, potwierdza wpłatę za paszport i model 3D, wgrywa gotowy model |
| Pieczątki | karta lojalnościowa i nagrody | poprawia stan, wydaje nagrodę |
| Klienci, Serwis | brak dostępu | dane klientów i rowerów, hasła, wiadomości, ustawienia i zasady zapisów |
| Pulpit | brak dostępu, aplikacja liczy tylko wejścia | konta, rowery, zapisy, wykonane serwisy, kwoty i wejścia klientów w miesiącu, w roku i od początku |

Modele 3D: rower szosowy, gravelowy, górski sztywny, górski full, trekkingowy, miejski i elektryczny. Są poglądowe i nie przedstawiają żadnej marki.

## Uruchomienie

Wymagany Node 22 lub nowszy.

```bash
npm install
npm run dev            # wersja demonstracyjna, dane w pamięci przeglądarki
```

Z serwerem i bazą Postgres działającą w procesie (dane w `.data/`):

```bash
npm run dev:api        # http://localhost:8787
npm run dev:http       # http://localhost:5173
```

Dane demonstracyjne: klient `KL-100001` / `demo-klient-2026`, serwisant `serwis` / `demo-serwis-2026`.

## Wersja w Base44

Folder `base44` przenosi tę samą aplikację do projektu Base44 „Alchimowicz BIKE”. Dane leżą w encjach Base44, zdjęcia w prywatnych plikach, a serwer to funkcja `src/lib/server-fns.js`. Podgląd Base44 odrzuca zapisy na adresy API (błąd 405), więc trasa `/api/public-routes/serwis` oddaje już tylko zdjęcia.

```bash
npx tsx base44/build.ts <katalog projektu Base44>   # składa kod JavaScript, encje i pliki publiczne
```

Potem w katalogu projektu trzeba wykonać `npm install`, `npm run lint` i `npm run build`. Pierwszy składany projekt potrzebuje pakietów `three@^0.187 gsap @react-three/fiber @react-three/drei @react-three/postprocessing postprocessing zustand pdf-lib @pdf-lib/fontkit three-mesh-bvh`.

- Właściciel i serwisanci logują się w tym samym formularzu co klienci, swoim loginem i hasłem. Przycisk „Wejście właściciela serwisu” widać tylko w edytorze Base44, gdzie właściciel jest już zalogowany. Służy do odzyskania dostępu. Konta serwisantów powstają w widoku Serwis.
- Przełącznik „Dane demo” pokazuje zmyślony serwis w pamięci przeglądarki. Nie wysyła niczego do bazy.
- `BASE44_DIR=<katalog> npx playwright test -c playwright.base44.config.ts` sprawdza zbudowany projekt. Platformę zastępuje wtedy `base44/platform.ts`, bez dostępu do konta.

## Prawdziwa baza

`DATABASE_URL` przełącza serwer na zewnętrznego Postgresa po wykonaniu migracji z `supabase/migrations`. Baza jest wtedy pusta, więc załóż pierwsze konto serwisanta:

```bash
DATABASE_URL=... npm run konto -- login "Imię i nazwisko"
```

Z `NODE_ENV=production` serwer wymaga `DATABASE_URL`, a ciasteczko sesji działa tylko przez HTTPS.

| Zmienna | Do czego |
| --- | --- |
| `APP_URL` | adres aplikacji w treści SMS i e-maili |
| `SMSAPI_TOKEN`, `SMSAPI_SENDER` | SMS przez SMSAPI |
| `BREVO_API_KEY`, `EMAIL_SENDER` | e-mail przez Brevo |

Bez tych ustawień powiadomienia działają w aplikacji, a kanał jest opisany jako niepodłączony. Niepełny zestaw zatrzymuje start serwera. Adaptery sprawdzono na podstawionych odpowiedziach, więc przed wdrożeniem wyślij wiadomość próbną.

## Osadzenie

```tsx
<BicycleExplorer repository={createHttpRepository('/api')} session={session} bicycleId="..." />
```

Komponent wypełnia najbliższy element z `position: relative`. W aplikacji z renderowaniem na serwerze ładuj go tylko w przeglądarce, np. `dynamic(() => import(...), { ssr: false })`.

## Sprawdzenie

```bash
npm run typecheck
npm test
npx playwright install chromium && npm run e2e
```

Profile iPhone, iPad i Android to emulacja w Chromium. Modele, osoby, wpisy i zdjęcia w wersji demonstracyjnej są zmyślone.

## Dokumentacja

- [Plan, wdrożenie i ryzyka](docs/PLAN.md)
- [Zasady silnika 3D](.claude/skills/bicycle-3d-engine/SKILL.md)

## Identyfikacja wizualna

- Kolory marki są w `src/domain/brand.ts`: błękit z logo `#01a3d4`, neutralne grafity i ciemniejszy błękit `#00749a` do druku. Zmienne w `src/ui/styles.css` mają te same wartości. Test w `src/ui/ui.test.ts` pilnuje zgodności i kontrastu 4,5:1.
- Logo jest w `src/ui/logoPaths.ts` i `public/logo.svg`. Na stronie firmy był tylko obrazek o szerokości 239 px, więc wektor odrysowano. Gdy pojawi się oryginał, wystarczy podmienić te pliki.
- Kolory statusów części są osobno w `src/domain/status.ts`, bo mają stałe znaczenie.
- Przestrzenne logo w tle sceny 3D buduje `src/engine/LogoBackdrop.tsx` z tych samych ścieżek. Znika przy wybranej części i w widoku technicznym. Właściwość `logo={false}` komponentu `BicycleCanvas` je wyłącza.
