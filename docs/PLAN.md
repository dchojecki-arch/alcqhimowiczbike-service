# Plan i ryzyka

## Etapy

| Etap | Zakres | Stan |
| --- | --- | --- |
| 1. Silnik | GLB, kamera, światło, jakość, zwalnianie zasobów | gotowe |
| 2. Interakcja | wybór części i zespołów, hotspoty, tryby, ujęcia | gotowe |
| 3. Dane | reguły serwisowe, API, Postgres, zdjęcia, logowanie | gotowe lokalnie |
| 4. Panele | klient, serwisant, książka PDF, schemat 2D | gotowe |
| 5. Dopracowanie | telefon, dostępność, testy | gotowe w emulacji |
| 6. Obsługa klienta | kosztorysy, paszport, gwarancje, karta, powiadomienia, klienci | gotowe lokalnie |
| 7. Praca serwisu | kalendarz, zapisy, karta serwisowa, edycja klientów i rowerów | gotowe lokalnie |
| 8. Wdrożenie | projekt Supabase, hosting, dostawcy SMS i e-mail | do zrobienia |

## Do wdrożenia

1. Projekt Supabase, wszystkie migracje z `supabase/migrations` i konto serwisanta (`npm run konto`).
2. Konta SMSAPI i Brevo, zatwierdzona nazwa nadawcy SMS i potwierdzona domena e-mail. Potem ustawienia z README i wiadomość próbna.
3. Prywatny magazyn zdjęć: implementacja `PhotoStorage` i `PhotoFiles` dla Supabase Storage.
4. Hosting plików i funkcji, na przykład na Vercel. `createHandler` przyjmuje standardowe `Request` i zwraca `Response`. Limit treści żądania na hostingu może być niższy niż rozmiar zdjęcia, więc zdjęcia mogą wymagać bezpośredniego wysyłania do magazynu.
5. Limit żądań na adres IP po stronie hostingu. Aplikacja blokuje konto na 15 minut po 5 nieudanych próbach, ale nie ogranicza ruchu z jednego adresu.
6. Proces działający stale albo zadanie cykliczne: kolejka SMS i e-mail oraz przypomnienia (o przeglądach i wizytach, od 9 do 19 czasu polskiego) działają w `server/index.ts`, więc hosting samych funkcji wymaga osobnego wyzwalania.

## Ryzyka

| Ryzyko | Skutek | Zabezpieczenie |
| --- | --- | --- |
| Modele producentów mają inne nazwy i scalone siatki | części nie da się kliknąć | manifest na model, hotspoty z wyjaśnieniem, test powiązań |
| Słabe telefony | mało klatek, utrata kontekstu WebGL | poziomy jakości, renderowanie na żądanie, schemat 2D |
| Safari na iOS nie był testowany | różnice w dotyku, rozmyciu i pamięci | sprawdzić na prawdziwym iPhonie przed wydaniem |
| Licencje modeli 3D marek | ryzyko prawne | modele demo bez marki, pole `demo` w manifeście |
| Rozbieżność statusu i historii | błędna decyzja serwisowa | status liczony z wpisów w jednej transakcji |
| Zdjęcia zawierają dane klientów | wyciek | ponowne kodowanie usuwa metadane, odczyt wymaga uprawnień |
| Numer roweru jest znany kupującemu | nowy właściciel zna login | dostęp chroni hasło, a PDF nie zawiera numeru do logowania |
| Kontakt klienta w bazie | dane osobowe | dostęp tylko dla serwisanta, serwis odpowiada za podstawę przetwarzania i umowy z dostawcami |
| Terminy kontroli w rejestrze są ogólne | złe zalecenie | serwis powinien zatwierdzić odstępy przed użyciem |
