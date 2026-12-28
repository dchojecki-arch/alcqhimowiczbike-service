# Rejestr części

Źródło: `src/domain/registry.ts`. `componentId` jest stałym kluczem w bazie, manifestach i adresach API, więc nigdy go nie zmieniaj.

## Dodanie części

1. Dodaj `part('new_part', 'Nazwa', [grupy], kategoria, { ... })`. Grupa decyduje o miejscu na liście (pierwsza wygrywa).
2. `optional: true`, jeśli nie każdy rower ją ma. Część istnieje dla użytkownika dopiero, gdy jest w tabeli `components` tego roweru.
3. `viewDirection` to kierunek od części do kamery, a `explode` to przesunięcie w metrach. Oś X: przód, Y: góra, Z: strona napędu.
4. `serviceInterval` ustaw tylko wtedy, gdy znasz sensowny odstęp. Z niego powstają zalecenia kontroli.
5. Przypisz siatkę lub hotspot w manifestach i uruchom `npm test`.

## Zespoły

Zespół ma `children` i nie ma własnych siatek. Jego status pokazywany klientowi to najpoważniejszy status części, a historia zawiera wpisy części. Część bez własnego wpisu przejmuje w scenie diagnozę zespołu.
