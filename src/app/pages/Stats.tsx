import { lazy, Suspense, useId, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useQuery } from '../../data/query';
import { BRAND } from '../../domain/brand';
import { BICYCLE_TYPE_LABELS, type BicycleType } from '../../domain/entities';
import { monthsBetween, type PeriodSummary, type Rank, type Stats, type Summary } from '../../domain/stats';
import { WEEKDAYS } from '../../domain/workshop';
import { probeWebGL } from '../../engine/quality';
import { formatDate, formatMonth, plural } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/primitives';
import { Roll, useSeen } from '../../ui/Roll';
import { useApp } from '../context';

const BarScene = lazy(() => import('../../engine/BarScene'));

const decimal = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
const days = (n: number) => `${decimal.format(n)} ${n === 1 ? 'dzień' : Number.isInteger(n) ? 'dni' : 'dnia'}`;
const SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const periodName = (p: string) => (p.length === 4 ? p : formatMonth(`${p}-01`));

type Money = 'quotesValue' | 'completedValue';
type Count = 'registered' | 'completed' | 'newClients' | 'newBikes' | 'visits';
type Key = Count | Money;
const LABELS: Record<Key, string> = { registered: 'Zarejestrowane serwisy', completed: 'Wykonane serwisy', newClients: 'Nowe konta klientów', newBikes: 'Nowe rowery', visits: 'Wejścia klientów', quotesValue: 'Suma kosztorysów', completedValue: 'Wartość wykonanych serwisów' };
const COUNTS: readonly Count[] = ['registered', 'completed', 'newClients', 'newBikes', 'visits'];
const MONEY: readonly Money[] = ['quotesValue', 'completedValue'];
const KEYS: readonly Key[] = [...COUNTS, ...MONEY];
const isMoney = (k: Key): k is Money => (MONEY as readonly Key[]).includes(k);
const zloty = (grosze: number) => `${(grosze / 100).toLocaleString('pl-PL', { minimumFractionDigits: grosze % 100 ? 2 : 0, maximumFractionDigits: 2 })} zł`;
const shown = (k: Key, v: number | null) => (v === null ? 'brak pomiaru' : isMoney(k) ? zloty(v) : decimal.format(v));

function Tile({ label, value, children }: { label: string; value: string | number; children?: ReactNode }) {
  return <div className="stat"><dt>{label}</dt><dd><strong><Roll>{value}</Roll></strong>{children}</dd></div>;
}

function detail(key: Key, s: Summary, since: string | null): string | null {
  if (key === 'registered') return s.registered ? `${plural(s.bookings, 'zapis', 'zapisy', 'zapisów')} w kalendarzu, ${s.walkIns} bez zapisu` : null;
  if (key === 'completed') return s.repairDays === null ? null : s.repairDays === 0 ? 'zakończone w dniu przyjęcia' : `średnio ${days(s.repairDays)} od przyjęcia`;
  if (key === 'quotesValue') return s.quotes ? `${plural(s.quotes, 'kosztorys', 'kosztorysy', 'kosztorysów')}, zaakceptowane: ${zloty(s.quotesAccepted)}` : 'Brak kosztorysów';
  if (key === 'completedValue') return s.completed ? `${plural(s.completed, 'serwis', 'serwisy', 'serwisów')}${s.unpriced ? `, w tym bez ceny: ${s.unpriced}` : ''}` : 'Brak wykonanych serwisów';
  if (key !== 'visits') return null;
  if (s.visits === null) return since ? `Liczymy od ${formatDate(since)}` : 'Pierwsze wejście pojawi się tutaj';
  return plural(s.visitors ?? 0, 'osoba', 'różne osoby', 'różnych osób');
}

/** Najważniejsze liczby okresu, a pod nimi ten sam wynik z poprzedniego. */
function Period({ title, rows, at, onMove, since, children }: { title: string; rows: PeriodSummary[]; at: number; onMove: (i: number) => void; since: string | null; children?: ReactNode }) {
  const now = rows[at]!, before = rows[at - 1], id = useId(), year = now.period.length === 4;
  return (
    <section className="card liquid" aria-labelledby={id}>
      <div className="card-head">
        <h3 id={id}>{title}</h3>
        <div className="week-nav">
          <button type="button" className="icon-button" aria-label={year ? 'Poprzedni rok' : 'Poprzedni miesiąc'} disabled={!before} onClick={() => onMove(at - 1)}><Icon name="back" /></button>
          <p className="stat-period" aria-live="polite">{periodName(now.period)}</p>
          <button type="button" className="icon-button" aria-label={year ? 'Następny rok' : 'Następny miesiąc'} disabled={at === rows.length - 1} onClick={() => onMove(at + 1)}><Icon name="next" /></button>
        </div>
      </div>
      {[COUNTS, MONEY].map((keys, row) => <dl key={row} className="stats" data-money={row ? true : undefined}>{keys.map((k: Key) => { const d = detail(k, now, since); return (
        <Tile key={k} label={LABELS[k]} value={now[k] === null ? '–' : isMoney(k) ? zloty(now[k]) : now[k]}>
          {d && <span>{d}</span>}
          {before && <span>{periodName(before.period)}: {shown(k, before[k])}</span>}
        </Tile>); })}</dl>)}
      {children}
    </section>
  );
}

/** Pełna, parzysta wartość nad najwyższym słupkiem, żeby środek osi też był liczbą całkowitą. */
function ceiling(max: number) {
  for (let unit = 1; ; unit *= 10) for (const n of [2, 4, 6, 10]) if (n * unit >= max) return n * unit;
}

interface Series { key: Key; label: string }
interface ChartData { series: readonly Series[]; all: string[]; top: number; axis(value: number): string; months: Map<string, PeriodSummary>; picked: string }
const describe = (m: string, series: readonly Series[], row?: PeriodSummary) => `${periodName(m)}: ${row ? series.map((s) => `${s.label.toLowerCase()} ${shown(s.key, row[s.key])}`).join(', ') : 'brak danych'}`;
const COLORS = [BRAND.accent, '#c98500'];
const METRICS: { id: string; label: string; series: readonly Series[] }[] = [
  { id: 'service', label: 'Serwisy', series: [{ key: 'registered', label: 'Zarejestrowane' }, { key: 'completed', label: 'Wykonane' }] },
  { id: 'money', label: 'Kwoty', series: [{ key: 'quotesValue', label: 'Kosztorysy' }, { key: 'completedValue', label: 'Wykonane serwisy' }] },
  { id: 'new', label: 'Nowi', series: [{ key: 'newClients', label: 'Konta klientów' }, { key: 'newBikes', label: 'Rowery' }] },
  { id: 'visits', label: 'Wejścia', series: [{ key: 'visits', label: 'Wejścia klientów' }] },
];

function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="lens" role="group" aria-label={label} style={{ '--n': options.length, '--i': options.findIndex(([k]) => k === value) } as CSSProperties}>
      {options.map(([k, text]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{text}</button>)}
    </div>
  );
}

function YearChart({ year, months, picked, onPick }: { year: string; months: Map<string, PeriodSummary>; picked: string; onPick: (month: string) => void }) {
  const [metric, setMetric] = useState(METRICS[0]!.id), [hover, setHover] = useState<string | null>(null), [webgl, setWebgl] = useState(() => probeWebGL().ok);
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches), [ref, seen] = useSeen<HTMLElement>();
  const { series } = METRICS.find((m) => m.id === metric)!, all = monthsBetween(`${year}-01`, `${year}-12`), money = series.some((x) => isMoney(x.key));
  // Oś kwot jest zaokrąglona w pełnych złotych, a nie w groszach.
  const scale = money ? 100 : 1, top = ceiling(Math.max(...all.flatMap((m) => series.map((x) => (months.get(m)?.[x.key] ?? 0) / scale)))) * scale;
  const axis = (v: number) => (money ? zloty(v) : String(v));
  // Odczyt pod wykresem: miesiąc pod kursorem, wybrany albo ostatni w oglądanym roku.
  const inYear = [hover, picked].find((m) => m && all.includes(m) && months.has(m)) ?? all.filter((m) => months.has(m)).at(-1)!, read = months.get(inYear);
  return (
    <figure className="bars" ref={ref}>
      <figcaption><h4>Miesiące {year}</h4><Switch label="Dane na wykresie" options={METRICS.map((m) => [m.id, m.label] as const)} value={metric} onChange={setMetric} /></figcaption>
      {!webgl ? <FlatChart {...{ series, all, top, axis, months, picked, onPick }} /> : <Suspense fallback={<div className="bars-canvas" />}><BarScene
        columns={all.map((m, i) => { const row = months.get(m); return { id: m, label: SHORT[i]!, description: describe(m, series, row), values: series.map((s) => row?.[s.key] ?? null), disabled: !row }; })}
        colors={COLORS.slice(0, series.length)} top={top} picked={picked} axis={axis} valueLabels={!money} still={still} play={seen} onPick={onPick} onHover={setHover} onContextLost={() => setWebgl(false)} /></Suspense>}
      <div className="bars-read"><b>{periodName(inYear)}</b>{series.map((s, i) => <span key={s.key} data-series={i + 1}><strong><Roll>{read && read[s.key] !== null ? shown(s.key, read[s.key]) : '–'}</Roll></strong> {s.label.toLowerCase()}</span>)}</div>
    </figure>
  );
}

/** Płaska wersja dla przeglądarek bez WebGL. */
function FlatChart({ series, all, top, axis, months, picked, onPick }: ChartData & { onPick: (month: string) => void }) {
  return (
    <div className="chart">
      <div className="chart-plot">
        <div className="chart-axis" aria-hidden="true"><span>{axis(top)}</span><span>{axis(top / 2)}</span><span>0</span></div>
        <ol>{all.map((m, i) => {
          const row = months.get(m), name = periodName(m);
          return (
            <li key={m} data-edge={i < 3 ? 'start' : i > 8 ? 'end' : undefined}>
              <button type="button" disabled={!row} aria-pressed={m === picked} aria-label={describe(m, series, row)} onClick={() => onPick(m)}>
                <span className="chart-bars">{series.map((s, n) => <i key={s.key} data-series={n + 1} style={{ height: `${((row?.[s.key] ?? 0) / top) * 100}%` }} />)}</span>
                <span className="chart-month">{SHORT[i]}</span>
              </button>
              {row && <span className="chart-tip" aria-hidden="true"><b>{name}</b>{series.map((s, n) => <span key={s.key} data-series={n + 1}><strong>{shown(s.key, row[s.key])}</strong> {s.label.toLowerCase()}</span>)}</span>}
            </li>);
        })}</ol>
      </div>
    </div>
  );
}

function MonthTable({ rows }: { rows: PeriodSummary[] }) {
  return (
    <details className="stat-table">
      <summary>Pokaż liczby w tabeli</summary>
      <div tabIndex={0} role="region" aria-label="Liczby miesiąc po miesiącu">
        <table>
          <thead><tr><th scope="col">Miesiąc</th>{KEYS.map((k) => <th key={k} scope="col">{LABELS[k]}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.period}><th scope="row">{periodName(r.period)}</th>{KEYS.map((k) => <td key={k}>{r[k] === null ? '–' : shown(k, r[k])}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}

function Ranking({ title, rows, empty }: { title: string; rows: Rank[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count)), [ref, seen] = useSeen<HTMLElement>();
  return (
    <section className="ranking" ref={ref}>
      <h4>{title}</h4>
      {rows.some((r) => r.count) ? <ul>{rows.map((r) => <li key={r.key}><span>{r.key}</span><b><Roll>{r.count}</Roll></b><i aria-hidden="true"><i style={{ '--w': seen ? r.count / max : 0 } as CSSProperties} /></i></li>)}</ul> : <p className="muted">{empty}</p>}
    </section>
  );
}

/** Udział jako szklany pierścień. */
function Ring({ label, part, all, empty }: { label: string; part: number; all: number; empty: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>(), value = all ? part / all : 0;
  return (
    <div className="ring" ref={ref}>
      <dt>{label}</dt>
      <dd>
        <svg viewBox="0 0 120 120" aria-hidden="true" style={{ '--v': seen ? value : 0 } as CSSProperties}>
          <circle className="ring-track" cx="60" cy="60" r="48" /><circle className="ring-inner" cx="60" cy="60" r="48" />
          {value > 0 && <><circle className="ring-value" cx="60" cy="60" r="48" pathLength="100" /><circle className="ring-shine" cx="60" cy="60" r="50.500" pathLength="100" /></>}
        </svg>
        <strong><Roll>{all ? `${Math.round(value * 100)}%` : '–'}</Roll></strong>
        <span>{all ? `${part} z ${all}` : empty}</span>
      </dd>
    </div>
  );
}

function More({ s }: { s: Summary }) {
  return (<>
    <dl className="stats">
      <Tile label="Wartość zrealizowanych kosztorysów" value={s.estimatesDone ? zloty(s.estimatesValue) : '–'}><span>{s.estimatesDone ? plural(s.estimatesDone, 'kosztorys', 'kosztorysy', 'kosztorysów') : 'Brak zrealizowanych'}</span></Tile>
      <Tile label="Klienci z wykonanym serwisem" value={s.served} />
      <Tile label="Zapisy osób bez konta" value={s.guests} />
      <Tile label="Wpisy w historii rowerów" value={s.entries} />
    </dl>
    <dl className="rings">
      <Ring label="Zaakceptowane kosztorysy" part={s.estimatesAccepted} all={s.estimatesDecided} empty="Brak decyzji" />
      <Ring label="Powracający klienci" part={s.returning} all={s.served} empty="Brak serwisów" />
      <Ring label="Zapisy zrobione w aplikacji" part={s.byClient} all={s.bookings} empty="Brak zapisów" />
      <Ring label="Odwołane zapisy" part={s.cancelled} all={s.bookings} empty="Brak zapisów" />
    </dl>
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
    <section className="card liquid" aria-labelledby="stats-now">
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
      <YearChart {...chart} />
      <MonthTable rows={stats.months.filter((x) => x.period.startsWith(chart.year))} />
    </Period>
    <section className="card liquid" aria-labelledby="stats-more">
      <div className="card-head">
        <h3 id="stats-more">Więcej liczb: {scope === 'total' ? 'od początku' : periodName((picked as PeriodSummary).period)}</h3>
        <Switch label="Okres" options={SCOPES} value={scope} onChange={setScope} />
      </div>
      <More s={picked} />
    </section>
    <section className="card liquid" aria-labelledby="stats-bikes">
      <h3 id="stats-bikes">Rowery klientów</h3>
      <div className="rankings">
        <Ranking title="Rodzaje" rows={stats.bikeTypes.map((r) => ({ ...r, key: BICYCLE_TYPE_LABELS[r.key as BicycleType] ?? r.key }))} empty="Nie ma jeszcze rowerów." />
        <Ranking title="Marki" rows={stats.brands} empty="Nie ma jeszcze rowerów." />
      </div>
    </section>
    <details className="card liquid stat-help">
      <summary>Jak to liczymy</summary>
      <dl className="facts">
        <div><dt>Zarejestrowane serwisy</dt><dd>Zapisy dodane do kalendarza w tym okresie, także na późniejszy termin i później odwołane, oraz rowery przyjęte bez zapisu.</dd></div>
        <div><dt>Wykonane serwisy</dt><dd>Karty serwisowe oznaczone jako gotowe do odbioru lub wydane. Liczy się dzień zakończenia naprawy.</dd></div>
        <div><dt>Suma kosztorysów</dt><dd>Wszystkie kosztorysy utworzone w tym okresie, także szkice i odrzucone. Osobno podajemy kwotę tych, które klienci zaakceptowali.</dd></div>
        <div><dt>Wartość wykonanych serwisów</dt><dd>Kwota z kosztorysu naprawy. Gdy go nie ma, liczą się ceny usług z wizyty, a potem koszty wpisów z karty. Serwis bez żadnej ceny nie powiększa sumy. To wycena, a nie potwierdzona wpłata.</dd></div>
        <div><dt>Nowe konta klientów</dt><dd>Konto powstaje razem z pierwszym rowerem klienta. Pracownicy nie są liczeni.{stats.undated > 0 && ` Bez daty założenia: ${stats.undated}. Są w sumach, ale w żadnym miesiącu.`}</dd></div>
        <div><dt>Wejścia klientów</dt><dd>Otwarcie aplikacji przez zalogowanego klienta, najwyżej raz na pół godziny. Wejść sprzed włączenia pomiaru nie da się odtworzyć.</dd></div>
      </dl>
    </details>
  </>);
}

/** Odblask na szkle podąża za kursorem, a kafel lekko się do niego przechyla. */
function light(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return;
  for (const el of [(e.target as Element).closest<HTMLElement>('.liquid'), (e.target as Element).closest<HTMLElement>('.stat')]) if (el) {
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
    el.style.setProperty('--rx', `${(0.5 - y) * 9}deg`); el.style.setProperty('--ry', `${(x - 0.5) * 9}deg`);
  }
}

export function StatsPage() {
  const { repository, version } = useApp();
  const stats = useQuery('stats', () => repository.getStats(), version);
  return (<>
    <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
    <div className="page" onPointerMove={light}><div className="page-inner wide">
      <div className="page-head"><div><h2>Pulpit</h2><p className="muted">Najważniejsze liczby serwisu w miesiącu, w roku i od początku.</p></div></div>
      <QueryView query={stats} lines={8}>{(s) => <Dashboard stats={s} />}</QueryView>
    </div></div>
  </>);
}
