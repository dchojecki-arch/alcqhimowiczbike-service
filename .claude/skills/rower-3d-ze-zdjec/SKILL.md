---
name: rower-3d-ze-zdjec
description: Składa uproszczony, klikalny model 3D roweru klienta z 10–12 zdjęć. Użyj, gdy ktoś daje zdjęcia roweru i chce jego render albo model 3D.
---

# Rower 3D ze zdjęć

Wynik to model z generatora `scripts/models`, dopasowany wymiarami, kolorami i osprzętem do roweru ze zdjęć. Części są osobne i mają identyfikatory z rejestru serwisowego. Całość działa lokalnie i nie wysyła zdjęć do płatnych usług.

Ty oglądasz zdjęcia i wskazujesz punkty. Skrypt liczy wymiary i położenie aparatu, buduje model i rysuje go na tle każdego zdjęcia.

## Zdjęcia

Najlepiej 10–12 zdjęć: oba boki na wprost, przód, tył i cztery skosy, a do tego 2–4 ujęcia z góry pod skosem. Minimum to oba boki i jeden skos z całym rowerem, plus zbliżenia. Na zbliżeniach sprawdza się napęd, hamulce i napisy na oponie, a wpisuje się je do `zblizenia`, nie do `zdjecia`.

- Jeden aparat, obiektyw 1×, bez zoomu i bez przycinania. Pion i poziom można mieszać. Inne proporcje boków zatrzymują skrypt.
- Cały rower w kadrze, z odległości 2–3 m. Kierownica może być skręcona inaczej na każdym zdjęciu, skrypt to liczy.
- Zdjęcie części roweru też można wpisać do `zdjecia`, jeśli widać na nim co najmniej 5 punktów.
- JPG, PNG albo WebP. HEIC z iPhone'a trzeba wcześniej zamienić na JPG.

Brakuje ważnej strony? Zbuduj model z tego, co jest, i napisz, których części nie widać. Nie zgaduj ich wyglądu w opisie.

## Kroki

1. Załóż folder roboczy poza repozytorium: `<folder>/zdjecia/*.jpg` i `<folder>/rower.json`. Zdjęć klienta nie dodawaj do gita.
2. Obejrzyj wszystkie zdjęcia. Ustal typ roweru, kierownicę, widelec, hamulce, liczbę zębatek, kolory i wyposażenie. Rozmiar opony odczytaj z jej boku (np. `32-622`: szerokość i średnica obręczy). Od niego zależy skala całego modelu, więc jeśli go nie widać, zapytaj, a do tego czasu przyjmij typowy i zaznacz to w odpowiedzi.
3. Odczytaj punkty na siatce pikseli. Najpierw całe zdjęcie, potem wycinek 150–250 px wokół każdego punktu:
   `npm run rower:siatka -- zdjecie.jpg siatka.png [x0 y0 x1 y1]`
4. Wpisz punkty do `rower.json` (niżej). Na zdjęciu potrzeba co najmniej 5 punktów, najlepiej 8–10, i po 4 punkty na zewnętrznej krawędzi każdej opony. Punkt zasłonięty pomiń.
5. Zbuduj model: `npm run rower:model -- <folder>/rower.json`. Wynik trafia do `<folder>/wynik` po około pół minuty.
6. Obejrzyj **wszystkie** `porownanie-NN.jpg`: zdjęcie, zdjęcie z nałożonym modelem, sam model. Mają bok 1600 px, a pełną ostrość daje dopisek `--pelne`. Rama, koła, siodło i kierownica mają się pokrywać.
7. Popraw i zbuduj ponownie. Zwykle wystarczają 2–3 rundy.
   - `blad_px` powyżej 4 px przy boku 1200 px albo jeden punkt daleko przed innymi w `najgorsze_punkty`: sprawdź go na siatce. To najczęściej zamieniona strona lewa i prawa.
   - Punkty się zgadzają, a część wygląda inaczej: zmień `cechy` lub `kolory`.
   - Rama ma inny kształt niż typowa: odrysuj ją (niżej, „Nietypowa rama”).
   - Innej części nie ma w generatorze: dodaj ją w `scripts/models/bike.ts`, a potem uruchom `npm run models` i sprawdź, że `git status` nie pokazuje zmian w `public/models`.
8. Oddaj `render-skos.png`, `podglad.html` i `model.glb`, który serwis wgrywa w Paszporcie roweru (limit 8 MB). Napisz, co jest uproszczone i czego nie było widać.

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

`typ` to `id` z `scripts/models/specs.ts` i daje wartości początkowe. Pełna lista pól jest w `scripts/from-photos/input.ts`, a identyfikatory części do `kolory` w `src/domain/registry.ts`. Klucz `część.materiał`, na przykład `rear_spokes.steel`, zmienia tylko jeden materiał części (lista w `scripts/models/materials.ts`). Kolor bierz z części równo oświetlonej, nie z odblasku ani z cienia.

## Nietypowa rama

Gięte rury, rama karbonowa i zawieszenie z damperem pod rurą górną nie wyjdą z typowych wzorów. Odrysuj je z jednego zdjęcia z boku, najlepiej lewego, bo nie zasłania go napęd:

```json
"rama_ze_zdjecia": {
  "rury": [
    { "czesc": "down_tube", "plik": "08.png", "punkty": [[410.7, 186, 18.7], [471.7, 282, 18.5]], "szerokosc_mm": [55, 58] },
    { "czesc": "swingarm", "plik": "08.png", "punkty": [[579, 365, 15], [783.1, 376.7, 8.8]], "szerokosc_mm": [18, 12], "z_mm": [-36, -68], "obie_strony": true }
  ],
  "zawieszenie": {
    "os_wahacza": { "plik": "08.png", "punkt": [578.7, 365.5], "z_mm": -43 },
    "lacznik_gora": { "plik": "08.png", "punkt": [568.9, 236.4], "z_mm": -38 },
    "lacznik_dol": { "plik": "08.png", "punkt": [582.3, 263.3], "z_mm": -38 },
    "damper_przod": { "plik": "08.png", "punkt": [513.2, 216.7] }
  },
  "koszyki": []
}
```

- Punkt rury to `[x, y, grubość]` w pikselach, na osi rury. Grubość mierz prostopadle do rury. Na prostej rurze wystarczą 2–3 punkty, na zgięciu dawaj je gęściej.
- `szerokosc_mm` to wymiar w poprzek roweru. Oceń go na zdjęciu z przodu lub z góry.
- `z_mm` to odległość od środka roweru: ujemna po lewej, dodatnia po prawej. Podaj ją dla rur tylnego trójkąta.
- Główka ramy, mufa suportu i haki powstają same. Rura ma w nie wchodzić, a nie kończyć się przed nimi.
- Gumowa osłona na rurze to druga rura o nieco większej grubości z `"material": "guma"`.
- Przydatne `cechy` przy rowerach górskich: `straightFork`, `stanchions`, `sidewall`, `directMount` (zębatka wprost na korbie), `crankAngle`, `blackCassette`, `wireless` (przerzutka z baterią), `dropper`, `barSweep` (cofnięcie końców kierownicy w metrach), `pulleys` (rolki przerzutki względem osi koła).
- Przydatne `cechy` przy szosie: `integratedCockpit` (kierownica i mostek w jednym), `roadGroup` (korba, przerzutki i kaseta szosowe), `cutoutSaddle`, `clipPedals`, `finRotors`, `computerMount`, `axleLever` (dźwignia osi), `spokes` (liczba szprych), `rearCaliperAngle`.
- Ramę aero odrysuj razem z `head_tube`, `front_fork` i `seatpost`. Generator nie rysuje wtedy swoich wersji tych części.
- Uchwyt na bidon bez koszyka: w `koszyki` dodaj `"sama_listwa": true`.

## Napisy i naklejki

Dodaj je po dopasowaniu wymiarów i kształtu ramy, bo leżą na gotowym modelu.

```json
"zblizenia": [
  { "plik": "07.png", "pary": [{ "tu": [213, 167], "tam": { "plik": "01.png", "punkt": [440, 234], "z_mm": 39 }, "czesc": "rocker_link" }] }
],
"naklejki": [
  { "nazwa": "fox-lewa", "czesc": "suspension_fork", "miejsce": { "plik": "08.png", "rogi": [[266.4, 349], [290, 285], [303, 308], [282.5, 356]] }, "maska": { "wg": "jasnosc", "od": 75, "do": 125 } },
  { "nazwa": "logo", "czesc": "down_tube", "miejsce": { "plik": "08.png", "rogi": [[417, 180.5], [507, 310.5], [492, 321], [402, 191]] }, "litery": { "kolor": "#94a065", "ksztalty": [[[0.1, 0], [0.3, 0], [0.2, 1], [0, 1]]] }, "druga_strona": true }
]
```

- `rogi`: lewy górny, prawy górny, prawy dolny, lewy dolny, tak jak czyta się napis. `miejsce` mówi, gdzie napis leży na rowerze, `obraz` (opcjonalnie) skąd wziąć ostrzejszą wersję. Oba czworokąty muszą obejmować to samo.
- Duże, proste logo odrysuj jako `litery`: krawędzie są ostre nawet przy małym zdjęciu. Drobne napisy i kolorowe naklejki bierz ze zdjęcia, z `maska` (ciemne lub jasne litery na gładkim tle) albo `obrys` (kształt naklejki).
- Napis widoczny tylko z góry, na przykład na rurze górnej: w `miejsce` podaj `{ "z_gory": [[x, z], …] }` w milimetrach modelu, a w `obraz` rogi na zdjęciu. Położenie jest wtedy oceną, więc zaznacz to w odpowiedzi.
- `maska` z `zoltosc` oddziela żółty i beżowy od szarości, bieli i czerni. Zmierz wartości pikseli przed ustawieniem `od` i `do`.
- `kopie` powtarzają napis z opony na drugim kole, `druga_strona` powtarza logo po drugiej stronie ramy.
- `zblizenia` służą do wskazywania miejsc widocznych tylko z bliska. Potrzeba co najmniej 5 par, lepiej 8–10, rozłożonych po całym zdjęciu. Błąd w `raport.json` powyżej około 10 px zwykle oznacza źle dobraną parę.
- Napis z małego zdjęcia będzie rozmyty. Poproś o oryginał z telefonu zamiast kopii z komunikatora.

## Granice

- Model pokazuje tylko te napisy i naklejki, które wpisano. Nie pokazuje rys ani stanu zużycia. Nie nadaje się na dowód stanu roweru przy przyjęciu.
- Cargo, tandemy i rowery składane wymagają najpierw rozbudowy generatora.
- Szerokość rur w poprzek roweru jest oceniona na oko, bo z boku jej nie widać.
- Podany błąd `±` zakłada dobry rozmiar koła. Zły rozmiar skaluje wszystkie wymiary.
