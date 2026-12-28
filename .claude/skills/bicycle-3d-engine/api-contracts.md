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

Błąd: `{ "error": { "code", "message", "fields" } }`. Klucze `fields` to ścieżki pól formularza.

## Bezpieczeństwo

- Każda metoda usługi sama sprawdza uprawnienie i dostęp do roweru. Cudzy rower daje `NOT_FOUND`.
- Użytkownik i rola pochodzą z `authenticate`, nigdy z treści żądania. `server/devAuth.ts` służy tylko do pracy lokalnej.
- Zapis wymaga `application/json` i pochodzenia z tej samej strony.
- Zdjęcia: kontrola sygnatury pliku, zapis poza katalogiem publicznym, odczyt przez `assertPhotoAccess`.
- Baza: osobny schemat `bike_service`, RLS bez polityk, wyzwalacze blokujące zmianę historii i dziennika.

## Transakcje

Zapis wpisu obejmuje historię, status, zalecenia, zgłoszenia i przebieg w jednej transakcji `store.transaction`. Postgres używa izolacji SERIALIZABLE i powtarza zapis po konflikcie, więc funkcja przekazana do transakcji może wykonać się kilka razy.

Kwoty są w groszach, daty usług w formacie `RRRR-MM-DD` bez strefy czasowej. Nowa implementacja `Store` musi przejść `server/service.test.ts`.
