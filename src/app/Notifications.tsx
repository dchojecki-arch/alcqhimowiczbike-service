import { useState } from 'react';
import type { Notification } from '../domain/shop';
import { formatDate } from '../ui/format';
import { Icon } from '../ui/Icon';
import { EmptyNote, Modal } from '../ui/primitives';
import { useShell } from './context';

export function Bell({ list }: { list: Notification[] }) {
  const { repository, open, refresh } = useShell();
  /** Lista z chwili otwarcia, żeby oznaczenie „nowe” nie znikło podczas czytania. */
  const [shown, setShown] = useState<Notification[] | null>(null);
  const unread = list.filter((n) => !n.readAt).length;
  function show() { setShown(list); if (unread) void repository.markNotificationsRead().then(refresh, () => undefined); }
  return (
    <>
      <button type="button" className="icon-button bell" aria-label={unread ? `Powiadomienia, nowe: ${unread}` : 'Powiadomienia'} onClick={show}><Icon name="bell" />{unread > 0 && <span className="badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}</button>
      {shown && <Modal label="Powiadomienia" className="book" onClose={() => setShown(null)}>
        <header className="panel-head"><div className="panel-title"><h2>Powiadomienia</h2></div><button type="button" className="icon-button" aria-label="Zamknij powiadomienia" onClick={() => setShown(null)}><Icon name="close" /></button></header>
        <div className="panel-scroll">
          {shown.length ? <ul className="notices">{shown.map((n) => (
            <li key={n.id} data-new={!n.readAt || undefined}><button type="button" onClick={() => { setShown(null); open(n.view, { bicycleId: n.bicycleId ?? undefined }); }}>
              <span className="notice-title">{n.title}{!n.readAt && <small>Nowe</small>}</span><span className="muted">{n.body}</span><time className="muted" dateTime={n.createdAt}>{formatDate(n.createdAt)}</time>
            </button></li>
          ))}</ul> : <EmptyNote title="Brak powiadomień">Tu pojawią się kosztorysy, przeglądy i wiadomości.</EmptyNote>}
        </div>
      </Modal>}
    </>
  );
}
