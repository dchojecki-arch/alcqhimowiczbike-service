import { useState } from 'react';
import type { LocalData, Saved } from './backend';

/** Włącza i wyłącza dane demonstracyjne. Własne dane mają osobny magazyn, więc nic się nie miesza. */
export function DataSwitch({ data, onChange }: { data: LocalData; onChange: (own: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" role="switch" className="data-switch" aria-checked={!data.own} disabled={busy} title={data.own ? 'Pracujesz na własnych danych. Włącz, żeby zobaczyć przykładowe.' : 'Osoby, rowery i wpisy są zmyślone. Wyłącz, żeby pracować na własnych danych.'}
      onClick={() => { setBusy(true); void onChange(!data.own).finally(() => setBusy(false)); }}><span className="switch-track" aria-hidden="true" />Dane demonstracyjne</button>
  );
}

const WHERE: Record<Saved, string> = {
  account: 'Twoje wpisy zapisują się w prywatnej bazie tej aplikacji na Twoim koncie Claude. Zobaczysz je po odświeżeniu i na telefonie, gdy otworzysz ten sam link na swoim koncie.',
  browser: 'Twoje wpisy zapisują się tylko w tej przeglądarce. Nie trafiają na serwer i nie widać ich na innych urządzeniach. Zobaczy je każdy, kto używa tej przeglądarki, a wyczyszczenie jej danych je usunie.',
  none: 'Ta przeglądarka blokuje zapis. Wpisane dane znikną po odświeżeniu strony.',
};
export const dataNote = (data: LocalData) => data.own ? WHERE[data.saved] : 'Osoby, rowery i wpisy są zmyślone. Odświeżenie strony przywraca ich stan początkowy. Wyłącz je, żeby pracować na własnych danych.';
