import { useState } from 'react';
import { useQuery } from '../../data/query';
import { EMPLOYEES, employeeName, MARK_LABELS, takesPlace, type DayMark, type MarkKind } from '../../domain/workshop';
import { formatDate, localToday } from '../../ui/format';
import { Field, Modal } from '../../ui/primitives';
import { useApp, useSave } from '../context';

export const markLabel = (m: DayMark) => (m.kind === 'LEAVE' ? `Urlop: ${employeeName(m.employee)}` : MARK_LABELS[m.kind]);
const period = (m: DayMark) => (m.fromDay === m.toDay ? formatDate(m.fromDay) : `${formatDate(m.fromDay)} – ${formatDate(m.toDay)}`);

export function MarkButton({ mark: m, onOpen }: { mark: DayMark; onOpen: () => void }) {
  return <button type="button" className="mark" data-kind={m.kind} data-employee={m.employee ?? undefined} onClick={onOpen}><strong>{markLabel(m)}</strong>{m.note && <span>{m.note}</span>}</button>;
}

/** Kolory są opisane słowami, bo sam kolor nie wystarcza. */
export function MarkLegend() {
  return <ul className="mark-legend">{EMPLOYEES.map((e) => <li key={e.id}><i data-employee={e.id} />Urlop: {e.name}</li>)}<li><i data-kind="CLOSED" />Święto, dzień wolny lub blokada</li></ul>;
}

export function MarkDialog({ mark: m, onClose }: { mark: DayMark; onClose: () => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  return (
    <Modal label={markLabel(m)} className="dialog" onClose={onClose}><div className="dialog-body stack">
      <div><h2>{markLabel(m)}</h2><p className="muted">{period(m)}</p></div>
      {m.note && <p className="prewrap">{m.note}</p>}
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="button" className="button button-primary" disabled={busy} onClick={() => void save(() => repository.removeDayMark(m.id), 'Usunięte z kalendarza.').then((r) => { if (r) onClose(); })}>Usuń z kalendarza</button><button type="button" className="button" onClick={onClose}>Zamknij</button></div>
    </div></Modal>
  );
}

const KINDS: [Exclude<MarkKind, 'OPEN'>, string][] = [['LEAVE', 'Urlop'], ['DAY_OFF', 'Dzień wolny'], ['BLOCKED', 'Blokada']];
export function MarkForm({ day, onClose }: { day: string; onClose: (day?: string) => void }) {
  const { repository, version } = useApp();
  const { busy, errors, save } = useSave();
  const [kind, setKind] = useState<Exclude<MarkKind, 'OPEN'>>('LEAVE');
  const [employee, setEmployee] = useState<string>('');
  const [fromDay, setFrom] = useState(day), [toDay, setTo] = useState(day);
  const [note, setNote] = useState('');
  const to = toDay || fromDay, valid = Boolean(fromDay) && to >= fromDay;
  const visits = useQuery(kind !== 'LEAVE' && valid ? `marks-visits/${fromDay}/${to}` : null, () => repository.listAppointments(fromDay, to), version);
  const booked = visits.data?.filter(takesPlace).length ?? 0;
  return (
    <Modal label="Urlop lub dzień wolny" className="dialog" onClose={() => onClose()}>
      <form className="form dialog-body" noValidate onSubmit={(e) => { e.preventDefault(); void save(() => repository.saveDayMark({ kind, employee: kind === 'LEAVE' ? employee || null : null, fromDay, toDay: to, note }), 'Zapisane w kalendarzu.').then((r) => { if (r) onClose(r.fromDay); }); }}>
        <h2>Urlop lub dzień wolny</h2>
        <div className="segmented" role="group" aria-label="Rodzaj">{KINDS.map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}</div>
        <p className="hint">{kind === 'LEAVE' ? 'Urlop jednej osoby nie zamyka serwisu. Nadal możesz zapisywać rowery.' : 'Serwis będzie zamknięty. Ani Ty, ani klienci nie zapiszą wizyty na te dni.'}</p>
        {kind === 'LEAVE' && <Field label="Pracownik" error={errors.employee}>{(p) => <select {...p} value={employee} onChange={(e) => setEmployee(e.target.value)}><option value="">Wybierz osobę</option>{EMPLOYEES.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>}</Field>}
        <div className="grid-2">
          <Field label="Od" error={errors.fromDay && 'Wybierz dzień'}>{(p) => <input {...p} type="date" value={fromDay} onChange={(e) => { setFrom(e.target.value); if (toDay < e.target.value) setTo(e.target.value); }} />}</Field>
          <Field label="Do" error={errors.toDay}>{(p) => <input {...p} type="date" min={fromDay || localToday()} value={toDay} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>
        <Field label="Opis (niewymagany)" error={errors.note}>{(p) => <input {...p} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {booked > 0 && <p className="note">Zapisane już wizyty na te dni: {booked}. Zostaną w kalendarzu, więc przesuń je albo odwołaj.</p>}
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz'}</button><button type="button" className="button" onClick={() => onClose()}>Anuluj</button></div>
      </form>
    </Modal>
  );
}
