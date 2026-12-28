---
name: bicycle-3d-engine
description: Zasady pracy z silnikiem roweru 3D i historią serwisową w Bike Service OS. Użyj przy zmianach w src/engine, modelach GLB, rejestrze części, kamerze, statusach, panelach części, API serwisowym lub testach eksploratora.
---

# Silnik roweru 3D

Eksplorator to system serwisowy. Model 3D jest jednym ze sposobów wyboru części, a dane muszą działać także bez niego.

## Warstwy

| Katalog | Odpowiada za | Nie wolno |
| --- | --- | --- |
| `src/domain` | rejestr części, statusy, schematy Zod | importować Reacta ani Three.js |
| `src/backend` | reguły, uprawnienia, port `Store` | ufać roli lub statusowi z żądania |
| `src/data` | `BikeRepository`, trasy API, dane demo | pokazywać danych demo bez oznaczenia |
| `src/engine` | scena, kamera, wybór, jakość | znać API, encje serwisowe ani teksty interfejsu |
| `src/state` | stan widoku jednego eksploratora (Zustand) | trzymać dane z serwera |
| `src/ui` | panele, formularze, schemat 2D | sprawdzać `user.role`; używaj `can('...')` |
| `server` | HTTP, Postgres, pliki zdjęć | pomijać `createBikeService` |

Silnik dostaje dane tylko przez `SceneData` (`src/engine/sceneTypes.ts`). Interfejs nie importuje statycznie niczego, co importuje Three.js: używaj `cameraTypes.ts` i `modelLoaderLite.ts`. Po zmianie importów sprawdź w `npm run build`, czy plik `index-*.js` nie urósł.

## Zasady

1. **Bez zgadywania.** Brak siatki to hotspot z wyjaśnieniem albo brak powiązania. Brak wpisu to `UNKNOWN`.
2. **Status wynika z historii.** Zmienia go tylko nowy wpis. Pole `status` części jest pochodne.
3. **Historia jest tylko do dopisywania.** Korekta to nowa wersja z `supersedesId` i powodem.
4. **Kolor nigdy nie jest sam.** Każdy status ma też kształt i nazwę. Kolory marki bierz z `src/domain/brand.ts`, a nie wpisuj ich na sztywno.
5. **Ruch poza Reactem.** Kamera, etykiety i materiały zmieniają się w pętli renderowania przez referencje.

## Kamera

- Ruch wywołuje tylko nowe polecenie w `explorerStore.camera`. Czas przejazdu: 500 do 900 ms.
- `focusPose` kadruje część w obszarze wolnym od paneli, `planPath` prowadzi łuk i omija bryły z `obstacles`.
- Dotknięcie sceny przerywa przejazd. `prefers-reduced-motion` ustawia kamerę od razu.
- Test w `engine.test.ts` sprawdza tory do wszystkich części wszystkich modeli. Nie osłabiaj go.

## Sprawdzenie zmiany

`npm run typecheck`, `npm test`, `npm run e2e`. Test wykonaj na widoku komputera, tabletu i telefonu. Emulacja nie zastępuje prawdziwego Safari na iOS.

## Szczegóły

- Nowa część lub zespół: [component-registry.md](component-registry.md)
- Nowy plik GLB: [model-naming-convention.md](model-naming-convention.md)
- Wolne działanie, jakość, pamięć: [performance-guidelines.md](performance-guidelines.md)
- API, uprawnienia, baza danych: [api-contracts.md](api-contracts.md)
