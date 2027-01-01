import { Environment, Html, Lightformer } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AdditiveBlending, CanvasTexture, NoToneMapping, type BufferAttribute, type Group, type Mesh } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import './r3fCompat';

export interface BarColumn { id: string; label: string; /** Pełny opis dla czytnika ekranu. */ description: string; /** Null oznacza brak danych. */ values: (number | null)[]; disabled: boolean }
export interface BarSceneProps {
  columns: BarColumn[]; colors: readonly string[]; top: number; /** Opis wartości na osi. */ axis(value: number): string; /** Liczby nad słupkami. Długie kwoty nachodziłyby na siebie. */ valueLabels: boolean; picked: string; still: boolean;
  /** Animacja wejścia czeka, aż wykres będzie widoczny. Przyciski miesięcy działają od razu. */
  play: boolean;
  onPick(id: string): void; onHover(id: string | null): void; onContextLost(): void;
}

const YAW = -0.26, INTRO = -0.95, LIMIT = 0.7, PITCH = 0.3, FOV = 26, DEPTH = 0.62;
/** Wygładzanie niezależne od liczby klatek. */
const ease = (from: number, to: number, dt: number, speed: number) => to + (from - to) * Math.exp(-speed * dt);

/** Słupek rośnie przez przesunięcie górnej połowy bryły, więc zaokrąglenia nigdy się nie rozciągają. */
function useGrowing(width: number, depth: number, radius: number) {
  const made = useMemo(() => { const g = new RoundedBoxGeometry(width, radius * 2.02, depth, 4, radius), base = Float32Array.from((g.attributes.position as BufferAttribute).array); return { g, base }; }, [width, depth, radius]);
  useEffect(() => () => made.g.dispose(), [made]);
  const set = (height: number) => {
    const p = made.g.attributes.position as BufferAttribute, lift = Math.max(0, height - radius * 2.02);
    for (let i = 0; i < p.count; i++) { const y = made.base[i * 3 + 1]!; p.setY(i, y + radius * 1.01 + (y > 0 ? lift : 0)); }
    p.needsUpdate = true;
    made.g.computeBoundingSphere();
  };
  return { geometry: made.g, set };
}

function Bar({ x, width, height, value, color, glow, strong, still, delay, showValue }: { x: number; width: number; height: number; value: number | null; color: string; glow: CanvasTexture; strong: boolean; still: boolean; delay: number; showValue: boolean }) {
  const shell = useGrowing(width, DEPTH, 0.09), core = useGrowing(width * 0.42, DEPTH * 0.42, 0.05);
  const now = useRef(0), wait = useRef(still ? 0 : delay), body = useRef<Group>(null), label = useRef<Group>(null), pool = useRef<Mesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); }, [height, invalidate]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (height > 0 && wait.current > 0) { wait.current -= dt; invalidate(); }
    else if (now.current !== height) {
      now.current = still || Math.abs(now.current - height) < 0.004 ? height : ease(now.current, height, dt, 5.5);
      invalidate();
    }
    const h = now.current, on = h > 0.02;
    if (body.current) body.current.visible = on;
    if (pool.current) pool.current.visible = on;
    if (on) { shell.set(h); core.set(Math.max(0.12, h - 0.16)); }
    label.current?.position.setY(h + 0.16);
  });
  return (
    <group position-x={x}>
      <group ref={body} visible={false}>
        <mesh geometry={core.geometry} position-y={0.07}><meshStandardMaterial color={color} emissive={color} emissiveIntensity={strong ? 1 : 0.6} roughness={0.35} /></mesh>
        <mesh geometry={shell.geometry} renderOrder={2}><meshPhysicalMaterial color={color} transparent opacity={strong ? 0.44 : 0.34} roughness={0.05} clearcoat={1} clearcoatRoughness={0.04} envMapIntensity={2.6} depthWrite={false} /></mesh>
      </group>
      <mesh ref={pool} visible={false} rotation-x={-Math.PI / 2} position={[0, 0.012, DEPTH * 0.35]}><planeGeometry args={[width * 3.4, DEPTH * 3.6]} /><meshBasicMaterial map={glow} color={color} transparent opacity={strong ? 0.6 : 0.34} blending={AdditiveBlending} depthWrite={false} /></mesh>
      <group ref={label}>{showValue && value ? <Html center zIndexRange={[2, 0]} className="bars-value" aria-hidden="true">{value}</Html> : null}</group>
    </group>
  );
}

function Rig({ yaw, tall, spread, still, play, children }: { yaw: React.RefObject<number>; tall: number; spread: number; still: boolean; play: boolean; children: ReactNode }) {
  const turn = useRef<Group>(null), now = useRef(still ? YAW : INTRO), { camera, size, invalidate } = useThree();
  useEffect(() => { invalidate(); }, [play, invalidate]);
  useFrame((_, delta) => {
    // Cały rok ma się zmieścić na szerokość, a najwyższy słupek na wysokość.
    const half = Math.tan((FOV * Math.PI) / 360), distance = Math.max((6.9 * spread) / (half * (size.width / size.height)), (tall * 0.62 + 0.75) / half) + 1.5;
    camera.position.set(0, tall * 0.38 + Math.sin(PITCH) * distance, Math.cos(PITCH) * distance);
    camera.lookAt(0, tall * 0.38, 0);
    if (play && now.current !== yaw.current) {
      now.current = still || Math.abs(now.current - yaw.current) < 0.0008 ? yaw.current : ease(now.current, yaw.current, Math.min(delta, 0.05), 4.2);
      invalidate();
    }
    turn.current?.rotation.set(0, now.current, 0);
  }, -1);
  return <group ref={turn} rotation-y={now.current}>{children}</group>;
}

function Bars({ columns, colors, top, axis, valueLabels, picked, still, play, onPick, onHover, yaw, dragged }: Omit<BarSceneProps, 'onContextLost'> & { yaw: React.RefObject<number>; dragged: React.RefObject<boolean> }) {
  const { width, height } = useThree((s) => s.size), narrow = width < 640;
  // Na wąskim ekranie słupki są wyższe, żeby różnice pozostały czytelne.
  const tall = Math.min(9, Math.max(4.2, (13.8 * height) / width - 2.6));
  // Na szerokim ekranie miesiące rozsuwają się, zamiast zostawiać puste boki.
  const spread = Math.min(1.7, Math.max(1, ((tall * 1.24 + 1.5) * width) / height / 13.8)), floor = 12.5 * spread;
  const glow = useMemo(() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(0.5, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new CanvasTexture(c);
  }, []);
  useEffect(() => () => glow.dispose(), [glow]);
  const n = colors.length, w = (n > 1 ? 0.36 : 0.5) * Math.min(1.45, spread);
  return (
    <Rig yaw={yaw} tall={tall} spread={spread} still={still} play={play}>
      <mesh position={[0, -0.09, 0.12]}><boxGeometry args={[floor, 0.16, 1.7]} /><meshPhysicalMaterial color="#1a2a33" transparent opacity={0.55} roughness={0.12} clearcoat={1} envMapIntensity={0.9} /></mesh>
      {[0, 0.5, 1].map((t) => <group key={t} position={[0, t * tall, -0.62]}>
        <mesh><boxGeometry args={[floor, 0.018, 0.018]} /><meshBasicMaterial color="#ffffff" transparent opacity={t ? 0.16 : 0.3} /></mesh>
        <Html center position={[-floor / 2 - 0.35, 0, 0]} zIndexRange={[1, 0]} className="bars-axis" aria-hidden="true">{axis(top * t)}</Html>
      </group>)}
      {columns.map((c, i) => {
        const chosen = c.id === picked, x = (i - 5.5) * spread;
        const pick = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (!c.disabled && !dragged.current) onPick(c.id); };
        return (
          <group key={c.id} position-x={x}>
            {chosen && <mesh position={[0, 0.004, 0.12]} rotation-x={-Math.PI / 2}><planeGeometry args={[0.96 * spread, 1.66]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.13} depthWrite={false} /></mesh>}
            {colors.map((color, k) => <Bar key={k} x={(k - (n - 1) / 2) * (w + 0.06)} width={w} color={color} value={c.values[k] ?? null} height={play ? ((c.values[k] ?? 0) / top) * tall : 0} glow={glow} strong={chosen} still={still} delay={0.12 + i * 0.05 + k * 0.03} showValue={valueLabels && (!narrow || chosen)} />)}
            <mesh position={[0, tall / 2, 0]} onClick={pick} onPointerOver={(e) => { e.stopPropagation(); if (!c.disabled && e.pointerType === 'mouse') onHover(c.id); }} onPointerOut={() => onHover(null)}><boxGeometry args={[0.98 * spread, tall, 1.2]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} /></mesh>
            <Html center position={[0, -0.1, 1.45]} zIndexRange={[4, 3]}><button type="button" className="bars-month" disabled={c.disabled} aria-pressed={chosen} aria-label={c.description} onClick={() => onPick(c.id)} onFocus={() => onHover(c.id)} onBlur={() => onHover(null)}>{c.label}</button></Html>
          </group>);
      })}
    </Rig>
  );
}

/** Szklane słupki dwunastu miesięcy. Przeciągnięcie w bok obraca wykres, a ruch w pionie nadal przewija stronę. */
export default function BarScene({ onContextLost, ...props }: BarSceneProps) {
  const yaw = useRef(YAW), dragged = useRef(false), start = useRef<{ x: number; yaw: number; id: number } | null>(null), wake = useRef<() => void>(() => {});
  return (
    <div className="bars-canvas"
      onPointerDown={(e) => { if (e.button !== 0) return; dragged.current = false; start.current = { x: e.clientX, yaw: yaw.current, id: e.pointerId }; }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.id !== e.pointerId || !e.buttons) return;
        const move = e.clientX - s.x;
        if (!dragged.current && Math.abs(move) < 6) return;
        if (!dragged.current) { dragged.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
        yaw.current = Math.max(-LIMIT, Math.min(LIMIT, s.yaw + move * 0.006));
        wake.current();
      }}
      onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}>
      <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: FOV, near: 0.5, far: 120 }} gl={{ antialias: true, alpha: true, toneMapping: NoToneMapping }} style={{ touchAction: 'pan-y' }}
        onCreated={({ gl, invalidate }) => { wake.current = () => invalidate(); gl.domElement.setAttribute('aria-hidden', 'true'); gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (gl.domElement.isConnected) onContextLost(); }); }}>
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={4} position={[0, 6, 1]} rotation-x={Math.PI / 2} scale={[12, 2, 1]} />
          <Lightformer form="rect" intensity={3} position={[-7, 2, 3]} rotation-y={Math.PI / 2} scale={[2, 6, 1]} color="#8fd4ea" />
          <Lightformer form="rect" intensity={2.4} position={[7, 2, 3]} rotation-y={-Math.PI / 2} scale={[1.4, 6, 1]} color="#ffe3b0" />
          <Lightformer form="rect" intensity={1.6} position={[0, 2.4, 8]} rotation-y={Math.PI} scale={[8, 0.8, 1]} />
        </Environment>
        <ambientLight intensity={0.5} />
        <directionalLight position={[3, 7, 6]} intensity={1.5} />
        <Bars {...props} yaw={yaw} dragged={dragged} />
      </Canvas>
    </div>
  );
}
