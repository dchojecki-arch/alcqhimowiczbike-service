# Bike Service OS

Aplikacja serwisu rowerowego. Klient loguje się numerem roweru i hasłem, a potem widzi model 3D swojego roweru, historię serwisów, kosztorysy, paszport roweru i kartę lojalnościową. Serwisant prowadzi te dane w tym samym interfejsie, a różnice wynikają z uprawnień.

| Widok | Klient | Serwisant |
| --- | --- | --- |
| Przed logowaniem | marki, systemy e-bike, usługi, kontakt | to samo |
| Rower | model 3D, historia części, zgłoszenie problemu | wpisy, korekty, edycja i dodawanie części |
| Kosztorysy | akceptuje lub odrzuca | diagnoza, lista pozycji, wysyłka, zakończenie |
| Paszport | gwarancja, przeglądy, PDF do sprzedaży | dodaje gwarancję i zapisuje przeglądy |
| Karta | pieczątki i nagrody | poprawia stan, wydaje nagrodę |
| Klienci, Serwis | brak dostępu | nowe rowery, hasła, kontakt, wiadomości, ustawienia |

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

## Dokumentacja

- [Plan, wdrożenie i ryzyka](docs/PLAN.md)
- [Zasady silnika 3D](.claude/skills/bicycle-3d-engine/SKILL.md)
