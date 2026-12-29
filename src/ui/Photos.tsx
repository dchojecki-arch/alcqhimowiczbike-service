import { useRef, useState } from 'react';
import { PHOTO_CATEGORIES, PHOTO_CATEGORY_LABELS, type ComponentPhoto, type PhotoCategory } from '../domain/entities';
import { requireRegistryEntry } from '../domain/registry';
import { useQuery, toServiceError } from '../data/query';
import { useExplorerData } from './context';
import { formatDate } from './format';
import { Icon } from './Icon';
import { preparePhoto } from './images';
import { EmptyNote, Modal, QueryView } from './primitives';

export function PhotosTab({ componentId }: { componentId: string }) {
  const { repository, overview, version, can } = useExplorerData();
  const bikeId = overview.bicycle.id;
  const query = useQuery(`photos/${bikeId}/${componentId}`, () => repository.getComponentPhotos(bikeId, componentId), version);
  return (
    <>
      <QueryView query={query}>{(photos) => photos.length ? <Gallery photos={photos} /> : <EmptyNote title="Brak zdjęć">{can('photo:upload') ? 'Dodaj pierwsze zdjęcie tej części.' : 'Serwis nie dodał jeszcze zdjęć tej części.'}</EmptyNote>}</QueryView>
      {can('photo:upload') && <PhotoUpload componentId={componentId} />}
    </>
  );
}

export function Gallery({ photos }: { photos: ComponentPhoto[] }) {
  const [filter, setFilter] = useState<PhotoCategory | 'ALL'>('ALL');
  const [open, setOpen] = useState<number | null>(null);
  const [comparing, setComparing] = useState(false);
  const shown = filter === 'ALL' ? photos : photos.filter((p) => p.category === filter);
  const pair = findPair(photos);
  const present = PHOTO_CATEGORIES.filter((c) => photos.some((p) => p.category === c));
  return (
    <div className="gallery">
      {pair && <button type="button" className="button button-wide" onClick={() => setComparing(true)}><Icon name="swap" />Porównaj przed i po</button>}
      {present.length > 1 && <div className="chips" role="group" aria-label="Rodzaj zdjęcia">
        {(['ALL', ...present] as const).map((c) => <button key={c} type="button" className="chip" aria-pressed={filter === c} onClick={() => setFilter(c)}>{c === 'ALL' ? 'Wszystkie' : PHOTO_CATEGORY_LABELS[c]}</button>)}
      </div>}
      <ul className="photo-grid">{shown.map((p, i) => (
        <li key={p.id}><button type="button" onClick={() => setOpen(i)}>
          <img src={p.thumbnailUrl} alt={p.description || PHOTO_CATEGORY_LABELS[p.category]} loading="lazy" decoding="async" width={200} height={150} />
          <span>{PHOTO_CATEGORY_LABELS[p.category]}<small>{formatDate(p.createdAt)}</small></span>
        </button></li>
      ))}</ul>
      {open !== null && shown[open] && <Lightbox photos={shown} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
      {comparing && pair && <Compare before={pair[0]} after={pair[1]} onClose={() => setComparing(false)} />}
    </div>
  );
}

/** Najnowsza para przed i po z tej samej usługi. Bez wspólnego wpisu nie zestawiamy przypadkowych zdjęć. */
export function findPair(photos: ComponentPhoto[]): [ComponentPhoto, ComponentPhoto] | null {
  for (const after of photos.filter((p) => p.category === 'AFTER')) {
    const before = photos.find((p) => p.category === 'BEFORE' && p.componentId === after.componentId && (after.historyEntryId ? p.historyEntryId === after.historyEntryId : after.serviceOrderId !== null && p.serviceOrderId === after.serviceOrderId));
    if (before) return [before, after];
  }
  return null;
}

function Lightbox({ photos, index, onIndex, onClose }: { photos: ComponentPhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const p = photos[index]!;
  const [zoom, setZoom] = useState(1);
  const go = (d: number) => { setZoom(1); onIndex((index + d + photos.length) % photos.length); };
  return (
    <Modal label="Podgląd zdjęcia" className="lightbox" onClose={onClose}>
      <div className="lightbox-inner" onKeyDown={(e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, z + 0.5)); if (e.key === '-') setZoom((z) => Math.max(1, z - 0.5)); }}>
        <div className="lightbox-stage" data-zoomed={zoom > 1 || undefined}><img src={p.imageUrl} alt={p.description || PHOTO_CATEGORY_LABELS[p.category]} style={{ width: `${zoom * 100}%`, maxHeight: zoom > 1 ? 'none' : undefined }} onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2.5))} /></div>
        <div className="lightbox-bar">
          <div className="lightbox-text"><strong>{PHOTO_CATEGORY_LABELS[p.category]}: {requireRegistryEntry(p.componentId).displayName.toLowerCase()}</strong><p>{p.description}</p><small>{formatDate(p.createdAt)}, {p.authorName}</small></div>
          <div className="row">
            {photos.length > 1 && <><button type="button" className="icon-button" aria-label="Poprzednie zdjęcie" onClick={() => go(-1)}><Icon name="back" /></button><button type="button" className="icon-button" aria-label="Następne zdjęcie" onClick={() => go(1)}><Icon name="next" /></button></>}
            <button type="button" className="icon-button" aria-label="Pomniejsz" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z - 0.5))}><Icon name="minus" /></button>
            <button type="button" className="icon-button" aria-label="Powiększ" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z + 0.5))}><Icon name="plus" /></button>
            <button type="button" className="icon-button" aria-label="Zamknij podgląd" onClick={onClose}><Icon name="close" /></button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Compare({ before, after, onClose }: { before: ComponentPhoto; after: ComponentPhoto; onClose: () => void }) {
  const [x, setX] = useState(50);
  return (
    <Modal label="Porównanie przed i po" className="lightbox" onClose={onClose}>
      <div className="lightbox-inner">
        <div className="compare" style={{ '--x': `${x}%` } as React.CSSProperties}>
          <img src={after.imageUrl} alt={`Po: ${after.description}`} />
          <img className="compare-before" src={before.imageUrl} alt={`Przed: ${before.description}`} />
          <span className="compare-tag" data-side="before">Przed</span><span className="compare-tag" data-side="after">Po</span>
          <span className="compare-line" aria-hidden="true" />
          <input type="range" min={0} max={100} value={x} aria-label="Położenie granicy między zdjęciami" aria-valuetext={`${x}% zdjęcia przed naprawą`} onChange={(e) => setX(Number(e.target.value))} />
        </div>
        <div className="lightbox-bar"><div className="lightbox-text"><strong>{requireRegistryEntry(after.componentId).displayName}</strong><p>Przed: {before.description}</p><p>Po: {after.description}</p><small>{formatDate(after.createdAt)}, {after.authorName}</small></div><button type="button" className="icon-button" aria-label="Zamknij porównanie" onClick={onClose}><Icon name="close" /></button></div>
      </div>
    </Modal>
  );
}

function PhotoUpload({ componentId }: { componentId: string }) {
  const { repository, overview, refresh, notify } = useExplorerData();
  const [category, setCategory] = useState<PhotoCategory>('BEFORE');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function send(files: File[]) {
    setBusy(true);
    let done = 0;
    try {
      for (const f of files) { await repository.uploadComponentPhoto({ bicycleId: overview.bicycle.id, componentId, serviceOrderId: null, historyEntryId: null, category, description: description.trim(), ...(await preparePhoto(f)) }); done++; }
      setDescription('');
      notify(done === 1 ? 'Zdjęcie zapisane.' : `Zapisano zdjęcia: ${done}.`);
    } catch (e) { notify(`${toServiceError(e).message}${done ? ` Zapisano ${done} z ${files.length}.` : ''}`, 'error'); }
    setBusy(false);
    if (done) refresh();
    if (input.current) input.current.value = '';
  }
  return (
    <fieldset className="upload" disabled={busy}>
      <legend>Dodaj zdjęcia</legend>
      <div className="grid-2">
        <label className="field"><span>Rodzaj</span><select value={category} onChange={(e) => setCategory(e.target.value as PhotoCategory)}>{PHOTO_CATEGORIES.map((c) => <option key={c} value={c}>{PHOTO_CATEGORY_LABELS[c]}</option>)}</select></label>
        <label className="field"><span>Opis</span><input value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} /></label>
      </div>
      <input ref={input} id="photo-input" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void send(f); }} />
      <label htmlFor="photo-input" className="button button-wide">{busy ? 'Zapisywanie zdjęć' : <><Icon name="camera" />Wybierz zdjęcia</>}</label>
    </fieldset>
  );
}
