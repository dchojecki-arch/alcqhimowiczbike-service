---
name: rower-3d-ze-zdjec
description: Składa uproszczony, klikalny model 3D roweru klienta z 10–12 zdjęć. Użyj, gdy ktoś daje zdjęcia roweru i chce jego render albo model 3D.
---

# Rower 3D ze zdjęć

Wynik to model z generatora `scripts/models`, dopasowany wymiarami, kolorami i osprzętem do roweru ze zdjęć. Części są osobne i mają identyfikatory z rejestru serwisowego. Całość działa lokalnie i nie wysyła zdjęć do płatnych usług.

Ty oglądasz zdjęcia i wskazujesz punkty. Skrypt liczy wymiary i położenie aparatu, buduje model i rysuje go na tle każdego zdjęcia.

## Zdjęcia

Potrzeba 10–12 zdjęć, minimum 6: oba boki na wprost, przód, tył i cztery skosy, a do tego 2–4 ujęcia z góry pod skosem. Na zbliżeniach sprawdza się napęd, hamulce i napisy na oponie, ale nie wpisuje się ich do `zdjecia`.

- Jeden aparat, obiektyw 1×, bez zoomu, wszystkie w tej samej orientacji i rozdzielczości. Inny rozmiar zatrzymuje skrypt.
- Cały rower w kadrze, z odległości 2–3 m. Rower stoi nieruchomo, z kierownicą na wprost, i nikt go między zdjęciami nie przestawia.
- JPG, PNG albo WebP. HEIC z iPhone'a trzeba wcześniej zamienić na JPG.

Brakuje ważnej strony? Zbuduj model z tego, co jest, i napisz, których części nie widać. Nie zgaduj ich wyglądu w opisie.

## Kroki

1. Załóż folder roboczy poza repozytorium: `<folder>/zdjecia/*.jpg` i `<folder>/rower.json`. Zdjęć klienta nie dodawaj do gita.
2. Obejrzyj wszystkie zdjęcia. Ustal typ roweru, kierownicę, widelec, hamulce, liczbę zębatek, kolory i wyposażenie. Rozmiar opony odczytaj z jej boku (np. `32-622`: szerokość i średnica obręczy). Od niego zależy skala całego modelu, więc jeśli go nie widać, zapytaj, a do tego czasu przyjmij typowy i zaznacz to w odpowiedzi.
3. Odczytaj punkty na siatce pikseli. Najpierw całe zdjęcie, potem wycinek 150–250 px wokół każdego punktu:
   `npm run rower:siatka -- zdjecie.jpg siatka.png [x0 y0 x1 y1]`
4. Wpisz punkty do `rower.json` (niżej). Na zdjęciu potrzeba co najmniej 5 punktów, najlepiej 8–10, i po 4 punkty na zewnętrznej krawędzi każdej opony. Punkt zasłonięty pomiń.
5. Zbuduj model: `npm run rower:model -- <folder>/rower.json`. Wynik trafia do `<folder>/wynik`.
6. Obejrzyj **wszystkie** `porownanie-NN.png`: zdjęcie, zdjęcie z nałożonym modelem, sam model. Rama, koła, siodło i kierownica mają się pokrywać.
7. Popraw i zbuduj ponownie. Zwykle wystarczają 2–3 rundy.
   - `blad_px` powyżej 4 px przy boku 1200 px albo jeden punkt daleko przed innymi w `najgorsze_punkty`: sprawdź go na siatce. To najczęściej zamieniona strona lewa i prawa.
   - Punkty się zgadzają, a część wygląda inaczej: zmień `cechy` lub `kolory`.
   - Kształtu nie ma w generatorze: dodaj go w `scripts/models/bike.ts`, a potem uruchom `npm run models` i sprawdź, że `git status` nie pokazuje zmian w `public/models`.
8. Oddaj `render-skos.png` i `podglad.html`. Napisz, co jest uproszczone i czego nie było widać.

## Punkty

Lewa i prawa strona są liczone od rowerzysty. Napęd jest po prawej.

| Nazwa | Gdzie |
| --- | --- |
| `os_przod_l`, `os_przod_p`, `os_tyl_l`, `os_tyl_p` | koniec osi koła przy haku widelca lub ramy |
| `korba_l`, `korba_p` | środek śruby korby |
| `glowka_gora`, `glowka_dol` | oś główki ramy przy górnej i dolnej krawędzi rury |
| `podsiodlowa_gora` | górny koniec rury podsiodłowej, na jej osi |
| `rura_gorna_tyl` | przecięcie osi rury górnej i podsiodłowej |
| `siodlo_przod`, `siodlo_tyl` | czubek i środek tylnej krawędzi siodła; tył pomiń na zdjęciach z przodu i z tyłu pod skosem |
| `kierownica_l`, `kierownica_p` | koniec chwytu |
| `opona_przod`, `opona_tyl` | punkty na zewnętrznej krawędzi opony, rozłożone po obwodzie |

## rower.json

```json
{
  "id": "kowalski-miejski",
  "nazwa": "Rower miejski, biały",
  "typ": "city-bike",
  "opona": { "srednica_obreczy_mm": 622, "szerokosc_mm": 32 },
  "cechy": { "bar": "flat", "brake": "rim", "rimBrake": "caliper", "singleSpeed": true, "chainrings": [46], "cogs": [16], "cogInUse": 0, "extras": [] },
  "kolory": { "rama": "#e8e8e3", "saddle": "#1d1e20", "front_rim": { "color": "#1c1d1f", "rough": 0.3 } },
  "zdjecia": [
    { "plik": "01.jpg", "punkty": { "os_przod_l": [431.9, 454.8], "korba_l": [727.3, 465.5] }, "opona_przod": [[263.9, 458], [426, 283]] }
  ]
}
```

`typ` to `id` z `scripts/models/specs.ts` i daje wartości początkowe. Pełna lista pól jest w `scripts/from-photos/input.ts`, a identyfikatory części do `kolory` w `src/domain/registry.ts`. Kolor bierz z części równo oświetlonej, nie z odblasku ani z cienia.

## Granice

- Model nie pokazuje rys, naklejek, napisów ani stanu zużycia. Nie nadaje się na dowód stanu roweru przy przyjęciu.
- Nietypowe ramy (cargo, składane, damskie z niską ramą, tandemy) wymagają najpierw rozbudowy generatora.
- Podany błąd `±` zakłada dobry rozmiar koła. Zły rozmiar skaluje wszystkie wymiary.
