# Modele GLB

Katalog: `public/models/bicycles/<typ>/` z plikami `model.glb`, `manifest.json`, `schematic.json`, `thumbnail.webp`. Obecne modele są poglądowe (`demo: true`), generuje je `npm run models`. Miniatury i zdjęcia demo tworzy `npm run models:photos` przy działającym `npm run dev`.

## Nazwy

- Najlepiej nazwij węzeł jak `componentId`, np. `rear_derailleur`. Nazwy zapasowe są w `meshNames` rejestru.
- Kilka siatek jednej części umieść pod wspólnym węzłem albo wymień w manifeście.
- GLTFLoader usuwa z nazw `. : / [ ]` i zamienia spacje na `_`. `normalizeName` robi to samo po obu stronach.

## Manifest

```json
{ "components": {
  "front_rim": { "meshes": ["Rim_Front", "Rim_Front_Eyelets"] },
  "front_brake_pads": { "hotspot": { "position": [0.61, 0.63, 0], "radius": 0.05, "note": "Klocki są częścią bryły hamulca." } }
} }
```

`transform` sprowadza model do układu: +X przód, +Y góra, +Z strona napędu, metry, podłoże na Y = 0. Pole `viewDirection` i `explode` nadpisują rejestr dla jednego modelu.

## Wymagania

- Do 200 tys. trójkątów, do 2 MB, kompresja Meshopt. Draco nie jest podłączone.
- Jedna siatka i jeden materiał na część tam, gdzie się da.
- Model prawdziwej marki wymaga licencji. Wtedy ustaw `demo: false` i opisz źródło w manifeście.
- `npm test` sprawdza braki powiązań, siatki bez przypisania, tory kamery i widok rozłożony.
