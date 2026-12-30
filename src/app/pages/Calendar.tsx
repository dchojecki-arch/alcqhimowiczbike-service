import { useMemo, useState } from 'react';
import { useQuery } from '../../data/query';
import {
  addDays, APPOINTMENT_LABELS, CARD_LABELS, closure, covers, isUpcoming, takesPlace, weekday, WEEKDAYS,
  type AppointmentView, type BookingDay, type DayMark, type ServiceCardView,
} from '../../domain/workshop';
import { findChoice, type Choice } from '../../domain/shop';
import { formatDate, formatDay, formatLongDay, formatMoney, formatMonth, formatPrice, parseMoney, localToday, plural } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, Modal, QueryView } from '../../ui/primitives';
import { useApp, useSave } from '../context';
import { MarkButton, MarkDialog, MarkForm, markLabel, MarkLegend } from './DayMarks';
import { ServiceSelect } from './ServiceSelect';
import { VisitPlan } from './VisitPlan';
import { BikeSelect, Phone, ReceiveForm, Workshop } from './Cards';

export function CalendarPage() { return useApp().can('workshop:manage') ? <Planner /> : <MyVisits />; }

const TONE = { REQUESTED: 'wait', CONFIRMED: 'good', ARRIVED: 'good', CANCELLED: 'muted' } as const;
const FAR = 400;
const monthEnd = (first: string) => addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1);

/* ---- Serwisant: plan tygodnia ---- */

type Open = { kind: 'mark'; mark: DayMark } | { kind: 'new-mark' } | { kind: 'visit'; visit: AppointmentView } | { kind: 'book'; visit: AppointmentView | null; day: string; bicycleId: string } | null;

function Planner() {
  const { repository, overview, version, intent } = useApp();
  const today = localToday();
  const [tab, setTab] = useState<'week' | 'month' | 'cards'>(intent === 'cards' ? 'cards' : 'week');
  const thisMonday = addDays(today, -weekday(today));
  const [monday, setMonday] = useState(thisMonday);
  /** Dzień wybrany w widoku miesiąca. */
  const [picked, setPicked] = useState(today);
  const [open, setOpen] = useState<Open>(() => (intent === 'book' ? { kind: 'book', visit: null, day: '', bicycleId: overview.bicycle.id } : null));
  const [receive, setReceive] = useState<{ bicycleId: string; visit: AppointmentView | null } | null>(() => (intent === 'receive' ? { bicycleId: overview.bicycle.id, visit: null } : null));
  const sunday = addDays(monday, 6);
  const first = `${picked.slice(0, 7)}-01`, last = monthEnd(first);
  const [from, to] = tab === 'month' ? [first, last] : [monday, sunday];
  const visits = useQuery(`visits/${from}/${to}`, () => repository.listAppointments(from, to), version);
  const marks = useQuery(`marks/${from}/${to}`, () => repository.listDayMarks(from, to), version);
  const shut = (d: string) => (settings.data ? closure(settings.data.booking, d, marks.data ?? []) : null), marksOn = (d: string) => marks.data?.filter((m) => covers(m, d)) ?? [];
  const { busy, save } = useSave();
  const openDay = (d: string) => void save(() => repository.saveDayMark({ kind: 'OPEN', employee: null, fromDay: d, toDay: d, note: '' }), 'Dzień jest otwarty. Możesz zapisywać rowery.');
  const upcoming = useQuery('upcoming', () => repository.listAppointments(today, addDays(today, FAR)), version);
  const cards = useQuery('cards', () => repository.listServiceCards(), version);
  const settings = useQuery('settings', () => repository.getSettings(), version);
  const requests = upcoming.data?.filter((a) => a.status === 'REQUESTED') ?? [];
  const inside = cards.data?.filter((c) => c.status !== 'RELEASED') ?? [];
  const startReceive = (visit: AppointmentView | null) => { setOpen(null); setReceive({ bicycleId: visit?.bicycleId ?? '', visit }); };
  const showDay = (d: string) => { setPicked(d); setMonday(addDays(d, -weekday(d))); };
  const day = (rows: AppointmentView[], d: string, key: string) => (
    <Day key={key} day={d} today={today} visits={rows.filter((a) => a.day === d && takesPlace(a))} pickups={inside.filter((c) => c.promisedOn === d)} closed={shut(d)} marks={marksOn(d)} busy={busy} onMark={(mark) => setOpen({ kind: 'mark', mark })} onOpenDay={() => openDay(d)} limit={settings.data?.booking.dailyLimit ?? null}
      onVisit={(visit) => setOpen({ kind: 'visit', visit })} onAdd={() => setOpen({ kind: 'book', visit: null, day: d, bicycleId: '' })} onPickup={() => setTab('cards')} />
  );
  return (
    <div className="page"><div className="page-inner wide">
      <header className="page-head"><div><h2>Kalendarz serwisu</h2></div>
        {!receive && <div className="row wrap"><button type="button" className="button" onClick={() => startReceive(null)}><Icon name="wrench" />Przyjmij rower</button><button type="button" className="button" onClick={() => setOpen({ kind: 'new-mark' })}><Icon name="calendar" />Urlop lub dzień wolny</button><button type="button" className="button button-primary" onClick={() => setOpen({ kind: 'book', visit: null, day: '', bicycleId: '' })}><Icon name="plus" />Zapisz klienta</button></div>}
      </header>
      {receive ? <ReceiveForm key={receive.visit?.id ?? receive.bicycleId} bicycleId={receive.bicycleId} visit={receive.visit} onClose={(done) => { setReceive(null); if (done) setTab('cards'); }} /> : <>
      <div className="segmented" role="group" aria-label="Widok kalendarza">
        <button type="button" aria-pressed={tab === 'week'} onClick={() => setTab('week')}>Tydzień</button>
        <button type="button" aria-pressed={tab === 'month'} onClick={() => setTab('month')}>Miesiąc</button>
        <button type="button" aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>W serwisie{inside.length > 0 && <span className="count">{inside.length}</span>}</button>
      </div>
      {tab === 'cards' ? <Workshop cards={cards} /> : <>
        {requests.length > 0 && <section className="card glass" aria-label="Prośby o termin"><h3>{plural(requests.length, 'prośba', 'prośby', 'próśb')} o termin</h3><ul className="visits">{requests.map((a) => <Request key={a.id} visit={a} onOpen={() => setOpen({ kind: 'visit', visit: a })} />)}</ul></section>}
        {tab === 'week' ? <section className="stack-tight" aria-label="Plan tygodnia">
          <div className="week-nav"><button type="button" className="icon-button" aria-label="Poprzedni tydzień" onClick={() => setMonday((m) => addDays(m, -7))}><Icon name="back" /></button><h3 aria-live="polite">{formatDate(monday)} – {formatDate(sunday)}</h3><button type="button" className="icon-button" aria-label="Następny tydzień" onClick={() => setMonday((m) => addDays(m, 7))}><Icon name="next" /></button>
            {monday !== thisMonday && <button type="button" className="button" onClick={() => setMonday(thisMonday)}>Dziś</button>}</div>
          <QueryView query={visits} lines={6}>{(rows) => <ol className="week">{WEEKDAYS.map((name, n) => day(rows, addDays(monday, n), name))}</ol>}</QueryView>
        </section> : <section className="stack-tight" aria-label="Plan miesiąca">
          <div className="week-nav"><button type="button" className="icon-button" aria-label="Poprzedni miesiąc" onClick={() => showDay(`${addDays(first, -1).slice(0, 7)}-01`)}><Icon name="back" /></button><h3 aria-live="polite">{formatMonth(first)}</h3><button type="button" className="icon-button" aria-label="Następny miesiąc" onClick={() => showDay(addDays(last, 1))}><Icon name="next" /></button>
            {picked.slice(0, 7) !== today.slice(0, 7) && <button type="button" className="button" onClick={() => showDay(today)}>Dziś</button>}</div>
          <QueryView query={visits} lines={6}>{(rows) => <>
            <div className="month-plan">{WEEKDAYS.map((n) => <span key={n} className="muted" aria-hidden="true">{n.slice(0, 2)}</span>)}
              {Array.from({ length: Number(last.slice(8)) }, (_, n) => { const d = addDays(first, n); return <MonthDay key={d} day={d} today={today} picked={d === picked} column={n === 0 ? weekday(d) + 1 : undefined} visits={rows.filter((a) => a.day === d && takesPlace(a))} closed={shut(d)} marks={marksOn(d)} onPick={() => setPicked(d)} />; })}</div>
            <ol className="week picked-day">{day(rows, picked, picked)}</ol>
          </>}</QueryView>
        </section>}
        <MarkLegend />
        <section className="card glass" aria-label="Nadchodzące serwisy"><h3>Nadchodzące serwisy w tym tygodniu</h3>
          <QueryView query={upcoming} lines={3}>{(rows) => { const list = rows.filter((a) => a.day <= addDays(thisMonday, 6) && isUpcoming(a, today)); return list.length
            ? <ul className="visits">{list.map((a) => <li key={a.id}><div><p className="item-name">{a.day === today ? 'Dziś' : formatDay(a.day)}, {a.hour}</p><p>{a.customerName}, {a.bikeLabel}</p><p className="muted">{a.service}{a.status === 'REQUESTED' && '. Czeka na potwierdzenie'}</p></div><div className="row wrap">{a.customerPhone && <Phone value={a.customerPhone} />}<button type="button" className="button" aria-label={`Otwórz wizytę: ${a.customerName}, ${formatDay(a.day)}, ${a.hour}`} onClick={() => setOpen({ kind: 'visit', visit: a })}>Otwórz</button></div></li>)}</ul>
            : <p className="muted">Do końca tygodnia nie ma już zapisanych serwisów.</p>; }}</QueryView>
        </section>
      </>}
      </>}
      {open?.kind === 'mark' && <MarkDialog mark={open.mark} onClose={() => setOpen(null)} />}
      {open?.kind === 'new-mark' && <MarkForm day={tab === 'month' ? picked : ''} onClose={(d) => { setOpen(null); if (d) showDay(d); }} />}
      {open?.kind === 'visit' && <Visit visit={open.visit} onClose={() => setOpen(null)} onMove={(visit) => setOpen({ kind: 'book', visit, day: visit.day, bicycleId: visit.bicycleId ?? '' })} onReceive={startReceive} />}
      {open?.kind === 'book' && <Booking {...open} onClose={(day) => { setOpen(null); if (day) showDay(day); }} />}
    </div></div>
  );
}

type Closure = ReturnType<typeof closure>;
/** Na telefonie dzień pokazuje tylko liczbę wizyt, a szczegóły są pod siatką. */
function MonthDay({ day, today, picked, column, visits, closed, marks, onPick }: { day: string; today: string; picked: boolean; column?: number; visits: AppointmentView[]; closed: Closure; marks: DayMark[]; onPick: () => void }) {
  return (
    <button type="button" className="month-day" style={column ? { gridColumnStart: column } : undefined} data-today={day === today || undefined} data-closed={closed ? (closed.locked ? 'locked' : 'usual') : undefined} aria-pressed={picked} onClick={onPick}>
      <span className="sr-only">{`${formatLongDay(day)}${visits.length ? `, ${plural(visits.length, 'wizyta', 'wizyty', 'wizyt')}` : ''}${closed ? `, ${closed.reason}` : ''}${marks.filter((m) => m.kind === 'LEAVE').map((m) => `, ${markLabel(m)}`).join('')}`}</span>
      <strong aria-hidden="true">{Number(day.slice(8))}</strong>
      {closed?.locked && <span className="month-closed" aria-hidden="true">{closed.reason}</span>}
      {marks.filter((m) => m.kind === 'LEAVE').map((m) => <span key={m.id} className="month-leave" aria-hidden="true" data-employee={m.employee}>{markLabel(m)}</span>)}
      {visits.length > 0 && <span className="month-count" aria-hidden="true">{visits.length}</span>}
      {visits.slice(0, 3).map((a) => <span key={a.id} className="month-visit" aria-hidden="true" data-status={a.status}>{a.hour} {a.customerName}</span>)}
      {visits.length > 3 && <span className="month-visit more" aria-hidden="true">i jeszcze {visits.length - 3}</span>}
    </button>
  );
}

function Day({ day, today, visits, pickups, closed, marks, busy, limit, onVisit, onAdd, onPickup, onMark, onOpenDay }: { day: string; today: string; visits: AppointmentView[]; pickups: ServiceCardView[]; closed: Closure; marks: DayMark[]; busy: boolean; onMark: (m: DayMark) => void; onOpenDay: () => void; limit: number | null; onVisit: (a: AppointmentView) => void; onAdd: () => void; onPickup: () => void }) {
  const empty = !visits.length && !pickups.length && !marks.length && !closed?.locked;
  return (
    <li className="day" data-today={day === today || undefined} data-closed={closed ? (closed.locked ? 'locked' : 'usual') : undefined} data-empty={empty || undefined} aria-label={formatLongDay(day)}>
      <header><h4>{formatDay(day)}{day === today && <small> Dziś</small>}</h4>{closed ? <small>{closed.reason}</small> : limit !== null && <small className={visits.length >= limit ? 'overdue' : undefined}>{visits.length} z {limit}</small>}</header>
      {marks.map((m) => <MarkButton key={m.id} mark={m} onOpen={() => onMark(m)} />)}
      {visits.map((a) => <button key={a.id} type="button" className="visit" data-status={a.status} onClick={() => onVisit(a)}><strong>{a.hour}</strong><span className="item-name">{a.bikeLabel}</span><span>{a.customerName}</span><span className="muted">{a.service}</span>{a.status !== 'CONFIRMED' && <small>{APPOINTMENT_LABELS[a.status]}</small>}</button>)}
      {pickups.map((c) => <button key={c.id} type="button" className="visit pickup" onClick={onPickup}><strong>Odbiór</strong><span className="item-name">{c.bikeLabel}</span><small>{CARD_LABELS[c.status]}</small></button>)}
      {day >= today && closed?.locked && closed.canOpen && <button type="button" className="day-add" disabled={busy} onClick={onOpenDay}><span>Otwórz ten dzień<span className="sr-only">, {formatLongDay(day)}</span></span></button>}
      {day >= today && !closed?.locked && <button type="button" className="day-add" aria-label={`Zapisz klienta, ${formatLongDay(day)}`} onClick={onAdd}><Icon name="plus" size={16} /></button>}
    </li>
  );
}

/** Potwierdzenie to zapis tego samego terminu przez serwisanta. */
const confirmInput = (a: AppointmentView) => ({ id: a.id, bicycleId: a.bicycleId, guest: a.guest, service: a.service, note: a.note, day: a.day, hour: a.hour });

function Request({ visit: a, onOpen }: { visit: AppointmentView; onOpen: () => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  return (
    <li><div><p className="item-name">{formatDay(a.day)}, {a.hour}</p><p>{a.bikeLabel}, {a.customerName}</p><p className="muted">{a.service}{a.note ? `. ${a.note}` : ''}</p>{errors.form && <p className="field-error" role="alert">{errors.form}</p>}</div>
      <div className="row wrap"><button type="button" className="button button-primary" disabled={busy} onClick={() => void save(() => repository.saveAppointment(confirmInput(a)), 'Termin potwierdzony. Klient dostał powiadomienie.')}><Icon name="check" />Potwierdź</button><button type="button" className="button" onClick={onOpen}>Szczegóły</button></div></li>
  );
}

function Visit({ visit, onClose, onMove, onReceive }: { visit: AppointmentView; onClose: () => void; onMove: (a: AppointmentView) => void; onReceive: (a: AppointmentView) => void }) {
  const [a, setVisit] = useState(visit);
  const [planning, setPlanning] = useState(false);
  const { repository, open } = useApp();
  const { busy, errors, save } = useSave();
  const [cancel, setCancel] = useState(false);
  const live = a.status === 'REQUESTED' || a.status === 'CONFIRMED', past = a.day < localToday();
  return (
    <Modal label="Wizyta" className="dialog" onClose={onClose}><div className="dialog-body stack">
      <div className="card-head"><div><h2>{a.bikeLabel}</h2><p className="muted">{formatLongDay(a.day)}, {a.hour}</p></div><span className="tag" data-tone={TONE[a.status]}>{APPOINTMENT_LABELS[a.status]}</span></div>
      <dl className="facts"><div><dt>Klient</dt><dd>{a.customerName}{a.guest && <small className="muted"> (bez konta)</small>}</dd></div><div><dt>Telefon</dt><dd><Phone value={a.customerPhone} /></dd></div><div><dt>Usługa</dt><dd>{a.service}</dd></div>{a.note && <div><dt>Uwagi</dt><dd className="prewrap">{a.note}</dd></div>}</dl>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      {!cancel && <VisitPlan visit={a} onChange={setVisit} onEditing={setPlanning} />}
      {planning ? null : cancel ? <CancelForm visit={a} onBack={() => setCancel(false)} onDone={onClose} /> : <div className="row wrap">
        {a.status === 'REQUESTED' && !past && <button type="button" className="button button-primary" disabled={busy} onClick={() => void save(() => repository.saveAppointment(confirmInput(a)), 'Termin potwierdzony. Klient dostał powiadomienie.').then((r) => { if (r) onClose(); })}><Icon name="check" />Potwierdź</button>}
        {live && <button type="button" className={`button${a.status === 'CONFIRMED' ? ' button-primary' : ''}`} onClick={() => onReceive(a)}><Icon name="wrench" />Przyjmij rower</button>}
        {live && <button type="button" className="button" onClick={() => onMove(a)}><Icon name="edit" />Zmień termin</button>}
        {live && <button type="button" className="button" onClick={() => setCancel(true)}>Odwołaj</button>}
        {a.bicycleId && <button type="button" className="button" onClick={() => open('clients', { bicycleId: a.bicycleId! })}><Icon name="user" />Klient</button>}
        <button type="button" className="button" onClick={onClose}>Zamknij</button>
      </div>}
    </div></Modal>
  );
}

function CancelForm({ visit: a, onBack, onDone }: { visit: AppointmentView; onBack: () => void; onDone: () => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [reason, setReason] = useState('');
  return (
    <form className="form" noValidate aria-label="Odwołanie wizyty" onSubmit={(e) => { e.preventDefault(); void save(() => repository.cancelAppointment({ id: a.id, reason }), 'Wizyta odwołana.').then((r) => { if (r) onDone(); }); }}>
      <Field label="Powód (niewymagany)" error={errors.reason} hint={a.guest ? 'Zobaczy go tylko serwis. Ta osoba nie dostaje powiadomień.' : 'Druga strona zobaczy go w powiadomieniu.'}>{(p) => <input {...p} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Odwoływanie' : 'Odwołaj wizytę'}</button><button type="button" className="button" onClick={onBack}>Wróć</button></div>
    </form>
  );
}

function Booking({ visit, day: firstDay, bicycleId: firstBike, onClose }: { visit: AppointmentView | null; day: string; bicycleId: string; onClose: (day?: string) => void }) {
  const { repository, version } = useApp();
  const { busy, errors, save } = useSave();
  const settings = useQuery('settings', () => repository.getSettings());
  const [bicycleId, setBike] = useState(firstBike);
  // Telefon od nowej osoby jest najczęstszy, więc formularz zaczyna się od szybkiego zapisu.
  const [quick, setQuick] = useState(visit ? Boolean(visit.guest) : !firstBike);
  const [guest, setGuest] = useState({ name: visit?.guest?.name ?? '', phone: visit?.guest?.phone ?? '', bike: visit?.guest?.bike ?? '' });
  const [service, setService] = useState(visit?.service ?? '');
  const [note, setNote] = useState(visit?.note ?? '');
  const [extra, setExtra] = useState<string[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [staffNote, setStaffNote] = useState(visit?.staffNote ?? '');
  const [day, setDay] = useState(firstDay);
  const [hour, setHour] = useState(visit?.hour ?? '');
  const taken = useQuery(day && `day/${day}`, () => repository.listAppointments(day, day), version);
  const booking = settings.data?.booking;
  const count = taken.data?.filter((a) => takesPlace(a) && a.id !== visit?.id).length;
  const marks = useQuery(day && `marks/${day}/${day}`, () => repository.listDayMarks(day, day), version);
  const closed = day && booking ? closure(booking, day, marks.data ?? []) : null, away = marks.data?.filter((m) => m.kind === 'LEAVE').map((m) => ` ${markLabel(m)}.`).join('') ?? '';
  const hint = !day || !booking || count === undefined ? undefined : closed ? `${closed.reason}. ${closed.locked ? 'Dzień jest zamknięty dla zapisów.' : 'Możesz mimo to zapisać klienta.'}${away}` : `Zapisane rowery: ${count} z ${booking.dailyLimit}.${count >= booking.dailyLimit ? ' Limit dnia jest już pełny.' : ''}${away}`;
  const person = quick ? { bicycleId: null, guest: { ...guest, phone: guest.phone.trim() || null } } : { bicycleId, guest: null };
  const done = quick ? (visit ? 'Termin zapisany.' : 'Wizyta zapisana w kalendarzu.') : visit ? 'Termin zapisany. Klient dostał powiadomienie.' : 'Klient zapisany i powiadomiony.';
  const guestField = (k: keyof typeof guest, label: string, type = 'text') => <Field label={label} error={errors[`guest.${k}`]}>{(p) => <input {...p} type={type} autoComplete="off" value={guest[k]} onChange={(e) => setGuest((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  // Kwotę usługi bez ceny albo z widełkami serwisant wpisuje ręcznie. Pusta liczy się jako „od”.
  const picks = [service, ...extra].filter(Boolean).map((name) => (settings.data && findChoice(settings.data, name)) ?? { name, price: null, priceTo: null });
  const byHand = (c: Choice) => c.price === null || c.priceTo !== null;
  const typed = (c: Choice) => amounts[c.name] ?? (c.price === null ? '' : String(c.price / 100).replace('.', ','));
  const costs = picks.map((c) => (!byHand(c) ? c.price : typed(c).trim() ? parseMoney(typed(c)) ?? null : null));
  const wrong = (n: number) => costs[n] === null && typed(picks[n]!).trim() !== '';
  const sum = costs.reduce<number>((t, c) => t + (c ?? 0), 0), open = costs.some((c) => c === null);
  const title = visit ? 'Zmiana terminu' : 'Zapis na serwis';
  return (
    <Modal label={title} className="dialog" onClose={() => onClose()}>
      <form className="form dialog-body" noValidate onSubmit={(e) => { e.preventDefault(); if (!visit && picks.some((_, n) => wrong(n))) return; void save(() => repository.saveAppointment({ id: visit?.id ?? null, ...person, service, note, day, hour, staffNote, ...(visit ? {} : { steps: picks.map((c, n) => ({ id: null, text: c.name, price: costs[n] ?? null })) }) }), done).then((r) => { if (r) onClose(r.day); }); }}>
        <h2>{title}</h2>
        {!visit && <div className="segmented" role="group" aria-label="Kogo zapisujesz"><button type="button" aria-pressed={quick} onClick={() => setQuick(true)}>Bez konta</button><button type="button" aria-pressed={!quick} onClick={() => setQuick(false)}>Klient z bazy</button></div>}
        {quick ? <>
          <div className="grid-2">{guestField('name', 'Imię lub nazwisko')}{guestField('phone', 'Telefon (niewymagany)', 'tel')}</div>
          {guestField('bike', 'Rower (niewymagany)')}
        </> : visit ? <p>{visit.bikeLabel}, {visit.customerName}</p> : <BikeSelect value={bicycleId} onChange={setBike} error={errors.bicycleId && 'Wybierz rower'} />}
        <ServiceSelect settings={settings.data} label="Usługa" value={service} onChange={setService} error={errors.service} />
        {!visit && service && <>
          {extra.length > 0 && <ul className="items">{extra.map((name, n) => <li key={n}><div><p className="item-name">{name}</p></div><button type="button" className="icon-button" aria-label={`Usuń usługę ${name}`} onClick={() => setExtra((l) => l.filter((_, i) => i !== n))}><Icon name="close" size={16} /></button></li>)}</ul>}
          <ServiceSelect settings={settings.data} label="Dodaj kolejną usługę (niewymagane)" value="" onChange={(name) => { if (name) setExtra((l) => [...l, name]); }} />
          {picks.map((c, n) => (byHand(c) && picks.findIndex((x) => x.name === c.name) === n ? <Field key={c.name} label={`Cena: ${c.name} (zł)`} error={wrong(n) ? 'Wpisz kwotę, na przykład 120' : undefined} hint={c.priceTo !== null ? `Cennik: ${formatPrice(c)}` : 'Możesz wpisać ją też później, w krokach wizyty.'}>{(p) => <input {...p} inputMode="decimal" value={typed(c)} onChange={(e) => setAmounts((x) => ({ ...x, [c.name]: e.target.value }))} />}</Field> : null))}
          <p className="total"><span>Koszt serwisu</span><strong>{open || !sum ? `${sum ? 'od ' : ''}${sum ? formatMoney(sum) : 'do wyceny'}` : formatMoney(sum)}</strong></p>
        </>}
        <div className="grid-2">
          <Field label="Dzień" error={errors.day && (day ? errors.day : 'Wybierz dzień')} hint={hint}>{(p) => <input {...p} type="date" min={localToday()} value={day} onChange={(e) => setDay(e.target.value)} />}</Field>
          <Field label="Godzina" error={errors.hour}>{(p) => <input {...p} type="time" step={300} value={hour} onChange={(e) => setHour(e.target.value)} />}</Field>
        </div>
        <Field label="Notatka dla serwisanta (niewymagana)" error={errors.staffNote} hint="Co jest do zrobienia. Klient jej nie zobaczy.">{(p) => <textarea {...p} rows={3} value={staffNote} onChange={(e) => setStaffNote(e.target.value)} />}</Field>
        {(!quick || note) && <Field label="Uwagi widoczne dla klienta (niewymagane)" error={errors.note}>{(p) => <textarea {...p} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>}
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : visit ? 'Zapisz termin' : quick ? 'Zapisz wizytę' : 'Zapisz klienta'}</button><button type="button" className="button" onClick={() => onClose()}>Anuluj</button></div>
      </form>
    </Modal>
  );
}

/* ---- Klient: moje wizyty i zapis ---- */

function MyVisits() {
  const { repository, overview, version } = useApp();
  const today = localToday(), b = overview.bicycle;
  const visits = useQuery('my-visits', () => repository.listAppointments(addDays(today, -FAR), addDays(today, FAR)), version);
  const repairs = useQuery('repairs', () => repository.listRepairs(), version);
  const bikes = useQuery('my-bikes', () => repository.listBicycles(), version);
  const label = (id: string) => { const x = bikes.data?.find((o) => o.bicycle.id === id)?.bicycle; return x ? `${x.brand} ${x.model}` : ''; };
  const inside = repairs.data?.filter((r) => r.status !== 'RELEASED') ?? [];
  const busyBike = visits.data?.find((a) => a.bicycleId === b.id && isUpcoming(a, today)), inShop = inside.some((r) => r.bicycleId === b.id);
  return (
    <div className="page"><div className="page-inner">
      <header className="page-head"><div><h2>Kalendarz serwisu</h2></div></header>
      {inside.length > 0 && <section className="card glass" aria-label="Rowery w serwisie"><h3>Teraz w serwisie</h3><ul className="visits">{inside.map((r) => <li key={r.id}><div><p className="item-name">{label(r.bicycleId)}</p><p className="muted">Przyjęty {formatDate(r.receivedOn)}, karta {r.number}</p>{r.promisedOn && r.status !== 'READY' && <p>Planowany odbiór: {formatDate(r.promisedOn)}</p>}</div><span className="tag" data-tone={r.status === 'READY' ? 'good' : 'wait'}>{CARD_LABELS[r.status]}</span></li>)}</ul></section>}
      <QueryView query={visits}>{(rows) => { const next = rows.filter((a) => isUpcoming(a, today)); return next.length > 0 && <section className="card glass" aria-label="Umówione wizyty"><h3>Umówione wizyty</h3><ul className="visits">{next.map((a) => <MyVisit key={a.id} visit={a} />)}</ul></section>; }}</QueryView>
      {visits.data && repairs.data && (inShop ? <EmptyNote title={`${b.brand} ${b.model} jest teraz w serwisie`}>Damy znać, gdy będzie gotowy do odbioru. Aby zapisać inny rower, wybierz go na górze ekranu.</EmptyNote>
        : busyBike ? <EmptyNote title={`${b.brand} ${b.model} ma już umówioną wizytę`}>Aby wybrać inny termin, odwołaj ją i zapisz się ponownie. Inny rower wybierzesz na górze ekranu.</EmptyNote> : <BookForm key={b.id} />)}
      {visits.data && <Past rows={visits.data.filter((a) => !isUpcoming(a, today)).reverse()} />}
    </div></div>
  );
}

function MyVisit({ visit: a }: { visit: AppointmentView }) {
  const [cancel, setCancel] = useState(false);
  return (
    <li className={cancel ? 'visit-open' : undefined}><div><p className="item-name">{formatLongDay(a.day)}, {a.hour}</p><p>{a.bikeLabel}, {a.service}</p>{a.note && <p className="muted">{a.note}</p>}</div>
      {cancel ? <CancelForm visit={a} onBack={() => setCancel(false)} onDone={() => setCancel(false)} /> : <div className="row wrap"><span className="tag" data-tone={TONE[a.status]}>{APPOINTMENT_LABELS[a.status]}</span><button type="button" className="button" onClick={() => setCancel(true)}>Odwołaj</button></div>}</li>
  );
}
const Past = ({ rows }: { rows: AppointmentView[] }) => rows.length > 0 && <details className="legend-box"><summary>Wcześniejsze wizyty</summary><ul className="visits">{rows.map((a) => <li key={a.id}><div><p>{formatDate(a.day)}, {a.bikeLabel}, {a.service}</p>{a.reason && <p className="muted">{a.reason}</p>}</div><span className="tag" data-tone={TONE[a.status]}>{a.status === 'REQUESTED' ? 'Bez potwierdzenia' : APPOINTMENT_LABELS[a.status]}</span></li>)}</ul></details>;

function BookForm() {
  const { repository, overview, version } = useApp();
  const { busy, errors, save } = useSave();
  const days = useQuery('booking-days', () => repository.listBookingDays(), version);
  const settings = useQuery('settings', () => repository.getSettings());
  const [service, setService] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState('');
  const [hour, setHour] = useState('');
  const b = overview.bicycle, hours = days.data?.find((d) => d.day === day)?.hours ?? [];
  const phone = settings.data?.info.phone;
  return (
    <section className="card glass"><h3>Umów serwis: {b.brand} {b.model}</h3>
      <QueryView query={days} lines={5}>{(list) => !list.length ? <EmptyNote title="Zapisy przez aplikację są teraz niedostępne">{phone ? `Zadzwoń do serwisu: ${phone}.` : 'Zadzwoń do serwisu.'}</EmptyNote> : (
        <form className="form" noValidate aria-label="Zapis na serwis" onSubmit={(e) => { e.preventDefault(); void save(() => repository.saveAppointment({ id: null, bicycleId: b.id, service, note, day, hour }), 'Prośba wysłana. Serwis potwierdzi termin.'); }}>
          <ServiceSelect settings={settings.data} label="Usługa" value={service} onChange={setService} error={errors.service} hint="Ceny są orientacyjne. Dokładny koszt poznasz w kosztorysie." />
          <div><p className="field-label" id="book-day">Dzień oddania roweru</p><Month days={list} value={day} onChange={(d) => { setDay(d); setHour(''); }} />{errors.day && <p className="field-error">{day ? errors.day : 'Wybierz dzień'}</p>}</div>
          {day && <div role="group" aria-labelledby="book-hour"><p className="field-label" id="book-hour">Godzina, {formatLongDay(day)}</p><div className="row wrap">{hours.map((h) => <button key={h} type="button" className="chip chip-tall" aria-pressed={h === hour} onClick={() => setHour(h)}>{h}</button>)}</div>{errors.hour && <p className="field-error">{hour ? errors.hour : 'Wybierz godzinę'}</p>}</div>}
          <Field label="Co się dzieje z rowerem (niewymagane)" error={errors.note}>{(p) => <textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Wysyłanie' : 'Poproś o termin'}</button>
          <p className="hint">Termin jest pewny, gdy serwis go potwierdzi. Dostaniesz powiadomienie.</p>
        </form>
      )}</QueryView>
    </section>
  );
}

/** Siatka miesiąca: wybrać można tylko dni z wolnym miejscem. */
function Month({ days, value, onChange }: { days: BookingDay[]; value: string; onChange: (day: string) => void }) {
  const free = useMemo(() => new Map(days.map((d) => [d.day, d.free])), [days]);
  const months = useMemo(() => [...new Set(days.map((d) => d.day.slice(0, 7)))], [days]);
  const [picked, setPicked] = useState(0);
  const index = Math.min(picked, months.length - 1), month = months[index]!, first = `${month}-01`;
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  return (
    <div className="month" role="group" aria-labelledby="book-day">
      <div className="week-nav"><button type="button" className="icon-button" aria-label="Poprzedni miesiąc" disabled={index === 0} onClick={() => setPicked(index - 1)}><Icon name="back" /></button><h4 aria-live="polite">{formatMonth(first)}</h4><button type="button" className="icon-button" aria-label="Następny miesiąc" disabled={index === months.length - 1} onClick={() => setPicked(index + 1)}><Icon name="next" /></button></div>
      <div className="month-grid">{WEEKDAYS.map((n) => <span key={n} className="muted" aria-hidden="true">{n.slice(0, 2)}</span>)}
        {Array.from({ length }, (_, i) => { const d = addDays(first, i), left = free.get(d); return <button key={d} type="button" style={i === 0 ? { gridColumnStart: weekday(d) + 1 } : undefined} disabled={left === undefined} aria-pressed={d === value} aria-label={`${formatLongDay(d)}${left === undefined ? ', niedostępny' : `, ${plural(left, 'wolne miejsce', 'wolne miejsca', 'wolnych miejsc')}`}`} onClick={() => onChange(d)}>{i + 1}</button>; })}</div>
    </div>
  );
}
