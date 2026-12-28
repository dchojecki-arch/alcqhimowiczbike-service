import { useEffect, useRef, useState, type ReactNode } from 'react';

export type SheetSize = 'peek' | 'half' | 'full';
/** Najniższa wysokość połowy panelu, przy której mieszczą się nagłówek, zakładki i przyciski. Ta sama wartość jest w styles.css. */
const HALF_MIN = 304;
const ORDER: SheetSize[] = ['peek', 'half', 'full'];

/** Dolny panel na telefonie. Rozmiar zmienia przeciągnięcie uchwytu albo przycisk. */
export function BottomSheet({ size, onSize, onHeight, children }: { size: SheetSize; onSize: (s: SheetSize) => void; onHeight: (px: number) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<number | null>(null);
  const report = useRef(onHeight);
  report.current = onHeight;
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const send = () => { const half = Math.max(parent.clientHeight * 0.48, HALF_MIN); report.current(size === 'peek' ? 116 : half); };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [size]);
  return (
    <div ref={ref} className="sheet glass" data-size={size} data-dragging={live !== null || undefined} style={live !== null ? { height: live } : undefined}>
      <button type="button" className="sheet-handle" aria-label={size === 'full' ? 'Zmniejsz panel' : 'Powiększ panel'}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, h: ref.current!.offsetHeight, moved: false }; }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; const dy = d.y - e.clientY; if (Math.abs(dy) > 6) d.moved = true; if (d.moved) setLive(Math.max(90, Math.min(ref.current!.parentElement!.clientHeight * 0.94, d.h + dy))); }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (!d?.moved) return;
          const k = (live ?? d.h) / ref.current!.parentElement!.clientHeight;
          setLive(null);
          onSize(k > 0.66 ? 'full' : k > 0.27 ? 'half' : 'peek');
        }}
        onPointerCancel={() => { drag.current = null; setLive(null); }}
        onClick={(e) => { if (e.detail === 0 || live === null) onSize(size === 'full' ? 'half' : ORDER[ORDER.indexOf(size) + 1]!); }}><span /></button>
      {children}
    </div>
  );
}
