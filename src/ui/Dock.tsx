import type { CameraView } from '../engine/cameraTypes';
import type { ViewMode } from '../engine/visualState';
import type { QualitySetting } from '../engine/quality';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { Icon } from './Icon';

const MODES: [ViewMode, string, string][] = [
  ['standard', 'Rower', 'Kompletny rower'], ['exploded', 'Rozłożony', 'Rower rozłożony na części'], ['component', 'Tylko część', 'Wybrana część, reszta przygaszona'], ['service', 'Serwis', 'Stan techniczny części'], ['technical', 'Techniczny', 'Opisy części'],
];
const VIEWS: [CameraView, string][] = [['perspective', 'Ukośnie'], ['front', 'Przód'], ['side', 'Bok'], ['rear', 'Tył'], ['top', 'Góra']];

export function Dock({ flat }: { flat: boolean }) {
  const store = useExplorerStore();
  const mode = useExplorer((s) => s.mode);
  const view = useExplorer((s) => s.view);
  const scope = useExplorer((s) => s.scope);
  // Schemat jest płaski, więc nie ma w nim widoku rozłożonego ani ujęć kamery.
  const modes = flat ? MODES.filter(([m]) => m !== 'exploded' && m !== 'technical') : MODES;
  return (
    <div className="dock">
      <div className="segmented" role="group" aria-label="Tryb widoku">{modes.map(([m, label, title]) => <button key={m} type="button" data-mode={m} title={title} aria-pressed={mode === m} onClick={() => store.getState().setMode(m)}>{label}</button>)}</div>
      <div className="dock-tools">
        {!flat && <div className="segmented small" role="group" aria-label="Ujęcie">{VIEWS.map(([v, label]) => <button key={v} type="button" data-view={v} aria-pressed={view === v} onClick={() => { const s = store.getState(); if (s.selectedId) s.select(null, { focus: false }); s.setView(v); }}>{label}</button>)}</div>}
        <div className="segmented small" role="group" aria-label="Co wybiera kliknięcie">
          <button type="button" aria-pressed={scope === 'part'} onClick={() => store.getState().set({ scope: 'part' })}><Icon name="part" size={16} />Część</button>
          <button type="button" aria-pressed={scope === 'group'} onClick={() => store.getState().set({ scope: 'group' })}><Icon name="group" size={16} />Zespół</button>
        </div>
      </div>
    </div>
  );
}

export function ZoomControls() {
  const store = useExplorerStore();
  return (
    <div className="zoom" role="group" aria-label="Kamera">
      <button type="button" className="icon-button" aria-label="Przybliż" onClick={() => store.getState().zoom(0.75)}><Icon name="plus" /></button>
      <button type="button" className="icon-button" aria-label="Oddal" onClick={() => store.getState().zoom(1.33)}><Icon name="minus" /></button>
      <button type="button" className="icon-button" aria-label="Przywróć widok początkowy" onClick={() => store.getState().reset()}><Icon name="reset" /></button>
    </div>
  );
}

const QUALITY: [QualitySetting, string][] = [['auto', 'Automatyczna'], ['high', 'Wysoka'], ['balanced', 'Średnia'], ['performance', 'Tryb wydajności']];
export function ViewSettings({ canUse3d }: { canUse3d: boolean }) {
  const store = useExplorerStore();
  const quality = useExplorer((s) => s.quality);
  const renderer = useExplorer((s) => s.renderer);
  return (
    <details className="settings"><summary className="icon-button" aria-label="Ustawienia obrazu"><Icon name="gear" /></summary>
      <div className="settings-body glass">
        <label className="field"><span>Jakość obrazu 3D</span><select id="quality" value={quality} disabled={renderer === '2d'} onChange={(e) => store.getState().set({ quality: e.target.value as QualitySetting })}>{QUALITY.map(([q, l]) => <option key={q} value={q}>{l}</option>)}</select></label>
        <label className="check"><input id="flat-view" type="checkbox" checked={renderer === '2d'} disabled={!canUse3d} onChange={(e) => store.getState().set({ renderer: e.target.checked ? '2d' : '3d' })} /><span>Prosty schemat 2D{!canUse3d && ' (to urządzenie nie obsługuje 3D)'}</span></label>
      </div>
    </details>
  );
}
