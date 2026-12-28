# Bike Service OS: eksplorator roweru 3D

Interaktywny model roweru, w którym każda część ma status, historię serwisową, zdjęcia i zalecenia. Ten sam moduł działa w panelu klienta i serwisanta, a różnice wynikają z uprawnień.

## Uruchomienie

Wymagany Node 22 lub nowszy.

```bash
npm install
npm run dev            # wersja demonstracyjna, dane w pamięci przeglądarki
```

Z serwerem i bazą Postgres działającą w procesie (dane w `.data/`):

```bash
npm run dev:api        # http://localhost:8787
npm run dev:http       # http://localhost:5173, logowanie kontem testowym
```

`DATABASE_URL` przełącza serwer na zewnętrznego Postgresa po wykonaniu migracji z `supabase/migrations`. Lokalny serwer ma logowanie bez hasła i nie uruchomi się z `NODE_ENV=production`.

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
