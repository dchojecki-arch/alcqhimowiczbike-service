import { useId, useState, type ReactNode } from 'react';
import { useQuery } from '../../data/query';
import { BICYCLE_TYPE_LABELS, type BicycleType } from '../../domain/entities';
import { monthsBetween, type PeriodSummary, type Rank, type Stats, type Summary } from '../../domain/stats';
import { WEEKDAYS } from '../../domain/workshop';
import { formatDate, formatMoney, formatMonth, plural } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/primitives';
import { useApp } from '../context';

const decimal = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
const days = (n: number) => `${decimal.format(n)} ${n === 1 ? 'dzień' : Number.isInteger(n) ? 'dni' : 'dnia'}`;
const SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const periodName = (p: string) => (p.length === 4 ? p : formatMonth(`${p}-01`));
const share = (part: number, all: number) => (all ? `${Math.round((part / all) * 100)}%` : 'Brak danych');

type Key = 'registered' | 'completed' | 'newClients' | 'newBikes' | 'visits';
const LABELS: Record<Key, string> = { registered: 'Zarejestrowane serwisy', completed: 'Wykonane serwisy', newClients: 'Nowe konta klientów', newBikes: 'Nowe rowery', visits: 'Wejścia klientów' };
const KEYS = Object.keys(LABELS) as Key[];
const shown = (v: number | null) => (v === null ? 'brak pomiaru' : decimal.format(v));

function Tile({ label, value, children }: { label: string; value: string | number; children?: ReactNode }) {
  return <div className="stat"><dt>{label}</dt><dd><strong>{value}</strong>{children}</dd></div>;
}

function detail(key: Key, s: Summary, since: string | null): string | null {
  if (key === 'registered') return s.registered ? `${plural(s.bookings, 'zapis', 'zapisy', 'zapisów')} w kalendarzu, ${s.walkIns} bez zapisu` : null;
  if (key === 'completed') return s.repairDays === null ? null : s.repairDays === 0 ? 'zakończone w dniu przyjęcia' : `średnio ${days(s.repairDays)} od przyjęcia`;
  if (key !== 'visits') return null;
  if (s.visits === null) return since ? `Liczymy od ${formatDate(since)}` : 'Pierwsze wejście pojawi się tutaj';
  return plural(s.visitors ?? 0, 'osoba', 'różne osoby', 'różnych osób');
}

/** Najważniejsze liczby okresu, a pod nimi ten sam wynik z poprzedniego. */
function Period({ title, rows, at, onMove, since, children }: { title: string; rows: PeriodSummary[]; at: number; onMove: (i: number) => void; since: string | null; children?: ReactNode }) {
  const now = rows[at]!, before = rows[at - 1], id = useId(), year = now.period.length === 4;
  return (
    <section className="card glass" aria-labelledby={id}>
      <div className="card-head">
        <h3 id={id}>{title}</h3>
        <div className="week-nav">
          <button type="button" className="icon-button" aria-label={year ? 'Poprzedni rok' : 'Poprzedni miesiąc'} disabled={!before} onClick={() => onMove(at - 1)}><Icon name="back" /></button>
          <p className="stat-period" aria-live="polite">{periodName(now.period)}</p>
          <button type="button" className="icon-button" aria-label={year ? 'Następny rok' : 'Następny miesiąc'} disabled={at === rows.length - 1} onClick={() => onMove(at + 1)}><Icon name="next" /></button>
        </div>
      </div>
      <dl className="stats">{KEYS.map((k) => { const d = detail(k, now, since); return (
        <Tile key={k} label={LABELS[k]} value={now[k] ?? '–'}>
          {d && <span>{d}</span>}
          {before && <span>{periodName(before.period)}: {shown(before[k])}</span>}
        </Tile>); })}</dl>
      {children}
    </section>
  );
}

/** Pełna, parzysta wartość nad najwyższym słupkiem, żeby środek osi też był liczbą całkowitą. */
function ceiling(max: number) {
  for (let unit = 1; ; unit *= 10) for (const n of [2, 4, 6, 10]) if (n * unit >= max) return n * unit;
}

function YearChart({ title, series, year, months, picked, onPick }: { title: string; series: { key: Key; label: string }[]; year: string; months: Map<string, PeriodSummary>; picked: string; onPick: (month: string) => void }) {
  const all = monthsBetween(`${year}-01`, `${year}-12`), top = ceiling(Math.max(...all.flatMap((m) => series.map((s) => months.get(m)?.[s.key] ?? 0))));
  return (
    <figure className="chart">
      <figcaption><h4>{title}</h4>{series.length > 1 && <ul className="chart-legend">{series.map((s, i) => <li key={s.key} data-series={i + 1}>{s.label}</li>)}</ul>}</figcaption>
      <div className="chart-plot">
        <div className="chart-axis" aria-hidden="true"><span>{top}</span><span>{top / 2}</span><span>0</span></div>
        <ol>{all.map((m, i) => {
          const row = months.get(m), name = periodName(m);
          return (
            <li key={m} data-edge={i < 3 ? 'start' : i > 8 ? 'end' : undefined}>
              <button type="button" disabled={!row} aria-pressed={m === picked} aria-label={`${name}: ${row ? series.map((s) => `${s.label.toLowerCase()} ${shown(row[s.key])}`).join(', ') : 'brak danych'}`} onClick={() => onPick(m)}>
                <span className="chart-bars">{series.map((s, n) => <i key={s.key} data-series={n + 1} style={{ height: `${((row?.[s.key] ?? 0) / top) * 100}%` }} />)}</span>
                <span className="chart-month">{SHORT[i]}</span>
              </button>
              {row && <span className="chart-tip" aria-hidden="true"><b>{name}</b>{series.map((s, n) => <span key={s.key} data-series={n + 1}><strong>{shown(row[s.key])}</strong> {s.label.toLowerCase()}</span>)}</span>}
            </li>);
        })}</ol>
      </div>
    </figure>
  );
}

function MonthTable({ rows }: { rows: PeriodSummary[] }) {
  return (
    <details className="stat-table">
      <summary>Pokaż liczby w tabeli</summary>
      <div tabIndex={0} role="region" aria-label="Liczby miesiąc po miesiącu">
        <table>
          <thead><tr><th scope="col">Miesiąc</th>{KEYS.map((k) => <th key={k} scope="col">{LABELS[k]}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.period}><th scope="row">{periodName(r.period)}</th>{KEYS.map((k) => <td key={k}>{r[k] ?? '–'}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

function Ranking({ title, rows, empty }: { title: string; rows: Rank[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="ranking">
      <h4>{title}</h4>
      {rows.some((r) => r.count) ? <ul>{rows.map((r) => <li key={r.key}><span>{r.key}</span><b>{r.count}</b><i aria-hidden="true" style={{ width: `${(r.count / max) * 100}%` }} /></li>)}</ul> : <p className="muted">{empty}</p>}
    </section>
  );
}

function More({ s }: { s: Summary }) {
  const facts: [string, string][] = [
    ['Wartość zrealizowanych kosztorysów', s.estimatesDone ? `${formatMoney(s.estimatesValue)} (${s.estimatesDone})` : 'Brak'],
    ['Kosztorysy zaakceptowane przez klientów', s.estimatesDecided ? `${share(s.estimatesAccepted, s.estimatesDecided)} (${s.estimatesAccepted} z ${s.estimatesDecided})` : 'Brak decyzji'],
    ['Klienci z wykonanym serwisem', String(s.served)],
    ['W tym powracający', s.served ? `${share(s.returning, s.served)} (${s.returning} z ${s.served})` : 'Brak'],
    ['Zapisy zrobione przez klienta w aplikacji', s.bookings ? `${share(s.byClient, s.bookings)} (${s.byClient} z ${s.bookings})` : 'Brak zapisów'],
    ['Zapisy osób bez konta', String(s.guests)],
    ['Odwołane zapisy', s.bookings ? `${share(s.cancelled, s.bookings)} (${s.cancelled} z ${s.bookings})` : 'Brak zapisów'],
    ['Wpisy w historii rowerów', String(s.entries)],
  ];
  return (<>
    <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className="rankings">
      <Ranking title="Najczęściej zamawiane usługi" rows={s.services} empty="Brak zapisów w tym okresie." />
      <Ranking title="Najczęściej wymieniane części" rows={s.parts} empty="Brak wymian w tym okresie." />
      <Ranking title="Dni tygodnia wizyt" rows={WEEKDAYS.map((key, i) => ({ key, count: s.weekdays[i]! }))} empty="Brak wizyt w tym okresie." />
    </div>
  </>);
}

const SCOPES = [['month', 'Miesiąc'], ['year', 'Rok'], ['total', 'Od początku']] as const;
function Dashboard({ stats }: { stats: Stats }) {
  const [month, setMonth] = useState(() => stats.months.at(-1)!.period), [year, setYear] = useState(() => stats.years.at(-1)!.period);
  const [scope, setScope] = useState<(typeof SCOPES)[number][0]>('year');
  const index = (rows: PeriodSummary[], p: string) => { const i = rows.findIndex((r) => r.period === p); return i < 0 ? rows.length - 1 : i; };
  const m = index(stats.months, month), y = index(stats.years, year), byMonth = new Map(stats.months.map((x) => [x.period, x]));
  const chart = { year: stats.years[y]!.period, months: byMonth, picked: stats.months[m]!.period, onPick: setMonth };
  const picked = { month: stats.months[m]!, year: stats.years[y]!, total: stats.total }[scope];
  return (<>
    <section className="card glass" aria-labelledby="stats-now">
      <h3 id="stats-now">Stan na dziś</h3>
      <dl className="stats">
        <Tile label="Klienci z kontem" value={stats.clients}><span>{stats.clientsActive} z zapisem lub serwisem w ostatnim roku</span></Tile>
        <Tile label="Rowery w bazie" value={stats.bikes}>{stats.clients > 0 && <span>średnio {decimal.format(stats.bikes / stats.clients)} na klienta</span>}</Tile>
        <Tile label="Rowery teraz w serwisie" value={stats.inShop} />
        <Tile label="Wykonane serwisy od początku" value={stats.total.completed} />
        <Tile label="Wejścia klientów od początku" value={stats.total.visits ?? '–'}><span>{stats.visitsSince ? `liczone od ${formatDate(stats.visitsSince)}` : 'Pierwsze wejście pojawi się tutaj'}</span></Tile>
      </dl>
    </section>
    <Period title="Miesiąc" rows={stats.months} at={m} onMove={(i) => setMonth(stats.months[i]!.period)} since={stats.visitsSince} />
    <Period title="Rok" rows={stats.years} at={y} onMove={(i) => setYear(stats.years[i]!.period)} since={stats.visitsSince}>
      <div className="charts">
        <YearChart {...chart} title="Serwisy w miesiącach" series={[{ key: 'registered', label: 'Zarejestrowane' }, { key: 'completed', label: 'Wykonane' }]} />
        <YearChart {...chart} title="Nowi w bazie" series={[{ key: 'newClients', label: 'Konta klientów' }, { key: 'newBikes', label: 'Rowery' }]} />
        <YearChart {...chart} title="Wejścia klientów do aplikacji" series={[{ key: 'visits', label: 'Wejścia' }]} />
      </div>
      <MonthTable rows={stats.months.filter((x) => x.period.startsWith(chart.year))} />
    </Period>
    <section className="card glass" aria-labelledby="stats-more">
      <div className="card-head">
        <h3 id="stats-more">Więcej liczb: {scope === 'total' ? 'od początku' : periodName((picked as PeriodSummary).period)}</h3>
        <div className="segmented small" role="group" aria-label="Okres">{SCOPES.map(([k, label]) => <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>{label}</button>)}</div>
      </div>
      <More s={picked} />
    </section>
    <section className="card glass" aria-labelledby="stats-bikes">
      <h3 id="stats-bikes">Rowery klientów</h3>
      <div className="rankings">
        <Ranking title="Rodzaje" rows={stats.bikeTypes.map((r) => ({ ...r, key: BICYCLE_TYPE_LABELS[r.key as BicycleType] ?? r.key }))} empty="Nie ma jeszcze rowerów." />
        <Ranking title="Marki" rows={stats.brands} empty="Nie ma jeszcze rowerów." />
      </div>
    </section>
    <details className="card glass stat-help">
      <summary>Jak to liczymy</summary>
      <dl className="facts">
        <div><dt>Zarejestrowane serwisy</dt><dd>Zapisy dodane do kalendarza w tym okresie, także na późniejszy termin i później odwołane, oraz rowery przyjęte bez zapisu.</dd></div>
        <div><dt>Wykonane serwisy</dt><dd>Karty serwisowe oznaczone jako gotowe do odbioru lub wydane. Liczy się dzień zakończenia naprawy.</dd></div>
        <div><dt>Nowe konta klientów</dt><dd>Konto powstaje razem z pierwszym rowerem klienta. Pracownicy nie są liczeni.{stats.undated > 0 && ` Bez daty założenia: ${stats.undated}. Są w sumach, ale w żadnym miesiącu.`}</dd></div>
        <div><dt>Wejścia klientów</dt><dd>Otwarcie aplikacji przez zalogowanego klienta, najwyżej raz na pół godziny. Wejść sprzed włączenia pomiaru nie da się odtworzyć.</dd></div>
      </dl>
    </details>
  </>);
}

export function StatsPage() {
  const { repository, version } = useApp();
  const stats = useQuery('stats', () => repository.getStats(), version);
  return (
    <div className="page"><div className="page-inner wide">
      <div className="page-head"><div><h2>Pulpit</h2><p className="muted">Najważniejsze liczby serwisu w miesiącu, w roku i od początku.</p></div></div>
      <QueryView query={stats} lines={8}>{(s) => <Dashboard stats={s} />}</QueryView>
    </div></div>
  );
}
