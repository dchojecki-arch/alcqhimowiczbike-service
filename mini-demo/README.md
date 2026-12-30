# Mini demo do realizacji

Okrojona, klikalna wersja aplikacji w jednym pliku HTML. Działa bez serwera, logowania i sieci, na zmyślonych danych, które wracają po odświeżeniu.

```
npm run build:mini   # wynik: dist-mini-demo/index.html, ostatnia gotowa wersja leży w mini-demo/gotowe
```

- Ekrany pochodzą wprost z `src`, więc demo zmienia się razem z aplikacją po ponownym zbudowaniu.
- `vite.config.ts` usuwa prawdziwy cennik, kontakt i imiona pracowników. Jeśli podmiana nie trafi, budowanie się zatrzyma.
- Są: rower 3D, kalendarz, kosztorysy, paszport z PDF i pieczątki, w roli klienta i serwisanta. Nie ma: logowania, bazy klientów i ustawień serwisu.

Osadzenie na dowolnej stronie:

```html
<iframe src="demo-serwis-rowerowy.html" title="Demo aplikacji serwisu rowerowego" loading="lazy" style="width:100%;height:min(820px,80vh);border:0;border-radius:18px"></iframe>
```
