import { useState } from 'react';
import { useQuery } from '../../data/query';
import type { LoyaltyRules } from '../../domain/shop';
import { formatDate, formatMoney } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, QueryView } from '../../ui/primitives';
import { useApp, useSave } from '../context';

const amount = (v: number) => formatMoney(v).replace(',00', '');
function howToEarn(r: LoyaltyRules): string {
  const when = [r.labourOver !== null && `robociznę powyżej ${amount(r.labourOver)}`, r.partsOver !== null && `części powyżej ${amount(r.partsOver)}`].filter(Boolean);
  return when.length ? `Pieczątkę dostajesz za naprawę z kosztorysu, która ma ${when.join(' albo ')}. Jedna naprawa to najwyżej jedna pieczątka. Po odebraniu nagrody zbieranie zaczyna się od nowa.` : 'Pieczątki dodaje serwisant.';
}

export function LoyaltyPage() {
  const { repository, overview, version, can } = useApp();
  const id = overview.bicycle.id;
  const card = useQuery(`loyalty/${id}`, () => repository.getLoyaltyCard(id), version);
  const { busy, errors, save } = useSave();
  const [note, setNote] = useState('');
  const manage = can('shop:manage');
  return (
    <div className="page"><div className="page-inner narrow">
      <header className="page-head"><div><h2>Karta lojalnościowa</h2><p className="muted">{overview.customerName}. Karta obejmuje wszystkie rowery klienta.</p></div></header>
      <QueryView query={card} lines={5}>{(c) => {
        const need = c.rules.stampsRequired, full = c.balance >= need;
        return <>
          {c.rules.enabled ? <section className="card glass loyalty">
            <p className="loyalty-score"><strong>{c.balance}</strong> z {need}</p>
            <ol className="stamps" aria-label={`Zebrane pieczątki: ${c.balance} z ${need}`}>{Array.from({ length: need }, (_, i) => <li key={i} data-on={i < c.balance || undefined}>{i < c.balance && <Icon name="check" size={18} />}</li>)}</ol>
            <p>{full ? 'Karta jest pełna. Nagrodę odbierzesz w serwisie.' : `Do nagrody brakuje pieczątek: ${need - c.balance}.`}</p>
            <p className="note"><span className="note-title">Nagroda</span><span>{c.rules.reward || <span className="missing">Do ustalenia przez serwis</span>}</span></p>
            <p className="hint">{howToEarn(c.rules)}</p>
          </section> : <EmptyNote title="Karta lojalnościowa jest wyłączona">{manage ? 'Włączysz ją w ustawieniach serwisu.' : undefined}</EmptyNote>}
          {manage && c.rules.enabled && <form className="card glass form" noValidate onSubmit={(e) => { e.preventDefault(); void save(() => repository.changeLoyalty({ bicycleId: id, action: 'STAMP', note }), 'Pieczątka dodana.').then((r) => { if (r) setNote(''); }); }}>
            <h3>Obsługa karty</h3>
            <Field label="Za co jest pieczątka" error={errors.note}>{(p) => <input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            {errors.form && !errors.note && <p className="field-error" role="alert">{errors.form}</p>}
            <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>Dodaj pieczątkę</button><button type="button" className="button" disabled={busy || !full} onClick={() => void save(() => repository.changeLoyalty({ bicycleId: id, action: 'REDEEM', note: '' }), 'Nagroda wydana, karta zaczyna się od nowa.')}>Wydaj nagrodę</button></div>
          </form>}
          <section className="card glass"><h3>Historia karty</h3>{c.events.length ? <ul className="recent">{c.events.map((e) => <li key={e.id}><time dateTime={e.createdAt}>{formatDate(e.createdAt)}</time><span>{e.note} <strong>{e.points > 0 ? `+${e.points}` : e.points}</strong></span></li>)}</ul> : <p className="muted">Nie ma jeszcze pieczątek.</p>}</section>
        </>;
      }}</QueryView>
    </div></div>
  );
}
