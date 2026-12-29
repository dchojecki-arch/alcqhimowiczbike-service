# Rejestr części

Źródło: `src/domain/registry.ts`. `componentId` jest stałym kluczem w bazie, manifestach i adresach API, więc nigdy go nie zmieniaj.

## Dodanie części

1. Dodaj `part('new_part', 'Nazwa', [grupy], kategoria, { ... })`. Grupa decyduje o miejscu na liście (pierwsza wygrywa).
2. `optional: true`, jeśli nie każdy rower ją ma. Część istnieje dla użytkownika dopiero, gdy jest w tabeli `components` tego roweru.
3. `viewDirection` to kierunek od części do kamery, a `explode` to przesunięcie w metrach. Oś X: przód, Y: góra, Z: strona napędu.
4. `serviceInterval` ustaw tylko wtedy, gdy znasz sensowny odstęp. Z niego powstają zalecenia kontroli.
5. Przypisz siatkę lub hotspot w manifestach i uruchom `npm test`.

## Nowy rodzaj roweru

1. Dopisz typ do `BICYCLE_TYPES` i `BICYCLE_TYPE_LABELS` oraz do ograniczenia `bicycles_type_check` w nowej migracji.
2. Uzupełnij `TYPICAL_PARTS`. Gdy rower nie ma części obowiązkowej, wyklucz ją w `isStandardPart`. Tak działa full: wahacz zastępuje tylny trójkąt.
3. Dodaj wpis w `scripts/models/specs.ts`, uruchom `npm run models` i zrób miniaturę: `ONLY=<typ> npm run models:photos`.
4. Test w `engine.test.ts` obejmie nowy typ sam. Sprawdza też, czy każdą część da się trafić kursorem.

## Zespoły

Zespół ma `children` i nie ma własnych siatek. Jego status pokazywany klientowi to najpoważniejszy status części, a historia zawiera wpisy części. Część bez własnego wpisu przejmuje w scenie diagnozę zespołu.
