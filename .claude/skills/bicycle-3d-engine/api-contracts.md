# API i dane

Kontrakt jest w `src/data/routes.ts`: metoda, ścieżka, schemat odpowiedzi i wywołanie reguły. Korzystają z niego klient HTTP, serwer i tryb demo, więc nową operację dodajesz w jednym miejscu.

| Funkcja | Adres | Uprawnienie |
| --- | --- | --- |
| `getBicycleModel` | `GET /bicycles/:id/model` | `bike:read` |
| `getBicycleComponents` | `GET /bicycles/:id/components` | `bike:read` |
| `getComponentDetails` | `GET /bicycles/:id/components/:componentId` | `bike:read` |
| `getComponentHistory` | `.../history` | `bike:read` |
| `getComponentPhotos` | `.../photos` | `bike:read` |
| `getComponentRecommendations` | `.../recommendations` | `bike:read` |
| `getServiceBook` | `GET /bicycles/:id/service-book` | `bike:read` |
| `reportIssue` | `POST /issues` | `issue:create` |
| `createComponentServiceEntry` | `POST /service-entries` | `entry:create` |
| `correctServiceEntry` | `POST /service-entries/corrections` | `entry:correct` |
| `updateComponentStatus` | `POST /component-status` | `status:update` |
| `uploadComponentPhoto` | `POST /photos` | `photo:upload` |

Pozostałe operacje (kosztorysy, gwarancje, karta, powiadomienia, klienci, ustawienia) są w `src/backend/shopService.ts`, a kalendarz i karta serwisowa w `src/backend/workshopService.ts`. Wszystkie są w tym samym `ROUTES`. Poza `ROUTES` działają tylko `GET /shop`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/password` i pliki zdjęć.

Błąd: `{ "error": { "code", "message", "fields" } }`. Klucze `fields` to ścieżki pól formularza.

## Bezpieczeństwo

- Każda metoda usługi sama sprawdza uprawnienie i dostęp do roweru. Cudzy rower daje `NOT_FOUND`.
- Użytkownik i rola pochodzą z sesji (`src/backend/auth.ts`), nigdy z treści żądania. Baza przechowuje skróty haseł i tokenów, a hasło widać tylko raz, przy wydaniu.
- Pięć nieudanych prób blokuje login na 15 minut. Komunikat nie zdradza, czy numer istnieje.
- Zapis wymaga `application/json` i pochodzenia z tej samej strony.
- Zdjęcia: kontrola sygnatury pliku, zapis poza katalogiem publicznym, odczyt przez `assertPhotoAccess`.
- Baza: osobny schemat `bike_service`, RLS bez polityk, wyzwalacze blokujące zmianę historii i dziennika.

## Transakcje

Zapis wpisu obejmuje historię, status, zalecenia, zgłoszenia i przebieg w jednej transakcji `store.transaction`. Postgres używa izolacji SERIALIZABLE i powtarza zapis po konflikcie, więc funkcja przekazana do transakcji może wykonać się kilka razy.

Kwoty są w groszach, daty usług w formacie `RRRR-MM-DD` bez strefy czasowej. Nowa implementacja `Store` musi przejść `server/service.test.ts`.

## Reguły obsługi klienta

- **Kosztorys:** szkic, wysłany, zaakceptowany lub odrzucony, zakończony. Decyduje klient. Wysłanego nie można zmienić bez wycofania.
- **Karta:** progi są w ustawieniach serwisu. Pieczątkę daje robocizna albo części powyżej progu, najwyżej jedną za kosztorys. Liczy `earnsStamp`.
- **Zapisy:** klient wysyła prośbę w godzinach i limicie z ustawień, najwyżej jedną na rower. Serwisant zapisuje od razu, także poza limitem. „Dziś” i godziny liczy `shopDay` i `shopHour` w czasie polskim, a nie UTC.
- **Karta serwisowa:** rower ma najwyżej jedną otwartą. Przyjęcie otwiera zlecenie, wydanie je zamyka. Klient dostaje stan przez `listRepairs`, bez notatek i zadań. Nie dodawaj ich tam.
- **Edycja roweru:** rodzaj można zmienić tylko bez historii, a przebieg nie może być niższy niż w historii.
- **Paszport:** nie zawiera danych klienta ani numeru do logowania. Nie dodawaj ich. Podgląd (`getPassport`) jest bezpłatny i bez cen. Treść PDF z kosztorysami (`getPassportDocument`) serwer wydaje tylko po statusie `PAID`, który ustawia serwis.
- **Twój rower w 3D:** model powstaje poza aplikacją. Serwis wgrywa jeden plik GLB (`uploadModel`, do 8 MB), dopiero przy statusie `PAID`. Siatki muszą mieć nazwy z rejestru. Scena dostaje adres z `getBicycleModel().ownModelUrl` i pokazuje go zamiast modelu poglądowego. Plik oddaje `GET /models/:rower/:plik` po kontroli dostępu. Klient nie ma przycisku pobierania i nie dodawaj go. Cofnięcie wpłaty odłącza model.
- **Powiadomienia:** `notify` zapisuje wiadomość w aplikacji. SMS i e-mail trafiają do kolejki tylko w kanale z dostawcą, a wysyła je `server/deliveries.ts` po transakcji. Nie pokazuj wiadomości jako wysłanej, zanim przyjmie ją dostawca.
