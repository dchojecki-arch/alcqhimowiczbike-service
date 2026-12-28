# Plan i ryzyka

## Etapy

| Etap | Zakres | Stan |
| --- | --- | --- |
| 1. Silnik | GLB, kamera, światło, jakość, zwalnianie zasobów | gotowe |
| 2. Interakcja | wybór części i zespołów, hotspoty, tryby, ujęcia | gotowe |
| 3. Dane | reguły serwisowe, API, Postgres, zdjęcia | gotowe lokalnie |
| 4. Panele | klient, serwisant, książka PDF, schemat 2D | gotowe |
| 5. Dopracowanie | telefon, dostępność, testy | gotowe w emulacji |
| 6. Wdrożenie | projekt Supabase, logowanie, hosting | do zrobienia |

## Do wdrożenia

1. Projekt Supabase i migracja `supabase/migrations`.
2. Logowanie: `authenticate` dla `createHandler` oparte na zweryfikowanej sesji Supabase Auth oraz powiązanie konta z wierszem `bike_service.users`.
3. Prywatny magazyn zdjęć: implementacja `PhotoStorage` i `PhotoFiles` dla Supabase Storage.
4. Hosting plików i funkcji, na przykład na Vercel. `createHandler` przyjmuje standardowe `Request` i zwraca `Response`. Limit treści żądania na hostingu może być niższy niż rozmiar zdjęcia, więc zdjęcia mogą wymagać bezpośredniego wysyłania do magazynu.
5. Panel dodawania rowerów i klientów. Obecny zakres zakłada, że rowery już są w bazie.

## Ryzyka

| Ryzyko | Skutek | Zabezpieczenie |
| --- | --- | --- |
| Modele producentów mają inne nazwy i scalone siatki | części nie da się kliknąć | manifest na model, hotspoty z wyjaśnieniem, test powiązań |
| Słabe telefony | mało klatek, utrata kontekstu WebGL | poziomy jakości, renderowanie na żądanie, schemat 2D |
| Safari na iOS nie był testowany | różnice w dotyku, rozmyciu i pamięci | sprawdzić na prawdziwym iPhonie przed wydaniem |
| Licencje modeli 3D marek | ryzyko prawne | modele demo bez marki, pole `demo` w manifeście |
| Rozbieżność statusu i historii | błędna decyzja serwisowa | status liczony z wpisów w jednej transakcji |
| Zdjęcia zawierają dane klientów | wyciek | ponowne kodowanie usuwa metadane, odczyt wymaga uprawnień |
| Terminy kontroli w rejestrze są ogólne | złe zalecenie | serwis powinien zatwierdzić odstępy przed użyciem |
