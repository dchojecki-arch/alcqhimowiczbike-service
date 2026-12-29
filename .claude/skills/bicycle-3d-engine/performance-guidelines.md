# Wydajność

Cel: 60 klatek na sekundę podczas ruchu i brak renderowania w spoczynku.

- `frameloop="demand"`. Po zmianie widocznej w scenie wywołaj `invalidate()`. Nie dodawaj animacji działającej bez końca.
- Nie wywołuj `setState` w `useFrame`. Etykiety pozycjonuje `LabelProjector` przez `style.transform`.
- Trafienia liczy BVH (`three-mesh-bvh`), najwyżej raz na klatkę.
- Poziomy jakości są w `quality.ts`: `high` (AO i bloom), `balanced` (bloom), `performance` (bez efektów, DPR 1). Tryb automatyczny tylko obniża jakość.
- Cień i otoczenie renderują się raz (`frames={1}`).
- Każda utworzona geometria, tekstura i materiał musi zostać zwolniona w `BikeModel.dispose()`.
- Moduły 3D, efekty i PDF pobierają się dopiero przy użyciu.
- Zdjęcia: miniatura do 420 px na liście, pełny obraz dopiero w podglądzie, `loading="lazy"`.

Nie podawaj wyniku klatek zmierzonego w przeglądarce bez karty graficznej. Mierz na docelowym telefonie.
