export interface LabelInput { id: string; x: number; y: number; width: number; height: number }
export interface LabelPlacement { id: string; side: 'left' | 'right'; left: number; top: number; anchor: { x: number; y: number }; line: { x: number; y: number } }
export interface LabelFrame { left: number; right: number; top: number; bottom: number }

/** Układa opisy w dwóch kolumnach po bokach modelu, bez nakładania. Nadmiar pomija. */
export function layoutLabels(items: readonly LabelInput[], frame: LabelFrame, gap = 4): LabelPlacement[] {
  const mid = (frame.left + frame.right) / 2;
  const out: LabelPlacement[] = [];
  const h = items[0]?.height ?? 0;
  const room = Math.max(0, Math.floor((frame.bottom - frame.top + gap) / (h + gap)));
  const left = items.filter((i) => i.x < mid).sort((a, b) => a.x - b.x);
  const right = items.filter((i) => i.x >= mid).sort((a, b) => b.x - a.x);
  // Zbyt pełną kolumnę odciążamy, przenosząc etykiety najbliższe środka.
  while (left.length > room && right.length < room) right.push(left.pop()!);
  while (right.length > room && left.length < room) left.push(right.pop()!);
  for (const [side, list] of [['left', left], ['right', right]] as const) {
    const col = list.slice(0, room).sort((a, b) => a.y - b.y);
    const tops: number[] = [];
    col.forEach((l, i) => { tops[i] = Math.max(l.y - l.height / 2, i ? tops[i - 1]! + col[i - 1]!.height + gap : frame.top); });
    for (let i = col.length - 1, limit = frame.bottom; i >= 0; i--) { tops[i] = Math.min(tops[i]!, limit - col[i]!.height); limit = tops[i]! - gap; }
    col.forEach((l, i) => {
      const x = side === 'left' ? frame.left : frame.right - l.width;
      out.push({ id: l.id, side, left: x, top: tops[i]!, anchor: { x: l.x, y: l.y }, line: { x: side === 'left' ? x + l.width : x, y: tops[i]! + l.height / 2 } });
    });
  }
  return out;
}
