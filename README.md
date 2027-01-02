# Bike Service OS

Aplikacja serwisu rowerowego. Klient loguje się numerem roweru i hasłem, a potem widzi model 3D swojego roweru, historię serwisów, kosztorysy, terminy, paszport roweru i kartę lojalnościową. Serwisant prowadzi te dane w tym samym interfejsie, a różnice wynikają z uprawnień.

| Widok | Klient | Serwisant |
| --- | --- | --- |
| Przed logowaniem | marki, systemy e-bike, usługi, kontakt | to samo |
| Rower | model 3D, historia części, zgłoszenie problemu | wpisy, korekty, edycja i dodawanie części |
| Kalendarz | prosi o termin, odwołuje, widzi stan naprawy | plan tygodnia, przyjęcie roweru, karty serwisowe z listą zadań |
| Kosztorysy | akceptuje lub odrzuca | diagnoza, lista pozycji, wysyłka, zakończenie |
| Paszport | gwarancja, przeglądy, PDF do sprzedaży | dodaje gwarancję i zapisuje przeglądy |
| Pieczątki | karta lojalnościowa i nagrody | poprawia stan, wydaje nagrodę |
| Klienci, Serwis | brak dostępu | dane klientów i rowerów, hasła, wiadomości, ustawienia i zasady zapisów |

Modele 3D: rower szosowy, gravelowy, górski sztywny, górski full, trekkingowy, miejski i elektryczny. Są poglądowe i nie przedstawiają żadnej marki.

## Uruchomienie

Wymagany Node 22 lub nowszy.

```bash
npm install
npm run dev            # wersja bez serwera, dane w przeglądarce
```

Z serwerem i bazą Postgres działającą w procesie (dane w `.data/`):

```bash
npm run dev:api        # http://localhost:8787
npm run dev:http       # http://localhost:5173
```

Przełącznik „Dane demonstracyjne” oddziela dane przykładowe od własnych. Każde mają osobny magazyn:

| Dane | Gdzie są | Po odświeżeniu |
| --- | --- | --- |
| Demonstracyjne | pamięć karty | wracają do stanu początkowego |
| Własne, zwykły link | IndexedDB tej przeglądarki, bez kopii na serwerze | zostają |
| Własne, strona ze znacznikiem `<meta name="app-storage" content="claude">` | prywatna baza artefaktu w Claude (`db`, zdjęcia w `assets`) | zostają, także na innym urządzeniu |

Własne dane to dziennik zmian (`src/data/journal.ts`): jedna operacja to jeden wpis zapisany w całości. To rozwiązanie do prób. Do pracy z klientami służy serwer z Postgresem.

Dane demonstracyjne: klient `BK-DEMO-0001` / `demo-klient-2026`, serwisant `serwis` / `demo-serwis-2026`.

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

## Model 3D roweru klienta ze zdjęć

`npm run rower:model -- folder/rower.json` składa klikalny model z punktów wskazanych na 10–12 zdjęciach. Cały przebieg, łącznie ze wskazywaniem punktów, opisuje skill `.claude/skills/rower-3d-ze-zdjec`.

## Dokumentacja

- [Plan, wdrożenie i ryzyka](docs/PLAN.md)
- [Zasady silnika 3D](.claude/skills/bicycle-3d-engine/SKILL.md)

## Identyfikacja wizualna

- Kolory marki są w `src/domain/brand.ts`: błękit z logo `#01a3d4`, neutralne grafity i ciemniejszy błękit `#00749a` do druku. Zmienne w `src/ui/styles.css` mają te same wartości. Test w `src/ui/ui.test.ts` pilnuje zgodności i kontrastu 4,5:1.
- Logo jest w `src/ui/logoPaths.ts` i `public/logo.svg`. Na stronie firmy był tylko obrazek o szerokości 239 px, więc wektor odrysowano. Gdy pojawi się oryginał, wystarczy podmienić te pliki.
- Kolory statusów części są osobno w `src/domain/status.ts`, bo mają stałe znaczenie.
- Przestrzenne logo w tle sceny 3D buduje `src/engine/LogoBackdrop.tsx` z tych samych ścieżek. Znika przy wybranej części i w widoku technicznym. Właściwość `logo={false}` komponentu `BicycleCanvas` je wyłącza.
