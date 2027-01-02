import * as THREE from 'three';
import type { Mat } from './materials';
import {
  add, beltPath, box, capsule, circlePath, cyl, gear, hullOutline, lathe, lerp, loft, mirror, mul, plate, rad, resampleLoop, tube,
  type Outline, type P, type P2, type Piece, type Station,
} from './geometry';
import { axleLever, bottleMount, clipPedal, computerMount, cutoutSaddle, finRotor, integratedCockpit, roadFrontDerailleur, roadRearDerailleur, roadSpider } from './road';

export interface BikeSpec {
  id: string;
  label: string;
  paint: { color: string; metal: number; rough: number };
  accent: string;
  R: number; tireW: number; rimDepth: number; rimW: number; tread: 'knob' | 'file' | 'slick'; sidewall?: boolean;
  bb: number; cs: number; reach: number; stack: number; ha: number; sa: number; ht: number; rake: number; seatTube: number; saddleHeight: number;
  fork: 'suspension' | 'rigid';
  bar: 'riser' | 'flat' | 'drop' | 'swept'; barWidth: number; stem: number;
  /** Wysokość mostka nad główką ramy i przesunięcie siodła na prętach, w metrach. */
  stemHeight?: number; barSweep?: number; saddleShift?: number; saddleLength?: number;
  brake: 'disc' | 'rim'; rotor: number;
  /** Hamulec szczękowy na jednej śrubie zamiast V-brake. */
  rimBrake?: 'v' | 'caliper';
  /** Jeden bieg: bez przerzutek, manetki i linki. */
  singleSpeed?: boolean;
  /** Korba z zębatką bez osobnego pająka i jej ustawienie w stopniach (dodatni kąt unosi prawe ramię). */
  directMount?: boolean; crankAngle?: number;
  /** Czarna kaseta z jasną największą zębatką. */
  blackCassette?: boolean;
  /** Elektroniczna przerzutka z baterią: inny kształt, bez linki. */
  wireless?: boolean;
  /** Sztyca regulowana, opuszczona. */
  dropper?: boolean;
  /** Osprzęt szosowy: mostek i kierownica w jednej linii z przewodami w środku, siodło z wycięciem, korba z czterema ramionami i przerzutki, pedały z blokiem, tarcze z radiatorem. */
  integratedCockpit?: boolean; cutoutSaddle?: boolean; roadGroup?: boolean; clipPedals?: boolean; finRotors?: boolean; computerMount?: boolean; axleLever?: boolean;
  /** Liczba szprych w kole i kąt, pod którym tylny zacisk stoi względem osi, w stopniach. */
  spokes?: number; rearCaliperAngle?: number;
  /** Kolor albo pełne wykończenie części, według identyfikatora albo zapisu „część.materiał”. */
  finish?: Record<string, string | Partial<Mat>>;
  chainrings: number[]; cogs: number[]; cogInUse: number;
  frameScale: number;
  topTubeDrop: number;
  extras: Set<'display' | 'bell' | 'lights' | 'bottle' | 'mudguards' | 'kickstand' | 'rack' | 'ebike'>;
  /** Klocki scalone z zaciskiem: część bez własnej geometrii, więc dostaje hotspot. */
  mergedPads?: boolean;
  /** Rama full: zamiast tylnego trójkąta ma wahacz, łącznik i damper. */
  rearSuspension?: boolean;
  /** Kształt ramy odrysowany ze zdjęcia. Zastępuje typowe rury i tylny trójkąt, główka i mufa suportu zostają. */
  traced?: TracedFrame;
  /** Złote golenie widelca i tłoczysko dampera albo czarne. */
  stanchions?: 'gold' | 'black';
  /** Golenie widelca proste na całej długości, z osią koła wysuniętą na hakach. */
  straightFork?: boolean;
  /** Górna i dolna rolka przerzutki względem osi koła, w metrach. Zależy od biegu, na którym stoi łańcuch. */
  pulleys?: [P2, P2];
}

/** Rura w metrach: kolejne punkty osi i przekrój (wysokość widoczna z boku, szerokość w poprzek roweru). */
export interface TracedTube { part: 'head_tube' | 'front_fork' | 'seatpost' | 'top_tube' | 'down_tube' | 'seat_tube' | 'chain_stays' | 'seat_stays' | 'swingarm'; mirrored: boolean; material?: 'paint' | 'plastic' | 'black'; stations: { p: P; h: number; w: number }[] }
export interface TracedFrame {
  tubes: TracedTube[];
  /** Zawieszenie z łącznikiem przy rurze podsiodłowej i damperem pod rurą górną. Punkty w płaszczyźnie roweru. */
  suspension?: { pivot: P2; linkTop: P2; linkBottom: P2; shockFront: P2 };
  /** Koszyki na bidon: dolny i górny koniec podstawy na rurze. */
  cages: [P2, P2][];
  /** Same śruby i listwa, bez koszyka. */
  mounts?: [P2, P2][];
}

interface Built { pieces: { geometry: THREE.BufferGeometry; material: string }[]; outline: Outline[]; pivot: P }

export class BikeBuilder {
  parts = new Map<string, Built>();
  anchors: Record<string, P> = {};

  add(id: string, material: string, ...pieces: Piece[]) {
    let part = this.parts.get(id);
    if (!part) this.parts.set(id, (part = { pieces: [], outline: [], pivot: [0, 0, 0] }));
    for (const p of pieces) { part.pieces.push({ geometry: p.geometry, material }); part.outline.push(...p.outline); }
  }
  pivot(id: string, p: P) { const x = this.parts.get(id); if (x) x.pivot = p; }
}

const pitchR = (teeth: number) => 0.0127 / (2 * Math.sin(Math.PI / teeth));

export function buildBike(s: BikeSpec): BikeBuilder {
  const b = new BikeBuilder();
  const ebike = s.extras.has('ebike');
  const BB: P = [0, s.bb, 0];
  const rear: P = [-Math.sqrt(s.cs ** 2 - (s.R - s.bb) ** 2), s.R, 0];
  const up: P = [-Math.cos(rad(s.ha)), Math.sin(rad(s.ha)), 0];
  const fwd: P = [Math.sin(rad(s.ha)), Math.cos(rad(s.ha)), 0];
  const htTop: P = [s.reach, s.bb + s.stack, 0];
  const htBot = add(htTop, mul(up, -s.ht));
  const L = (htTop[1] + Math.cos(rad(s.ha)) * s.rake - s.R) / Math.sin(rad(s.ha));
  const front = add(add(htTop, mul(up, -L)), mul(fwd, s.rake));
  const seatDir: P = [-Math.cos(rad(s.sa)), Math.sin(rad(s.sa)), 0];
  const seatAt = (d: number): P => add(BB, mul(seatDir, d));
  const k = s.frameScale;
  const drawn = (part: TracedTube['part']) => s.traced?.tubes.some((t) => t.part === part) ?? false;

  /* ---- Rama ---- */
  const ttFront = add(htTop, mul(up, -0.032));
  const ttRear = seatAt(s.seatTube - s.topTubeDrop);
  if (!s.traced) b.add('top_tube', 'paint', loft([
    { p: ttFront, rx: 0.02 * k, ry: 0.023 * k }, { p: lerp(ttFront, ttRear, 0.3), rx: 0.019 * k, ry: 0.018 * k }, { p: lerp(ttFront, ttRear, 0.7), rx: 0.017 * k, ry: 0.015 * k }, { p: ttRear, rx: 0.015 * k, ry: 0.015 * k },
  ], { seg: 28, exp: 2.4, up: [0, 1, 0], samples: 24 }));
  const dtTop = add(htBot, mul(up, 0.03));
  const dtBot: P = [0.004, s.bb + 0.004, 0];
  const dk = ebike ? 1.35 : 1;
  if (!s.traced) b.add('down_tube', 'paint', loft([
    { p: dtTop, rx: 0.024 * k, ry: 0.03 * k }, { p: lerp(dtTop, dtBot, 0.22), rx: 0.027 * k * dk, ry: 0.026 * k * dk }, { p: lerp(dtTop, dtBot, 0.75), rx: 0.028 * k * dk, ry: 0.024 * k * dk }, { p: dtBot, rx: 0.031 * k, ry: 0.021 * k },
  ], { seg: 32, exp: 2.7, up: [0, 1, 0], samples: 26 }));
  b.add('seat_tube', 'paint',
    ...(s.traced ? [] : [loft([{ p: BB, rx: 0.026 * k, ry: 0.02 }, { p: seatAt(0.1), rx: 0.019, ry: 0.0185 }, { p: seatAt(s.seatTube), rx: 0.0178, ry: 0.0178 }], { seg: 28, up: [1, 0, 0], samples: 14 })]),
    lathe([[0.0165, -0.038], [0.0245, -0.038], [0.0245, 0.038], [0.0165, 0.038], [0.0165, -0.038]], BB, [0, 0, 1], 40));
  if (!drawn('head_tube')) b.add('head_tube', 'paint', loft([
    { p: htBot, rx: 0.0285 }, { p: lerp(htBot, htTop, 0.25), rx: 0.0255 }, { p: lerp(htBot, htTop, 0.7), rx: 0.023 }, { p: htTop, rx: 0.0245 },
  ], { seg: 32, samples: 12, up: [1, 0, 0] }));

  const dz = 0.068;
  const drop = (z: number): P => [rear[0], rear[1], z];
  if (s.traced) tracedFrame(b, s.traced, rear, dz);
  else if (s.rearSuspension) fullSuspension(b, { BB, rear, seatAt, seatDir, dtTop, dtBot, dz });
  else for (const sign of [1, -1]) {
    b.add('chain_stays', 'paint', loft([
      { p: [-0.012, s.bb - 0.002, 0.027 * sign], rx: 0.009, ry: 0.015 * k }, { p: [-0.075, s.bb + (s.R - s.bb) * 0.15, 0.041 * sign], rx: 0.0062, ry: 0.0135 * k },
      { p: [rear[0] * 0.55, s.bb + (s.R - s.bb) * 0.5, 0.05 * sign], rx: 0.0075, ry: 0.0105 * k }, { p: add(drop(dz * sign), [0.02, -0.003, 0]), rx: 0.006, ry: 0.0095 },
    ], { seg: 18, exp: 2.4, up: [0, 1, 0], samples: 22 }), dropout(rear, dz * sign));
    const ssTop = seatAt(s.seatTube - s.topTubeDrop - 0.012);
    b.add('seat_stays', 'paint', loft([
      { p: [ssTop[0] - 0.004, ssTop[1], 0.011 * sign], rx: 0.0065, ry: 0.011 }, { p: add(lerp(ssTop, rear, 0.22), [0, 0, 0.032 * sign]), rx: 0.0058, ry: 0.0085 },
      { p: add(lerp(ssTop, rear, 0.6), [0, 0, 0.052 * sign]), rx: 0.0056, ry: 0.0078 }, { p: add(drop(dz * sign), [0.004, 0.009, 0]), rx: 0.0055, ry: 0.0085 },
    ], { seg: 16, up: [1, 0, 0], samples: 20 }));
  }
  if (drawn('head_tube')) b.add('headset', 'black', loft([{ p: add(htBot, mul(up, -0.012)), rx: 0.0225, ry: 0.0215 }, { p: add(htBot, mul(up, 0.01)), rx: 0.0225, ry: 0.0215 }], { seg: 36, up: [1, 0, 0] }));
  else b.add('headset', 'black',
    lathe([[0.019, 0], [0.0255, 0], [0.0265, 0.004], [0.022, 0.011], [0.0165, 0.011]], htTop, up, 40),
    lathe([[0.02, -0.007], [0.0285, -0.007], [0.03, -0.001], [0.0285, 0]], htBot, up, 40));
  if (!drawn('head_tube')) b.add('headset', 'alu', lathe([[0.0163, 0.0115], [0.0178, 0.0115], [0.0178, 0.0215], [0.0163, 0.0215]], htTop, up, 36));

  /* ---- Suport ---- */
  if (!ebike) for (const z of [1, -1]) b.add('bottom_bracket', 'dark_steel', lathe([[0.013, 0.0385 * z], [0.0225, 0.0385 * z], [0.0225, 0.045 * z], [0.0205, 0.0475 * z], [0.013, 0.0475 * z], [0.013, 0.0385 * z]], BB, [0, 0, 1], 36));
  b.add('bottom_bracket', 'steel', cyl([0, s.bb, -0.062], [0, s.bb, 0.062], 0.012, 0.012, 24));

  /* ---- Widelec ---- */
  const legZ = s.fork === 'suspension' ? 0.071 : 0.057;
  const forkId = s.fork === 'suspension' ? 'suspension_fork' : 'front_fork';
  const crown = add(htBot, mul(up, -0.03));
  b.add(forkId, 'black', cyl(add(htBot, mul(up, -0.012)), add(htTop, mul(up, 0.012)), 0.0143));
  if (s.fork === 'suspension') {
    // Proste golenie stoją przed osią sterów, więc korona i łącznik goleni sięgają do przodu.
    const offset = s.straightFork ? s.rake * 0.25 : 0;
    b.add(forkId, 'black', loft([-1, -0.55, 0, 0.55, 1].map((t): Station => ({ p: add(add(crown, mul(up, 0.012 * (1 - Math.abs(t)))), add(mul(fwd, offset * Math.min(1, Math.abs(t) * 1.3)), [0, 0, legZ * t])), rx: 0.021 + 0.006 * (1 - Math.abs(t)), ry: 0.018 })), { seg: 24, up, samples: 18, exp: 2.5 }));
    const legTop = add(crown, mul(up, 0.017));
    const along = (d: number, z: number): P => add(add(add(legTop, mul(up, -d)), mul(fwd, offset)), [0, 0, z]);
    const total = L - s.ht - 0.013 - 0.0;
    for (const z of [legZ, -legZ]) {
      b.add(forkId, s.stanchions === 'black' ? 'black' : 'gold', cyl(along(0, z), along(0.24, z), 0.0175, 0.0175, 28));
      b.add(forkId, z > 0 ? 'accent' : 'dark_steel', lathe([[0, 0.004], [0.012, 0.004], [0.0125, 0], [0.0175, 0]], along(-0.0005, z), up, 24));
      const end = add(add(along(total, z), mul(fwd, s.rake - offset)), [0, 0, -0.008 * Math.sign(z)]);
      if (s.straightFork) b.add(forkId, 'black', loft([{ p: along(0.15, z), rx: 0.0218 }, { p: along(0.3, z), rx: 0.0212 }, { p: along(total - 0.03, z), rx: 0.0185 }, { p: along(total + 0.016, z), rx: 0.015 }], { seg: 28, samples: 20, up: fwd }),
        loft([{ p: along(total - 0.012, z), rx: 0.012, ry: 0.022 }, { p: end, rx: 0.0105, ry: 0.0165 }, { p: add(end, mul(fwd, 0.012)), rx: 0.009, ry: 0.011 }], { seg: 20, up, samples: 10, exp: 2.6 }));
      else
      b.add(forkId, 'black', loft([
        { p: along(0.155, z), rx: 0.0228 }, { p: along(0.17, z), rx: 0.0232 }, { p: along(0.3, z), rx: 0.0215 },
        { p: add(along(total - 0.05, z), mul(fwd, s.rake * 0.55)), rx: 0.0165, ry: 0.0195 }, { p: end, rx: 0.0115, ry: 0.017 },
      ], { seg: 26, samples: 22, up: fwd }));
      b.add(forkId, 'plastic', lathe([[0.0176, 0], [0.0205, 0], [0.0215, 0.004], [0.0185, 0.007], [0.0176, 0.007]], along(0.156, z), up, 28));
    }
    const ap = (t: number): P => add(add(along(0.175 - 0.055 * (1 - t * t), 0), mul(fwd, -0.012 - 0.022 * (1 - t * t))), [0, 0, legZ * t]);
    b.add(forkId, 'black', loft([-1, -0.7, -0.3, 0, 0.3, 0.7, 1].map((t): Station => ({ p: ap(t), rx: 0.008, ry: 0.015 })), { seg: 16, up, samples: 28, exp: 2.6 }));
  } else if (!drawn('front_fork')) {
    b.add(forkId, 'paint', loft([-1, -0.5, 0, 0.5, 1].map((t): Station => ({ p: add(add(crown, mul(up, 0.016 - 0.03 * t * t)), [0, 0, 0.044 * t]), rx: 0.02, ry: 0.0165 })), { seg: 22, up, samples: 16 }));
    for (const z of [1, -1]) {
      const at = (d: number, zz: number, off: number): P => add(add(add(crown, mul(up, -d)), mul(fwd, off)), [0, 0, zz * z]);
      const total = L - s.ht - 0.03;
      b.add(forkId, 'paint', loft([
        { p: at(-0.006, 0.036, 0), rx: 0.011, ry: 0.0205 }, { p: at(0.06, 0.047, 0.002), rx: 0.0095, ry: 0.0205 }, { p: at(total * 0.6, 0.053, s.rake * 0.42), rx: 0.0075, ry: 0.0155 }, { p: at(total, legZ, s.rake), rx: 0.0058, ry: 0.0105 },
      ], { seg: 20, up: fwd, samples: 24 }));
    }
  }

  /* ---- Koła ---- */
  wheel(b, s, 'front', front, legZ - 0.006);
  wheel(b, s, 'rear', rear, dz - 0.004);

  /* ---- Hamulce ---- */
  const rotorZ = -0.046;
  const frontCal = s.brake === 'disc' ? discBrake(b, s, 'front', front, rotorZ, Math.atan2(up[1], up[0]) + rad(38)) : rimBrake(b, s, 'front', add(add(front, mul(up, s.R - s.tireW * 0.9)), mul(fwd, 0.028)), up, fwd);
  const rearCal = s.brake === 'disc' ? discBrake(b, s, 'rear', rear, rotorZ, rad(s.rearCaliperAngle ?? 52)) : (() => {
    const d = new THREE.Vector3(...seatAt(s.seatTube - s.topTubeDrop)).sub(new THREE.Vector3(...rear)).normalize();
    const u: P = [d.x, d.y, 0];
    return rimBrake(b, s, 'rear', add(add(rear, mul(u, s.R - s.tireW * 0.9)), [-0.026, 0.012, 0]), u, [-u[1], u[0], 0]);
  })();

  /* ---- Napęd ---- */
  const ringZ = 0.049, cogZ = 0.041;
  const big = Math.max(...s.chainrings);
  s.chainrings.forEach((t, i) => {
    const r = pitchR(t);
    const z = ringZ - i * 0.0075;
    if (s.directMount) {
      b.add('chainring', 'steel', plate(gear(t, r, r - 0.0085), [0, s.bb, z], 0.0026, { bevel: 0.0003 }));
      b.add('chainring', 'black', plate(ringWeb(r - 0.007), [0, s.bb, z + 0.001], 0.0034, { bevel: 0.0006, curveSegments: 40 }));
    } else if (s.roadGroup) b.add('chainring', i ? 'dark_steel' : 'black', plate(gear(t, r, r - (i ? 0.014 : 0.023)), [0, s.bb, z], i ? 0.0022 : 0.003, { bevel: 0.0004 }));
    else b.add('chainring', i ? 'dark_steel' : 'black', plate(gear(t, r, Math.max(0.03, r - 0.032), i ? null : { n: 8, r0: Math.max(0.038, r - 0.024), r1: r - 0.0095, fill: 0.72 }), [0, s.bb, z], 0.0022, { bevel: 0.0003 }));
  });
  const rBig = pitchR(big);
  if (s.roadGroup) roadSpider(b, s.bb, rad(s.crankAngle ?? -28), rBig, ringZ);
  else if (!s.directMount) for (let i = 0; i < 4; i++) {
    const a = rad(20 + i * 90);
    const tip: P = [Math.cos(a) * (rBig - 0.026), s.bb + Math.sin(a) * (rBig - 0.026), ringZ + 0.003];
    b.add('chainring', 'black', loft([{ p: [0, s.bb, 0.056], rx: 0.004, ry: 0.013 }, { p: tip, rx: 0.0028, ry: 0.0075 }], { seg: 12, exp: 3, up: [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), 0] }));
    b.add('chainring', 'alu', lathe([[0, 0.0045], [0.0042, 0.0045], [0.0042, 0]], tip, [0, 0, 1], 12));
  }
  const crankLen = 0.172;
  const ca = rad(s.crankAngle ?? -28);
  const pedal = (sign: number): P => [Math.cos(ca) * crankLen * sign, s.bb + Math.sin(ca) * crankLen * sign, (ebike ? 0.079 : 0.072) * sign];
  for (const sign of [1, -1]) {
    const id = sign > 0 ? 'crank_arm_right' : 'crank_arm_left';
    const end = pedal(sign);
    const z0 = 0.06 * sign;
    if (s.directMount || s.roadGroup) b.add(id, 'carbon', loft((s.roadGroup ? [[-0.15, 0.007, 0.012], [-0.1, 0.009, 0.0215], [0, 0.0105, 0.026], [0.2, 0.0098, 0.0235], [0.5, 0.0088, 0.0205], [0.85, 0.008, 0.0172], [1, 0.0074, 0.016], [1.08, 0.0055, 0.0105]] : [[-0.125, 0.007, 0.009], [-0.09, 0.0085, 0.0165], [0, 0.0095, 0.0205], [0.2, 0.0085, 0.0185], [0.5, 0.0075, 0.0165], [0.85, 0.007, 0.0145], [1, 0.0068, 0.0135], [1.07, 0.0055, 0.0085]]).map(([q, rx, ry]): Station => ({ p: lerp([0, s.bb, z0], end, q!), rx: rx!, ry })), { seg: 26, exp: 3.6, up: [-Math.sin(ca), Math.cos(ca), 0], samples: 36, smooth: true }),
      lathe([[0.008, 0.0098 * sign], [0.0125, 0.0098 * sign], [0.0135, 0.0085 * sign], [0.0135, 0]], [0, s.bb, z0], [0, 0, 1], 30));
    else b.add(id, 'carbon', loft([
      { p: lerp([0, s.bb, z0], [end[0], end[1], z0], -0.09), rx: 0.006, ry: 0.013 }, { p: [0, s.bb, z0], rx: 0.0095, ry: 0.0205 }, { p: lerp([0, s.bb, z0], end, 0.3), rx: 0.0075, ry: 0.0145 },
      { p: lerp([0, s.bb, z0], end, 0.8), rx: 0.0068, ry: 0.0125 }, { p: end, rx: 0.0068, ry: 0.0135 }, { p: lerp([0, s.bb, z0], end, 1.065), rx: 0.0055, ry: 0.0085 },
    ], { seg: 22, exp: 3.2, up: [-Math.sin(ca), Math.cos(ca), 0], samples: 26 }));
    b.add(id, s.directMount || s.roadGroup ? 'black' : 'alu', lathe([[0, 0.0098 * sign], [0.0095, 0.0098 * sign], [0.011, 0.008 * sign], [0.011, 0]], [0, s.bb, z0], [0, 0, 1], 24));
    if (s.clipPedals) clipPedal(b, end, sign); else pedals(b, s, end, sign);
  }

  const cogR = s.cogs.map(pitchR);
  s.cogs.forEach((t, i) => {
    const z = cogZ - (i - s.cogInUse) * 0.0038;
    const r = cogR[i]!;
    b.add('cassette', s.blackCassette ? (i === s.cogs.length - 1 ? 'alu' : 'dark_steel') : i > s.cogs.length - 3 ? 'dark_steel' : 'steel', plate(gear(t, r, Math.max(0.0165, r - 0.02), r > 0.05 ? { n: 9, r0: Math.max(0.022, r - 0.017), r1: r - 0.008, fill: 0.62 } : null), [rear[0], rear[1], z], 0.0018));
  });
  b.add('cassette', 'dark_steel', lathe([[0.013, 0.058], [0.0165, 0.058], [0.0175, 0.05], [0.0175, 0.012], [0.013, 0.012]], rear, [0, 0, 1], 28));

  const maxCog = Math.max(...cogR);
  const cage = Math.min(0.09, 0.03 + maxCog * 0.55);
  const up1: P2 = s.pulleys ? [rear[0] + s.pulleys[0][0], rear[1] + s.pulleys[0][1]] : [rear[0] + 0.012, rear[1] - maxCog - 0.021];
  const lo1: P2 = s.pulleys ? [rear[0] + s.pulleys[1][0], rear[1] + s.pulleys[1][1]] : [up1[0] + cage * 0.38, up1[1] - cage * 0.92];
  const path = beltPath([
    { c: [0, s.bb], r: rBig, s: -1 }, ...(s.singleSpeed ? [] : [{ c: lo1, r: 0.0205, s: -1 as const }, { c: up1, r: 0.0205, s: 1 as const }]), { c: [rear[0], rear[1]], r: cogR[s.cogInUse]!, s: -1 },
  ]);
  const zAt = (x: number) => THREE.MathUtils.clamp(cogZ + ((x - rear[0]) / -rear[0]) * (ringZ - cogZ), Math.min(cogZ, ringZ), ringZ);
  chain(b, resampleLoop(path, 0.0127), zAt);

  const hang: P = [rear[0] - 0.006, rear[1] - 0.03, 0.07];
  if (s.wireless) wirelessDerailleur(b, rear, up1, lo1, cogZ);
  else if (s.roadGroup) roadRearDerailleur(b, rear, up1, lo1, cogZ);
  else if (!s.singleSpeed) {
    b.add('rear_derailleur', 'black',
      loft([{ p: hang, rx: 0.009, ry: 0.011 }, { p: add(hang, [-0.014, -0.022, 0.008]), rx: 0.0125, ry: 0.0145 }, { p: add(hang, [-0.004, (up1[1] - hang[1]) * 0.7, 0.012]), rx: 0.0115, ry: 0.0135 }, { p: [up1[0], up1[1], cogZ + 0.017], rx: 0.0095, ry: 0.0145 }], { seg: 18, exp: 2.8, up: [1, 0, 0], samples: 20 }));
    b.add('rear_derailleur', 'alu', loft([{ p: add(hang, [-0.021, -0.026, 0.021]), rx: 0.0022, ry: 0.006 }, { p: [up1[0] - 0.012, up1[1] + 0.012, cogZ + 0.033], rx: 0.0022, ry: 0.006 }], { seg: 12, exp: 4, up: [1, 0, 0] }),
      lathe([[0, 0.006], [0.009, 0.006], [0.0105, 0.004], [0.0105, -0.006], [0, -0.006]], [up1[0], up1[1], cogZ + 0.026], [0, 0, 1], 24));
    b.add('rear_derailleur', 'accent', lathe([[0, 0.004], [0.0075, 0.004], [0.0085, 0.002], [0.0085, -0.004]], add(hang, [0, 0, 0.0085]), [0, 0, 1], 24));
    for (const z of [cogZ + 0.0068, cogZ - 0.0068]) b.add('rear_derailleur', 'alu', plate(capsule(up1, lo1, 0.0125, 0.0145, 0.72), [0, 0, z], 0.002, { bevel: 0.0003 }));
    for (const c of [up1, lo1]) {
      b.add('rear_derailleur', 'plastic', plate(gear(12, 0.0205, 0.004), [c[0], c[1], cogZ], 0.0024));
      b.add('rear_derailleur', 'steel', cyl([c[0], c[1], cogZ - 0.0085], [c[0], c[1], cogZ + 0.0085], 0.004, 0.004, 12));
    }
  }
  if (s.chainrings.length > 1 && s.roadGroup) roadFrontDerailleur(b, s.bb, ringZ);
  else if (s.chainrings.length > 1) {
    const f = seatAt(rBig + 0.012);
    const r = rBig + 0.007;
    const arc = (z: number) => {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, r + 0.013, rad(82), rad(122), false);
      sh.absarc(0, 0, r - 0.012, rad(128), rad(82), true);
      sh.closePath();
      return plate(sh, [0, s.bb, z], 0.0014, { curveSegments: 16 });
    };
    b.add('front_derailleur', 'alu', arc(ringZ + 0.0065), arc(ringZ - 0.0075));
    b.add('front_derailleur', 'black', loft([{ p: add(f, [0, 0.03, 0.012]), rx: 0.008, ry: 0.013 }, { p: add(f, [-0.004, 0.022, 0.03]), rx: 0.01, ry: 0.012 }, { p: [f[0] - 0.012, f[1] + 0.008, ringZ - 0.004], rx: 0.006, ry: 0.007 }], { seg: 14, samples: 10, exp: 3, up: [0, 1, 0] }),
      lathe([[0.0182, -0.007], [0.0215, -0.007], [0.0215, 0.007], [0.0182, 0.007]], add(f, [0.0, 0.03, 0]), seatDir, 28));
  }

  /* ---- Siodło ---- */
  const head = s.traced?.tubes.find((t) => t.part === 'seatpost')?.stations.at(-1)?.p;
  const postTop = head ? add(head, [0, 0.006, 0]) : seatAt(s.saddleHeight - 0.055);
  if (!head) b.add('seatpost', s.bar === 'swept' ? 'alu' : 'black', cyl(seatAt(s.seatTube - 0.03), postTop, 0.0153, 0.0153, 28));
  if (s.dropper) {
    const top = s.saddleHeight - 0.055 - 0.03;
    b.add('seatpost', 'black', cyl(seatAt(s.seatTube - 0.03), seatAt(top - 0.03), 0.0158, 0.0158, 32),
      lathe([[0.0153, 0], [0.0172, 0], [0.0182, 0.002], [0.0182, 0.026], [0.0172, 0.029], [0.0153, 0.03]], seatAt(top - 0.03), seatDir, 36));
  }
  b.add('seatpost', 'black', box(add(postTop, [0, 0.006, 0]), [0.046, 0.016, 0.034], { r: 0.005, rot: [0, 0, rad(-2)] }));
  b.add('seatpost', 'steel', cyl(add(postTop, [0.014, -0.012, 0]), add(postTop, [0.014, 0.018, 0]), 0.0028), cyl(add(postTop, [-0.014, -0.012, 0]), add(postTop, [-0.014, 0.018, 0]), 0.0028));
  if (!head) b.add('seatpost_clamp', 'accent', lathe([[0.0179, -0.0065], [0.0215, -0.0065], [0.0222, -0.005], [0.0222, 0.005], [0.0215, 0.0065], [0.0158, 0.0065], [0.0158, 0.004]], seatAt(s.seatTube + 0.001), seatDir, 36));
  if (head) b.add('seatpost_clamp', 'rubber', box(add(ttRear, [0.028, -0.012, 0]), [0.012, 0.016, 0.014], { r: 0.003 }));
  else b.add('seatpost_clamp', 'steel', cyl(add(seatAt(s.seatTube), [-0.024, -0.004, -0.009]), add(seatAt(s.seatTube), [-0.024, -0.004, 0.009]), 0.0034, 0.0034, 12));
  const saddleTop = add(seatAt(s.saddleHeight - 0.055), [0.012 + (s.saddleShift ?? 0), 0.048, 0]);
  if (s.cutoutSaddle) cutoutSaddle(b, saddleTop, add(postTop, [0, 0.01, 0]), s.saddleLength ?? 0.245);
  else saddle(b, s, saddleTop, add(postTop, [0, 0.012, 0]));

  /* ---- Kokpit ---- */
  const stemBase = add(htTop, mul(up, s.stemHeight ?? 0.042));
  if (s.stemHeight && s.stemHeight > 0.042 && s.stemHeight <= 0.065) b.add('headset', 'black', lathe([[0.0143, 0.0115], [0.0172, 0.0115], [0.0172, s.stemHeight - 0.019], [0.0143, s.stemHeight - 0.019]], htTop, up, 36));
  if ((s.stemHeight ?? 0) > 0.065) b.add('stem', 'alu', cyl(add(htTop, mul(up, 0.01)), stemBase, 0.0115, 0.0115, 24));
  const clamp = add(add(stemBase, mul(fwd, s.stem)), [0, s.bar === 'swept' ? 0.035 : 0, 0]);
  if (!s.integratedCockpit) {
    b.add('stem', 'black', lathe([[0.0145, -0.019], [0.0185, -0.019], [0.0195, -0.016], [0.0195, 0.016], [0.0185, 0.019], [0.0145, 0.019]], stemBase, up, 32),
      loft([{ p: stemBase, rx: 0.0165, ry: 0.0165 }, { p: lerp(stemBase, clamp, 0.55), rx: 0.0145, ry: 0.0135 }, { p: clamp, rx: 0.021, ry: 0.0175 }], { seg: 22, exp: 3, up: [0, 1, 0], samples: 12 }),
      lathe([[0.0162, -0.021], [0.0205, -0.021], [0.0205, 0.021], [0.0162, 0.021]], clamp, [0, 0, 1], 30));
    b.add('stem', 'steel', ...[-0.013, 0.013].flatMap((z) => [0.0125, -0.0125].map((y) => cyl(add(clamp, [0.012, y, z]), add(clamp, [0.0225, y, z]), 0.0028, 0.0028, 10))));
    b.add('headset', 'black', lathe([[0, 0.0275], [0.015, 0.0275], [0.0175, 0.025], [0.0175, 0.02], [0.0143, 0.02]], stemBase, up, 32));
  }
  const ends = s.integratedCockpit ? { ...integratedCockpit(b, htTop, clamp, s.barWidth), shifter: null } : cockpit(b, s, clamp);
  if (s.computerMount) computerMount(b, clamp);
  if (s.axleLever) axleLever(b, front, -legZ - 0.006);

  /* ---- Przewody ---- */
  const side: P = add(lerp(htBot, htTop, 0.55), [0.012, 0, 0]);
  const fl = ends.frontLever, rl = ends.rearLever;
  const loop = s.bar === 'drop' ? 0.05 : 0.085;
  // W kokpicie zintegrowanym przewody idą środkiem. Widać je tylko przy zaciskach i przy przerzutce.
  if (s.integratedCockpit) {
    b.add('front_brake_hose', 'plastic', tube([add(frontCal, [0.03, 0.05, -0.002]), add(frontCal, [0.012, 0.03, -0.006]), add(frontCal, [0.004, 0.008, 0.004])], 0.0026, { seg: 8 }));
    b.add('rear_brake_hose', 'plastic', tube([add(rearCal, [0.05, -0.034, 0.006]), add(rearCal, [0.028, -0.03, -0.004]), add(rearCal, [0.006, -0.02, 0.004])], 0.0026, { seg: 8 }));
    b.add('shift_cable', 'plastic', tube([[rear[0] + 0.002, rear[1] + 0.028, dz + 0.002], [rear[0] - 0.034, rear[1] + 0.05, dz + 0.012], [rear[0] - 0.066, rear[1] + 0.034, dz + 0.018], [rear[0] - 0.07, rear[1] - 0.004, dz + 0.018], add(hang, [-0.05, -0.002, 0.014])], 0.0023, { seg: 8, samples: 40 }));
  } else
  b.add('front_brake_hose', 'plastic', tube(s.brake === 'disc'
    ? [fl, add(lerp(fl, clamp, 0.5), [loop, 0.0, -0.005]), add(side, [0.075, -0.03, -0.04]), add(crown, [0.03, -0.07, -legZ - 0.012]), add(lerp(crown, front, 0.6), [-0.012, 0, -legZ - 0.02]), add(frontCal, [0.004, 0.045, -0.012]), frontCal]
    : [fl, add(lerp(fl, clamp, 0.5), [loop, 0.02, 0]), add(side, [0.09, 0.02, -0.02]), frontCal], 0.0026, { seg: 8 }));
  const dtIn = add(lerp(dtTop, dtBot, 0.08), [0, 0.012, 0.024]);
  if (!s.integratedCockpit) b.add('rear_brake_hose', 'plastic', tube([rl, add(lerp(rl, clamp, 0.5), [loop * 0.9, 0, 0.004]), add(side, [0.07, -0.02, 0.05]), dtIn], 0.0026, { seg: 8 }),
    tube(s.brake === 'disc' ? [[-0.05, s.bb + 0.012, -0.047], lerp([-0.05, s.bb + 0.012, -0.05], [rear[0], rear[1], -0.07], 0.5), add(rearCal, [0.05, -0.012, -0.012]), rearCal]
      : [add(seatAt(s.seatTube - 0.09), [-0.018, 0, 0.006]), add(rearCal, [0.02, 0.055, 0.02]), rearCal], 0.0026, { seg: 8 }));
  if (ends.shifter && !s.wireless) {
    b.add('shift_cable', 'plastic', tube([ends.shifter, add(lerp(ends.shifter, clamp, 0.5), [loop * 1.05, -0.012, 0.006]), add(side, [0.07, -0.05, 0.04]), add(dtIn, [-0.012, -0.018, 0.002])], 0.0023, { seg: 8 }),
      tube([add(lerp([-0.075, s.bb, 0.041], drop(dz), 0.7), [0, 0.008, 0.008]), [rear[0] - 0.035, rear[1] - 0.012, 0.085], add(hang, [-0.045, -0.03, 0.012]), add(hang, [-0.02, -0.035, 0.012])], 0.0023, { seg: 8 }));
  }

  extras(b, s, { front, rear, clamp, seatAt, dtTop, dtBot, up, fwd, stemBase, crown, postTop, BB, ttFront, ttRear });

  /* ---- Punkty obrotu ---- */
  for (const p of ['tire', 'rim', 'spokes', 'hub', 'disc']) { b.pivot(`front_${p}`, front); b.pivot(`rear_${p}`, rear); }
  for (const id of ['chainring', 'crank_arm_right', 'crank_arm_left', 'bottom_bracket', 'pedals', 'motor']) b.pivot(id, BB);
  b.pivot('cassette', rear);
  b.pivot('rear_derailleur', hang);
  for (const id of [forkId, 'headset', 'stem', 'handlebar', 'grips']) b.pivot(id, htTop);
  for (const id of ['saddle', 'seatpost', 'seatpost_clamp']) b.pivot(id, seatAt(s.seatTube));
  b.anchors = { front, rear, BB, clamp, frontCal, rearCal, dtMid: lerp(dtTop, dtBot, 0.5), hoodR: ends.rearLever, hoodL: ends.frontLever };
  return b;
}

function tracedFrame(b: BikeBuilder, f: TracedFrame, rear: P, dz: number) {
  for (const t of f.tubes) for (const sign of t.mirrored ? [1, -1] : [1]) {
    const st = t.stations.map((q): Station => ({ p: [q.p[0], q.p[1], t.mirrored ? Math.abs(q.p[2]) * sign : q.p[2]], rx: q.w / 2, ry: q.h / 2 }));
    const a = st[0]!.p, z = st.at(-1)!.p;
    const steep = Math.abs(z[1] - a[1]) > Math.abs(z[0] - a[0]) * 1.8;
    // Główka, widelec i sztyca mają przekrój leżący zawsze w płaszczyźnie roweru, także gdy rura skręca.
    if (['head_tube', 'front_fork', 'seatpost'].includes(t.part)) b.add(t.part, t.material ?? (t.part === 'seatpost' ? 'black' : 'paint'), loft(st.map((q): Station => ({ p: q.p, rx: q.ry!, ry: q.rx })), { seg: 34, exp: 2.7, up: [0, 0, 1], samples: st.length * 10, smooth: true }));
    else b.add(t.part, t.material ?? 'paint', loft(st, { seg: 30, exp: 2.5, up: steep ? [1, 0, 0] : [0, 1, 0], samples: st.length * 10, smooth: true }));
  }
  const stays = (['swingarm', 'chain_stays'] as const).find((p) => b.parts.has(p));
  if (stays) for (const sign of [1, -1]) b.add(stays, 'paint', dropout(rear, dz * sign));
  for (const [lo, hi] of f.cages) cage(b, lo, hi);
  for (const [lo, hi] of f.mounts ?? []) bottleMount(b, lo, hi);
  if (!f.suspension) return;
  const { pivot, linkTop, linkBottom, shockFront } = f.suspension;
  for (const z of [1, -1]) {
    b.add('rocker_link', 'paint', plate(capsule(linkTop, linkBottom, 0.0165, 0.0155, 0.86), [0, 0, 0.033 * z], 0.009, { bevel: 0.0015, curveSegments: 14 }));
    for (const [c, r, out] of [[linkTop, 0.0115, 0.039], [linkBottom, 0.0105, 0.039], [pivot, 0.0135, 0.043]] as const) {
      const o: P = [c[0], c[1], out * z];
      b.add('suspension_bearings', 'black', lathe([[0.0045, 0.001 * z], [r * 0.9, 0.001 * z], [r, -0.0008 * z], [r, -0.006 * z]], o, [0, 0, 1], 32));
      b.add('suspension_bearings', 'dark_steel', lathe([[0, -0.001 * z], [0.0046, -0.001 * z], [0.0046, 0.001 * z]], o, [0, 0, 1], 20));
    }
  }
  for (const c of [linkTop, linkBottom, pivot]) b.add('suspension_bearings', 'steel', cyl([c[0], c[1], -0.037], [c[0], c[1], 0.037], 0.006, 0.006, 18));
  for (const c of [shockFront, linkBottom]) b.add('shock_mounts', 'steel', cyl([c[0], c[1], -0.027], [c[0], c[1], 0.027], 0.0048, 0.0048, 16));
  for (const z of [1, -1]) b.add('shock_mounts', 'dark_steel', lathe([[0, 0.003 * z], [0.007, 0.003 * z], [0.008, 0.001 * z], [0.008, -0.004 * z]], [shockFront[0], shockFront[1], 0.026 * z], [0, 0, 1], 24));
  shock(b, [shockFront[0], shockFront[1], 0], [linkBottom[0], linkBottom[1], 0], 'black');
  b.pivot('rear_shock', [shockFront[0], shockFront[1], 0]);
  b.pivot('rocker_link', [linkTop[0], linkTop[1], 0]);
  for (const id of ['swingarm', 'suspension_bearings']) b.pivot(id, [pivot[0], pivot[1], 0]);
  b.pivot('shock_mounts', [shockFront[0], shockFront[1], 0]);
}

/** Środek zębatki mocowanej wprost na korbie: cztery szerokie okna i otwór na oś. */
function ringWeb(r: number) {
  const sh = new THREE.Shape();
  sh.absarc(0, 0, r, 0, Math.PI * 2, false);
  sh.holes.push(circlePath(0, 0, 0.0145));
  for (let i = 0; i < 4; i++) {
    const a = rad(i * 90 + 8), h = new THREE.Path();
    h.absarc(0, 0, r - 0.006, a, a + rad(66), false);
    h.absarc(0, 0, 0.026, a + rad(48), a + rad(18), true);
    h.closePath();
    sh.holes.push(h);
  }
  return sh;
}

/** Przerzutka z baterią. Położenia względem osi koła, odczytane ze zbliżenia napędu. */
function wirelessDerailleur(b: BikeBuilder, rear: P, up1: P2, lo1: P2, cogZ: number) {
  const id = 'rear_derailleur';
  const at = (x: number, y: number, z: number): P => [rear[0] + x, rear[1] + y, z];
  const bar = (p: [number, number, number, number, number][]) => loft(p.map(([x, y, z, w, d]): Station => ({ p: at(x, y, z), rx: d, ry: w })), { seg: 20, exp: 3, up: [1, 0, 0], samples: p.length * 8, smooth: true });
  // Mocowanie na osi i górny korpus.
  b.add(id, 'black', plate(capsule([0, 0], [0.012, -0.004], 0.0165, 0.012), at(0, 0, 0.079), 0.005, { bevel: 0.001 }), lathe([[0, 0.006], [0.01, 0.006], [0.0125, 0.003], [0.0125, -0.006]], at(-0.013, -0.029, 0.09), [0, 0, 1], 28));
  b.add(id, 'alu', plate(capsule([rear[0] - 0.002, rear[1] - 0.022], [rear[0] - 0.036, rear[1] - 0.026], 0.0125, 0.0085), [0, 0, 0.083], 0.013, { bevel: 0.0015 }));
  // Bateria za korpusem, z prążkami.
  const tilt: P = [0, 0, rad(-14)];
  b.add(id, 'plastic', box(at(-0.058, -0.042, 0.082), [0.024, 0.044, 0.024], { rot: tilt, r: 0.004 }));
  for (let i = -2; i <= 2; i++) b.add(id, 'black', box(at(-0.058 + i * 0.0018, -0.042 + i * 0.0072, 0.0945), [0.018, 0.0018, 0.0012], { rot: [0, 0, rad(28)], r: 0.0004 }));
  // Równoległobok: dwa jasne ramiona i ciemne wnętrze.
  b.add(id, 'alu', bar([[-0.036, -0.03, 0.091, 0.0062, 0.004], [-0.026, -0.052, 0.094, 0.0058, 0.0045], [-0.016, -0.074, 0.095, 0.0075, 0.005]]), bar([[-0.004, -0.032, 0.09, 0.0075, 0.0045], [-0.002, -0.056, 0.094, 0.0068, 0.005], [0.008, -0.078, 0.095, 0.0105, 0.0055], [0.02, -0.097, 0.092, 0.0085, 0.005]]));
  b.add(id, 'black', bar([[-0.02, -0.03, 0.08, 0.014, 0.005], [-0.01, -0.06, 0.084, 0.014, 0.006], [0.008, -0.09, 0.084, 0.015, 0.007]]));
  // Dolny korpus z silnikiem.
  b.add(id, 'black', box(at(0.032, -0.112, 0.08), [0.04, 0.046, 0.032], { rot: [0, 0, rad(18)], r: 0.011 }), lathe([[0, 0.019], [0.016, 0.018], [0.019, 0.014], [0.019, -0.016]], at(0.037, -0.108, 0.08), [0, 0, 1], 36));
  // Wózek i rolki.
  const body: P2 = [rear[0] + 0.033, rear[1] - 0.112];
  for (const [z, m] of [[cogZ + 0.0075, 'black'], [cogZ - 0.0075, 'dark_steel']] as const) b.add(id, m, plate(capsule(up1, body, 0.011, 0.012), [0, 0, z], 0.002, { bevel: 0.0004 }), plate(capsule(body, lo1, 0.011, 0.012, 0.8), [0, 0, z], 0.0026, { bevel: 0.0005 }));
  const guard = new THREE.Shape();
  guard.absarc(0, 0, 0.0305, rad(70), rad(285), false); guard.absarc(0, 0, 0.0245, rad(285), rad(70), true); guard.closePath();
  b.add(id, 'black', plate(guard, [lo1[0], lo1[1], cogZ + 0.0075], 0.0035, { bevel: 0.0006, curveSegments: 30 }));
  for (const c of [up1, lo1]) {
    b.add(id, 'plastic', plate(gear(c === lo1 ? 14 : 12, 0.0205, 0.004, { n: 6, r0: 0.0075, r1: 0.0145, fill: 0.66 }), [c[0], c[1], cogZ], 0.0024));
    b.add(id, 'steel', cyl([c[0], c[1], cogZ - 0.0095], [c[0], c[1], cogZ + 0.0098], 0.0042, 0.0042, 14));
  }
}

/** Pusty koszyk: podstawa na rurze, szerokie ramiona i łuk podpierający bidon od dołu. */
function cage(b: BikeBuilder, lo: P2, hi: P2) {
  const len = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
  const d: P = [(hi[0] - lo[0]) / len, (hi[1] - lo[1]) / len, 0];
  // Koszyk otwiera się do środka ramy, czyli w stronę drugiej rury.
  const n: P = lo[0] > 0.02 && d[0] > 0.2 ? [-d[1], d[0], 0] : [d[1], -d[0], 0];
  const at = (h: number, out: number, z: number): P => [lo[0] + d[0] * h * len + n[0] * out, lo[1] + d[1] * h * len + n[1] * out, z];
  b.add('bottle_cage', 'plastic', loft([{ p: at(0, 0.002, 0), rx: 0.011, ry: 0.003 }, { p: at(0.5, 0.004, 0), rx: 0.014, ry: 0.0035 }, { p: at(1, 0.002, 0), rx: 0.01, ry: 0.003 }], { seg: 14, exp: 4, up: n, samples: 12 }));
  const band = (p: [number, number, number, number][]) => b.add('bottle_cage', 'plastic', loft(p.map(([h, out, z, w]): Station => ({ p: at(h, out, z), rx: 0.0022, ry: w })), { seg: 16, exp: 4, up: d, samples: p.length * 8, smooth: true }));
  for (const z of [1, -1]) {
    band([[0.5, 0.006, 0.01 * z, 0.016], [0.66, 0.018, 0.031 * z, 0.014], [0.9, 0.043, 0.0385 * z, 0.012], [0.74, 0.066, 0.029 * z, 0.011], [0.4, 0.078, 0.01 * z, 0.01]]);
    band([[0.04, 0.004, 0.006 * z, 0.01], [0.05, 0.016, 0.03 * z, 0.01], [0.12, 0.045, 0.0385 * z, 0.009], [0.26, 0.07, 0.022 * z, 0.009], [0.34, 0.078, 0.002 * z, 0.009]]);
  }
}

/** Zawieszenie z łącznikiem na rurze podsiodłowej i damperem opartym o rurę dolną. */
function fullSuspension(b: BikeBuilder, r: { BB: P; rear: P; seatAt: (d: number) => P; seatDir: P; dtTop: P; dtBot: P; dz: number }) {
  const main = r.seatAt(0.074);
  const link = r.seatAt(0.292);
  const linkRear = add(link, [-0.054, 0.016, 0]);
  const shockTop = add(link, [0.088, 0.012, 0]);
  const dtAt = lerp(r.dtBot, r.dtTop, 0.17);
  const d = Math.hypot(r.dtTop[0] - r.dtBot[0], r.dtTop[1] - r.dtBot[1]);
  const n: P = [-(r.dtTop[1] - r.dtBot[1]) / d, (r.dtTop[0] - r.dtBot[0]) / d, 0];
  const shockBot = add(dtAt, mul(n, 0.042));
  const horst = add(r.rear, [0.046, -0.004, 0]);
  const pin = (id: string, mat: string, c: P, half: number, rr: number) => b.add(id, mat, cyl(add(c, [0, 0, -half]), add(c, [0, 0, half]), rr, rr, 20));

  for (const z of [1, -1]) {
    b.add('swingarm', 'paint',
      loft([
        { p: add(main, [0.004, 0, 0.033 * z]), rx: 0.0075, ry: 0.017 }, { p: add(main, [-0.052, -0.024, 0.0385 * z]), rx: 0.0062, ry: 0.0145 },
        { p: [r.rear[0] * 0.55, r.rear[1] - 0.022, 0.049 * z], rx: 0.0072, ry: 0.0125 }, { p: add(horst, [0, 0, r.dz * z]), rx: 0.0065, ry: 0.0115 },
      ], { seg: 18, exp: 2.8, up: [0, 1, 0], samples: 24 }),
      loft([
        { p: add(linkRear, [0, 0, 0.0325 * z]), rx: 0.0058, ry: 0.0115 }, { p: add(lerp(linkRear, r.rear, 0.25), [0, 0.004, 0.0425 * z]), rx: 0.0058, ry: 0.0095 },
        { p: add(lerp(linkRear, r.rear, 0.65), [0, 0.004, 0.056 * z]), rx: 0.0058, ry: 0.0088 }, { p: add(r.rear, [0.004, 0.009, r.dz * z]), rx: 0.0058, ry: 0.0095 },
      ], { seg: 16, exp: 2.6, up: [0, 1, 0], samples: 22 }),
      dropout(r.rear, r.dz * z));
    // Płyta łącznika: trzy punkty obrotu i otwór odciążający.
    const sh = new THREE.Shape();
    const [q, c, f] = [linkRear, link, shockTop].map((p): P2 => [p[0] - link[0], p[1] - link[1]]) as [P2, P2, P2];
    sh.moveTo(q[0] - 0.013, q[1]);
    sh.bezierCurveTo(q[0] - 0.013, q[1] - 0.017, q[0] + 0.02, q[1] - 0.02, c[0] - 0.012, c[1] - 0.017);
    sh.bezierCurveTo(c[0] + 0.012, c[1] - 0.026, f[0] - 0.03, f[1] - 0.02, f[0], f[1] - 0.0125);
    sh.bezierCurveTo(f[0] + 0.017, f[1] - 0.01, f[0] + 0.016, f[1] + 0.013, f[0], f[1] + 0.0125);
    sh.bezierCurveTo(f[0] - 0.03, f[1] + 0.014, c[0] + 0.02, c[1] + 0.03, c[0], c[1] + 0.027);
    sh.bezierCurveTo(c[0] - 0.02, c[1] + 0.03, q[0] - 0.013, q[1] + 0.022, q[0] - 0.013, q[1]);
    sh.holes.push(circlePath(0.045, 0.006, 0.0085));
    b.add('rocker_link', 'black', plate(sh, add(link, [0, 0, 0.0235 * z]), 0.0062, { bevel: 0.0008, curveSegments: 12 }));
    for (const [c2, z2, rr] of [[main, 0.0415, 0.0135], [link, 0.0275, 0.0125], [linkRear, 0.0395, 0.0095], [horst, r.dz + 0.0075, 0.0092]] as const) {
      const o = add(c2, [0, 0, (z2 + 0.0005) * z]);
      b.add('suspension_bearings', 'steel', lathe([[rr * 0.62, -0.003 * z], [rr, -0.003 * z], [rr, 0.0028 * z], [rr * 0.62, 0.0028 * z], [rr * 0.62, -0.003 * z]], o, [0, 0, 1], 32));
      b.add('suspension_bearings', 'accent', lathe([[0.0026, 0.0042 * z], [rr * 0.55, 0.0042 * z], [rr * 0.62, 0.003 * z], [rr * 0.62, -0.003 * z], [0, -0.003 * z]], o, [0, 0, 1], 28));
    }
    b.add('shock_mounts', 'dark_steel', plate(capsule([shockBot[0], shockBot[1]], [dtAt[0] + n[0] * 0.012, dtAt[1] + n[1] * 0.012], 0.0115, 0.02), [0, 0, 0.0185 * z], 0.0055, { bevel: 0.0006 }));
    for (const [p, h] of [[shockTop, 0.0275], [shockBot, 0.022]] as const) b.add('shock_mounts', 'steel', lathe([[0, 0.004 * z], [0.0062, 0.004 * z], [0.0075, 0.0025 * z], [0.0075, 0]], add(p, [0, 0, h * z]), [0, 0, 1], 20));
  }
  b.add('swingarm', 'paint', box(add(main, [-0.036, -0.014, 0]), [0.014, 0.03, 0.074], { r: 0.005, rot: [0, 0, rad(12)] }));
  b.add('rocker_link', 'black', cyl(add(link, [-0.034, 0.013, -0.022]), add(link, [-0.034, 0.013, 0.022]), 0.0065, 0.0065, 16));
  // Osie leżą wewnątrz rury podsiodłowej i wahacza.
  pin('suspension_bearings', 'steel', main, 0.04, 0.0065);
  pin('suspension_bearings', 'steel', link, 0.027, 0.0055);
  pin('suspension_bearings', 'steel', linkRear, 0.039, 0.0045);
  pin('shock_mounts', 'steel', shockTop, 0.028, 0.0042);
  pin('shock_mounts', 'steel', shockBot, 0.0225, 0.0042);

  shock(b, shockTop, shockBot, 'gold');
  b.pivot('rear_shock', shockTop);
  b.pivot('rocker_link', link);
  b.pivot('swingarm', main);
  b.pivot('suspension_bearings', main);
  b.pivot('shock_mounts', shockBot);
}

function shock(b: BikeBuilder, shockTop: P, shockBot: P, rod: 'gold' | 'black') {
  const len = Math.hypot(shockBot[0] - shockTop[0], shockBot[1] - shockTop[1]);
  const ax: P = [(shockBot[0] - shockTop[0]) / len, (shockBot[1] - shockTop[1]) / len, 0];
  for (const p of [shockTop, shockBot]) b.add('rear_shock', 'black', lathe([[0.0062, -0.0125], [0.0115, -0.0125], [0.0115, 0.0125], [0.0062, 0.0125], [0.0062, -0.0125]], p, [0, 0, 1], 28));
  b.add('rear_shock', 'black', lathe([[0, 0.009], [0.0125, 0.01], [0.0195, 0.016], [0.0222, 0.022], [0.0222, len * 0.56], [0.0208, len * 0.575], [0.0095, len * 0.58]], shockTop, ax, 40),
    lathe([[0, len - 0.009], [0.012, len - 0.01], [0.0165, len - 0.018], [0.0165, len - 0.036], [0.013, len - 0.042], [0, len - 0.042]], shockTop, ax, 36));
  b.add('rear_shock', rod, cyl(add(shockTop, mul(ax, len * 0.5)), add(shockTop, mul(ax, len - 0.04)), 0.0128, 0.0128, 28));
  b.add('rear_shock', 'accent', lathe([[0.0223, len * 0.3], [0.0227, len * 0.3], [0.0227, len * 0.36], [0.0223, len * 0.36]], shockTop, ax, 40),
    cyl(add(shockBot, add(mul(ax, -0.026), [0, 0, 0.0155])), add(shockBot, add(mul(ax, -0.026), [0, 0, 0.0215])), 0.0062, 0.0062, 18));
  b.add('rear_shock', 'alu', cyl(add(shockTop, add(mul(ax, 0.034), [0.02 * -ax[1], 0.02 * ax[0], 0])), add(shockTop, add(mul(ax, 0.034), [0.031 * -ax[1], 0.031 * ax[0], 0])), 0.0042, 0.0042, 14));
}

function dropout(c: P, z: number): Piece {
  const sh = capsule([c[0] - 0.001, c[1] - 0.002], [c[0] + 0.024, c[1] - 0.004], 0.0145, 0.0095);
  sh.holes.push(circlePath(c[0], c[1], 0.006));
  return plate(sh, [0, 0, z], 0.007, { bevel: 0.0008 });
}

function wheel(b: BikeBuilder, s: BikeSpec, side: 'front' | 'rear', c: P, half: number) {
  const id = (p: string) => `${side}_${p}`;
  const w = s.tireW / 2;
  const mid = s.R - w * 1.02;
  const prof: P2[] = [];
  for (let i = 0; i <= 20; i++) { const a = rad(-138 + i * 13.8); prof.push([mid + Math.cos(a) * w * 1.02, Math.sin(a) * w]); }
  const inner = prof.slice().reverse().map(([r, z]): P2 => [r - (r - mid) * 0.16, z * 0.84]);
  b.add(id('tire'), 'rubber', lathe([...prof, ...inner, prof[0]!], c, [0, 0, 1], 96, 50));
  // Przekrój zamknięty od spodu, żeby strona zewnętrzna była jednoznaczna także przy szerokim pasku.
  if (s.sidewall && s.tread === 'knob') for (const z of [1, -1]) {
    const band = (k: number) => [-0.62, -0.4, -0.2, -0.05, 0.1].map((q): P2 => [mid + Math.sin(q * 1.6) * w * k, Math.cos(q * 1.6) * w * k * z]);
    const outer = band(1.035);
    b.add(id('tire'), 'sidewall', lathe([...outer, ...band(0.9).reverse(), outer[0]!], c, [0, 0, 1], 96, 50));
  } else if (s.sidewall) for (const z of [1, -1]) b.add(id('tire'), 'sidewall', lathe([-0.3, -0.05, 0.2, 0.42].map((q): P2 => [mid + Math.sin(q * 1.6) * w * 1.04, Math.cos(q * 1.6) * w * 1.035 * z]), c, [0, 0, 1], 96, 60));
  if (s.tread !== 'slick') {
    const rows = s.tread === 'knob' && s.sidewall ? [-60, -42, -21, 0, 21, 42, 60] : s.tread === 'knob' ? [-52, -26, 0, 26, 52] : [-38, -19, 0, 19, 38];
    const n = s.tread === 'knob' ? (s.sidewall ? 84 : 62) : 92;
    const size: P = s.tread === 'knob' ? (s.sidewall ? [0.0066, 0.0118, 0.0102] : [0.0052, 0.011, 0.0092]) : [0.0022, 0.0085, 0.0055];
    const knob = new THREE.BoxGeometry(...size).toNonIndexed();
    const all: number[] = [], norm: number[] = [];
    const m = new THREE.Matrix4(), q = new THREE.Vector3();
    rows.forEach((deg, ri) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + (ri % 2) * 0.5) / n) * Math.PI * 2;
        const e = rad(deg);
        m.makeTranslation(...c).multiply(new THREE.Matrix4().makeRotationZ(a)).multiply(new THREE.Matrix4().makeTranslation(mid, 0, 0)).multiply(new THREE.Matrix4().makeRotationY(-e)).multiply(new THREE.Matrix4().makeTranslation(w * 1.01 + size[0] * 0.25, 0, 0));
        const p = knob.getAttribute('position'), nn = knob.getAttribute('normal');
        for (let j = 0; j < p.count; j++) {
          q.fromBufferAttribute(p, j).applyMatrix4(m); all.push(q.x, q.y, q.z);
          q.fromBufferAttribute(nn, j).transformDirection(m); norm.push(q.x, q.y, q.z);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    b.add(id('tire'), 'rubber', { geometry: g, outline: [] });
  }
  const ro = s.R - s.tireW * 0.84, rw = s.rimW / 2, d = s.rimDepth;
  b.add(id('rim'), s.bar === 'swept' ? 'alu' : 'carbon', lathe([[ro, -rw], [ro + 0.002, -rw + 0.002], [ro - 0.004, -rw + 0.005], [ro - 0.004, rw - 0.005], [ro + 0.002, rw - 0.002], [ro, rw], [ro - d * 0.45, rw * 0.95], [ro - d, rw * 0.3], [ro - d, -rw * 0.3], [ro - d * 0.45, -rw * 0.95], [ro, -rw]], c, [0, 0, 1], 96, 40));
  const va = rad(side === 'front' ? 112 : 64);
  const vp = (r: number): P => [c[0] + Math.cos(va) * r, c[1] + Math.sin(va) * r, 0];
  b.add(id('rim'), 'brass', cyl(vp(ro - d), vp(ro - d - 0.03), 0.0029, 0.0026, 10));
  const count = s.spokes ?? 28;
  const rFl = side === 'front' ? 0.0235 : 0.027;
  const flZ = side === 'front' ? [0.027, -0.03] : [0.013, -0.031];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.05;
    const sd = i % 2;
    const lead = i % 4 < 2 ? 1 : -1;
    const ha = a + lead * rad(72);
    const h: P = [c[0] + Math.cos(ha) * rFl, c[1] + Math.sin(ha) * rFl, flZ[sd]!];
    const e: P = [c[0] + Math.cos(a) * (ro - d - 0.001), c[1] + Math.sin(a) * (ro - d - 0.001), sd ? -0.002 : 0.002];
    const sp = cyl(h, e, 0.00105, 0.00105, 6);
    sp.outline = [{ t: 'line', p: [[h[0], h[1]], [e[0], e[1]]], w: 0.0024, z: 0 }];
    const np = cyl(lerp(e, h, 0.05), e, 0.0016, 0.0022, 6);
    np.outline = [];
    b.add(id('spokes'), 'steel', sp);
    b.add(id('spokes'), 'brass', np);
  }
  b.add(id('hub'), 'black', lathe([[0.0085, -half], [0.0125, -half], [0.0125, -half + 0.008], [0.0165, flZ[1]! - 0.004], [rFl + 0.0035, flZ[1]! - 0.0022], [rFl + 0.0035, flZ[1]! + 0.0022], [0.0135, flZ[1]! + 0.012], [0.0135, flZ[0]! - 0.01], [rFl + 0.0035, flZ[0]! - 0.0022], [rFl + 0.0035, flZ[0]! + 0.0022], [0.0135, flZ[0]! + 0.004], [0.0125, half], [0.0085, half], [0.0085, -half]], c, [0, 0, 1], 40, 28));
  const ax = side === 'front' ? half + 0.02 : half + 0.013;
  b.add(id('hub'), 'steel', cyl([c[0], c[1], -ax], [c[0], c[1], ax], 0.0062, 0.0062, 18), lathe([[0, -ax - 0.003], [0.0095, -ax - 0.003], [0.0105, -ax], [0.0105, -ax + 0.004], [0, -ax + 0.004]], c, [0, 0, 1], 24));
}

function discBrake(b: BikeBuilder, s: BikeSpec, side: 'front' | 'rear', c: P, z: number, ang: number): P {
  const r = s.rotor / 2;
  if (s.finRotors) finRotor(b, side, c, z, r);
  else {
    const sh = new THREE.Shape();
    for (let i = 0; i <= 144; i++) { const a = (i / 144) * Math.PI * 2; const q = r + Math.cos(a * 12) * 0.0016; if (i) sh.lineTo(Math.cos(a) * q, Math.sin(a) * q); else sh.moveTo(q, 0); }
    const band = 0.0155;
    sh.holes.push(circlePath(0, 0, r - band));
    for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; const q = r - 0.0045 - (i % 3) * 0.0036; sh.holes.push(circlePath(Math.cos(a) * q, Math.sin(a) * q, 0.0017)); }
    const rot = plate(sh, [c[0], c[1], z], 0.0018, { curveSegments: 40 });
    rot.outline = [{ t: 'ring', c: [c[0], c[1]], r: r - band / 2, w: band, z }];
    b.add(`${side}_disc`, 'polished', rot);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add(`${side}_disc`, 'black', loft([{ p: [c[0] + Math.cos(a) * 0.02, c[1] + Math.sin(a) * 0.02, z], rx: 0.0011, ry: 0.0065 }, { p: [c[0] + Math.cos(a + 0.34) * (r - band + 0.002), c[1] + Math.sin(a + 0.34) * (r - band + 0.002), z], rx: 0.0011, ry: 0.0042 }], { seg: 8, exp: 5, up: [-Math.sin(a), Math.cos(a), 0] }));
    }
    b.add(`${side}_disc`, 'black', lathe([[0.0135, z - 0.0035], [0.0225, z - 0.0035], [0.0235, z - 0.001], [0.0235, z + 0.002], [0.0135, z + 0.002], [0.0135, z - 0.0035]], [c[0], c[1], 0], [0, 0, 1], 36));
  }

  const dir: P = [Math.cos(ang), Math.sin(ang), 0];
  const at = (q: number, dzz: number): P => [c[0] + dir[0] * q, c[1] + dir[1] * q, z + dzz];
  const rz: P = [0, 0, ang];
  const q = r - 0.007;
  b.add(`${side}_brake_caliper`, 'black',
    box(at(q + 0.004, 0.0145), [0.031, 0.056, 0.0125], { rot: rz, r: 0.005 }), box(at(q + 0.004, -0.0145), [0.031, 0.056, 0.0135], { rot: rz, r: 0.005 }),
    box(add(at(q + 0.0165, 0), [-dir[1] * 0.021, dir[0] * 0.021, 0]), [0.012, 0.012, 0.024], { rot: rz, r: 0.003 }), box(add(at(q + 0.0165, 0), [dir[1] * 0.021, -dir[0] * 0.021, 0]), [0.012, 0.012, 0.024], { rot: rz, r: 0.003 }));
  b.add(`${side}_brake_caliper`, 'accent', lathe([[0, -0.0225], [0.0095, -0.0225], [0.0105, -0.0205], [0.0105, -0.018]], [at(q + 0.002, 0)[0], at(q + 0.002, 0)[1], z], [0, 0, 1], 24));
  for (const t of [1, -1]) b.add(`${side}_brake_caliper`, 'steel', cyl(add(at(q + 0.012, 0.018), [-dir[1] * 0.031 * t, dir[0] * 0.031 * t, 0]), add(at(q + 0.012, -0.022), [-dir[1] * 0.031 * t, dir[0] * 0.031 * t, 0]), 0.0036, 0.0036, 12));
  for (const sg of [1, -1]) {
    b.add(`${side}_brake_pads`, 'pad', box(at(q - 0.002, 0.0029 * sg), [0.018, 0.03, 0.0032], { rot: rz, r: 0.0008 }));
    b.add(`${side}_brake_pads`, 'steel', box(at(q + 0.001, 0.0055 * sg), [0.026, 0.033, 0.0018], { rot: rz, r: 0.0005 }), box(at(q + 0.0235, 0.0055 * sg), [0.022, 0.015, 0.0018], { rot: rz, r: 0.0005 }));
    for (let i = -1; i <= 1; i++) b.add(`${side}_brake_pads`, 'alu', box(add(at(q + 0.029, 0.0085 * sg), [-dir[1] * 0.0045 * i, dir[0] * 0.0045 * i, 0]), [0.015, 0.0016, 0.0055], { rot: rz, r: 0.0004 }));
  }
  return at(q + 0.02, -0.018);
}

function rimBrake(b: BikeBuilder, s: BikeSpec, side: 'front' | 'rear', top: P, up: P, out: P): P {
  const at = (u: number, o: number, z: number): P => add(add(top, mul(up, u)), add(mul(out, o), [0, 0, z]));
  if (s.rimBrake === 'caliper') {
    const id = `${side}_brake_caliper`;
    const over = s.tireW * 0.9 + 0.014;
    for (const z of [1, -1]) {
      b.add(id, 'alu', loft([{ p: at(over, 0.012, -0.006 * z), rx: 0.0055, ry: 0.0085 }, { p: at(over - 0.004, 0.013, 0.021 * z), rx: 0.005, ry: 0.0085 }, { p: at(over - 0.022, 0.011, 0.032 * z), rx: 0.0045, ry: 0.0075 }, { p: at(-0.008, 0.004, 0.027 * z), rx: 0.004, ry: 0.0065 }], { seg: 14, exp: 3, up: out, samples: 18 }));
      b.add(`${side}_brake_pads`, 'rubber', loft([-0.026, 0, 0.026].map((t): Station => ({ p: at(-0.008, t, 0.0185 * z), rx: 0.0048, ry: 0.0045 })), { seg: 12, exp: 3, up, samples: 8 }));
      b.add(`${side}_brake_pads`, 'steel', cyl(at(-0.008, 0, 0.02 * z), at(-0.008, 0, 0.033 * z), 0.003, 0.003, 10));
    }
    b.add(id, 'steel', cyl(at(over, -0.012, 0), at(over, 0.024, 0), 0.0042, 0.0042, 14));
    b.add(id, 'alu', loft([{ p: at(over - 0.004, 0.013, -0.022), rx: 0.004, ry: 0.006 }, { p: at(over + 0.016, 0.013, -0.032), rx: 0.0035, ry: 0.005 }], { seg: 12, exp: 3, up: out }));
    return at(over + 0.016, 0.013, -0.032);
  }
  const padId = s.mergedPads ? `${side}_brake_caliper` : `${side}_brake_pads`;
  for (const z of [1, -1]) {
    b.add(`${side}_brake_caliper`, 'alu', loft([{ p: at(-0.035, -0.004, 0.043 * z), rx: 0.0075, ry: 0.0085 }, { p: at(0.012, 0, 0.04 * z), rx: 0.0055, ry: 0.0085 }, { p: at(0.062, 0.004, 0.03 * z), rx: 0.004, ry: 0.007 }, { p: at(0.074, 0.004, 0.022 * z), rx: 0.0035, ry: 0.006 }], { seg: 14, exp: 3, up: out, samples: 14 }));
    b.add(`${side}_brake_caliper`, 'steel', cyl(at(-0.035, -0.02, 0.043 * z), at(-0.035, 0.008, 0.043 * z), 0.0045, 0.0045, 14));
    b.add(padId, 'rubber', loft([-0.028, -0.01, 0.01, 0.028].map((t): Station => ({ p: at(-0.004 - Math.abs(t) * 0.12, t * 1 - 0.022, 0.0215 * z), rx: 0.0055, ry: 0.0048 })), { seg: 12, exp: 3, up, samples: 8 }));
    b.add(padId, 'steel', cyl(at(-0.002, -0.022, 0.026 * z), at(-0.002, -0.006, 0.046 * z), 0.003, 0.003, 10));
  }
  b.add(`${side}_brake_caliper`, 'steel', cyl(at(0.072, 0.004, -0.024), at(0.072, 0.004, 0.024), 0.0012, 0.0012, 6), tube([at(0.072, 0.004, 0.024), at(0.082, 0.006, 0.034), at(0.1, 0.01, 0.03), at(0.112, 0.012, 0.012)], 0.0024, { seg: 8 }));
  return at(0.112, 0.012, 0.012);
}

function chain(b: BikeBuilder, pts: P2[], zAt: (x: number) => number) {
  const plateShape = (r: number) => { const g = new THREE.ExtrudeGeometry(capsule([-0.00635, 0], [0.00635, 0], r, r, 0.74), { depth: 0.0009, bevelEnabled: false, curveSegments: 4 }); g.translate(0, 0, -0.00045); g.deleteAttribute('uv'); return g; };
  const outer = plateShape(0.0043), inner = plateShape(0.0041);
  const roller = new THREE.CylinderGeometry(0.0038, 0.0038, 0.0042, 8).rotateX(Math.PI / 2).toNonIndexed();
  const pin = new THREE.CylinderGeometry(0.0018, 0.0018, 0.0068, 6).rotateX(Math.PI / 2).toNonIndexed();
  const pos: number[] = [], nor: number[] = [];
  const q = new THREE.Vector3(), m = new THREE.Matrix4();
  const push = (g: THREE.BufferGeometry, x: number, y: number, z: number, a: number) => {
    m.makeRotationZ(a).setPosition(x, y, z);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let j = 0; j < p.count; j++) { q.fromBufferAttribute(p, j).applyMatrix4(m); pos.push(q.x, q.y, q.z); q.fromBufferAttribute(n, j).transformDirection(m); nor.push(q.x, q.y, q.z); }
  };
  pts.forEach((p, i) => {
    const n = pts[(i + 1) % pts.length]!;
    const x = (p[0] + n[0]) / 2, y = (p[1] + n[1]) / 2, a = Math.atan2(n[1] - p[1], n[0] - p[0]), z = zAt(x);
    const o = i % 2 ? 0.0027 : 0.0017;
    push(i % 2 ? outer : inner, x, y, z + o, a);
    push(i % 2 ? outer : inner, x, y, z - o, a);
    push(roller, p[0], p[1], zAt(p[0]), a);
    push(pin, p[0], p[1], zAt(p[0]), a);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  b.add('chain', 'chain', { geometry: g, outline: [{ t: 'line', p: [...pts, pts[0]!], w: 0.008, z: 0.05 }] });
}

function pedals(b: BikeBuilder, s: BikeSpec, end: P, sign: number) {
  const c = add(end, [0, 0, 0.066 * sign]);
  b.add('pedals', 'steel', cyl(end, add(end, [0, 0, 0.112 * sign]), 0.0062, 0.0045, 16));
  if (s.bar === 'drop') {
    b.add('pedals', 'black', loft([{ p: add(c, [-0.046, 0, 0]), rx: 0.017, ry: 0.0055 }, { p: add(c, [-0.015, 0, 0]), rx: 0.03, ry: 0.0095 }, { p: add(c, [0.02, 0, 0]), rx: 0.025, ry: 0.0085 }, { p: add(c, [0.05, 0.002, 0]), rx: 0.013, ry: 0.0055 }], { seg: 18, exp: 3, up: [0, 1, 0], samples: 14 }));
    return;
  }
  const mat = s.bar === 'swept' ? 'plastic' : 'black';
  b.add('pedals', mat, box(add(c, [0.044, 0, 0]), [0.014, 0.015, 0.094], { r: 0.004 }), box(add(c, [-0.044, 0, 0]), [0.014, 0.015, 0.094], { r: 0.004 }), box(c, [0.026, 0.0175, 0.1], { r: 0.005 }),
    ...[-0.043, 0, 0.043].map((z) => box(add(c, [0, 0, z]), [0.092, 0.012, 0.009], { r: 0.003 })));
  if (mat === 'black') for (const x of [0.044, -0.044]) for (const z of [-0.036, 0, 0.036]) for (const y of [1, -1]) b.add('pedals', 'steel', cyl(add(c, [x, 0.007 * y, z]), add(c, [x, 0.0112 * y, z]), 0.0017, 0.0017, 6));
}

function saddle(b: BikeBuilder, s: BikeSpec, top: P, rails: P) {
  const wide = s.bar === 'swept' ? 1.28 : 1;
  const long = (s.saddleLength ?? 0.28) / 0.28;
  const st: [number, number, number, number][] = [
    [0.142, -0.022, 0.012, 0.011], [0.128, -0.007, 0.018, 0.018], [0.08, -0.003, 0.021, 0.02], [0.03, -0.004, 0.026 * wide, 0.02], [-0.02, -0.004, 0.042 * wide, 0.02], [-0.07, 0, 0.063 * wide, 0.021], [-0.105, 0.005, 0.068 * wide, 0.021], [-0.128, 0.006, 0.056 * wide, 0.016], [-0.138, 0.002, 0.036 * wide, 0.008],
  ];
  // Spód skorupy jest spłaszczony, więc przekrój przycinamy od dołu.
  const p = loft(st.map(([x, y, rx, ry]) => ({ p: add(top, [x * long, y - 0.006, 0]), rx, ry })), { seg: 30, exp: 2.3, up: [0, 1, 0], samples: 34 });
  const a = p.geometry.getAttribute('position');
  for (let i = 0; i < a.count; i++) { const dy = a.getY(i) - (top[1] - 0.008); const edge = Math.min(1, Math.abs(a.getZ(i)) / 0.07); a.setY(i, top[1] - 0.008 + (dy < 0 ? dy * 0.45 : dy) - edge * edge * 0.012); }
  p.geometry.computeVertexNormals();
  p.outline = [hullOutline(p.geometry)];
  b.add('saddle', s.bar === 'swept' ? 'leather' : 'saddle', p);
  for (const z of [0.022, -0.022]) b.add('saddle', 'steel', tube([add(top, [0.115 * long, -0.016, z * 0.35]), [rails[0] + 0.062, rails[1] - 0.001, z * 0.9], [rails[0] + 0.02, rails[1], z], [rails[0] - 0.03, rails[1], z], [rails[0] - 0.062, rails[1] + 0.004, z * 1.1], add(top, [-0.112 * long, -0.016, z * 1.5])], 0.0036, { seg: 10 }));
}

function cockpit(b: BikeBuilder, s: BikeSpec, C: P): { frontLever: P; rearLever: P; shifter: P | null } {
  const half = s.barWidth / 2;
  const curveOf = (pts: P[]) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...add(C, p))), false, 'centripetal');
  const range = (c: THREE.Curve<THREE.Vector3>, a: number, z: number, n: number) => Array.from({ length: n + 1 }, (_, i) => c.getPointAt(a + ((z - a) * i) / n).toArray() as P);
  const mir = (l: P[]) => l.map(mirror);
  let shifter: P | null = null;
  let frontLever: P = [0, 0, 0], rearLever: P = [0, 0, 0];

  if (s.bar === 'drop') {
    const h = half - 0.012;
    const c = curveOf([[0, 0, 0], [0, 0, h * 0.62], [0.004, 0, h * 0.86], [0.04, -0.002, h * 0.985], [0.078, -0.014, h], [0.092, -0.052, h + 0.004], [0.07, -0.103, h + 0.008], [0.02, -0.124, h + 0.011], [-0.04, -0.128, h + 0.013]]);
    for (const m of [false, true]) {
      const g = (l: P[]) => (m ? mir(l) : l);
      const side = m ? 'front' : 'rear';
      b.add('handlebar', 'black', loft(g(range(c, 0, 1, 44)).map((p, i) => ({ p, rx: i < 5 ? 0.0158 : 0.012 })), { seg: 18, up: [1, 0.3, 0] }));
      b.add('grips', 'rubber', loft(g(range(c, 0.24, 0.995, 90)).map((p, i) => ({ p, rx: 0.0142 + (i % 3 === 0 ? 0.0011 : 0) })), { seg: 16, up: [1, 0.3, 0], crease: 60 }));
      const e = (x: number, y: number, z = h): P => { const p = add(C, [x, y, z]); return m ? mirror(p) : p; };
      b.add(`${side}_brake_lever`, 'rubber', loft([{ p: e(0.055, 0.004), rx: 0.0145, ry: 0.0155 }, { p: e(0.085, 0.004), rx: 0.0155, ry: 0.0185 }, { p: e(0.122, 0.008), rx: 0.0145, ry: 0.018 }, { p: e(0.146, 0.022), rx: 0.0135, ry: 0.018 }, { p: e(0.156, 0.045), rx: 0.0105, ry: 0.012 }], { seg: 20, exp: 2.4, up: [0, 1, 0], samples: 20 }));
      b.add(`${side}_brake_lever`, 'black', loft([{ p: e(0.147, 0.02), rx: 0.0105, ry: 0.006 }, { p: e(0.15, -0.012, h + 0.002), rx: 0.0095, ry: 0.0045 }, { p: e(0.138, -0.055, h + 0.006), rx: 0.0085, ry: 0.004 }, { p: e(0.134, -0.092, h + 0.012), rx: 0.0075, ry: 0.0035 }], { seg: 14, exp: 3, up: [1, 0, 0], samples: 16 }));
      if (m) frontLever = e(0.07, -0.006, h * 0.93); else rearLever = e(0.07, -0.006, h * 0.93);
    }
    return { frontLever, rearLever, shifter: add(rearLever, [0, -0.005, 0]) };
  }

  const swept = s.bar === 'swept';
  const sweep = s.barSweep ?? 0.012;
  const c = swept
    ? curveOf([[0, 0, 0], [0.012, 0.002, half * 0.25], [0.02, 0.02, half * 0.5], [-0.015, 0.034, half * 0.8], [-0.1, 0.034, half * 0.94], [-0.19, 0.03, half]])
    : s.bar === 'flat' ? curveOf([[0, 0, 0], [0, 0, half * 0.25], [-0.25 * sweep, 0, half * 0.5], [-sweep, 0, half]])
    : curveOf([[0, 0, 0], [0, 0.002, half * 0.14], [0.004, 0.012, half * 0.32], [-0.002, 0.021, half * 0.48], [-0.022, 0.024, half * 0.78], [-0.042, 0.026, half]]);
  const gripLen = 0.132 / c.getLength();
  for (const m of [false, true]) {
    const g = (l: P[]) => (m ? mir(l) : l);
    const side = m ? 'front' : 'rear';
    b.add('handlebar', swept ? 'alu' : 'black', loft(g(range(c, 0, 1, 32)).map((p, i) => ({ p, rx: i < 4 ? 0.0158 : i < 9 ? 0.0158 - (i - 4) * 0.0009 : 0.0111 })), { seg: 20, up: [1, 0.2, 0] }));
    b.add('grips', swept ? 'leather' : 'rubber', loft(g(range(c, 1 - gripLen, 1, 60)).map((p, i) => ({ p, rx: (i === 0 || i === 60 ? 0.0165 : 0.0148) + (i % 4 === 0 ? 0.0011 : 0) })), { seg: 20, up: [1, 0.2, 0], crease: 55 }));
    if (!swept) b.add('grips', 'accent', loft(g(range(c, 1 - gripLen - 0.012, 1 - gripLen, 1)).map((p) => ({ p, rx: 0.0168 })), { seg: 22, up: [1, 0.2, 0] }));
    // Układ lokalny: t wzdłuż kierownicy na zewnątrz, f do przodu.
    const u0 = 1 - gripLen - 0.055;
    const o = c.getPointAt(u0);
    const t = c.getTangentAt(Math.min(1, u0 + 0.05));
    const f = new THREE.Vector3(t.z, 0, -t.x).normalize();
    const at = (a: number, fw: number, y: number): P => { const p = o.clone().addScaledVector(t, a).addScaledVector(f, fw); const r: P = [p.x, p.y + y, p.z]; return m ? mirror(r) : r; };
    const lid = `${side}_brake_lever`;
    const tan: P = m ? [t.x, t.y, -t.z] : [t.x, t.y, t.z];
    b.add(lid, 'black', lathe([[0.0112, -0.006], [0.0155, -0.006], [0.0155, 0.006], [0.0112, 0.006]], at(0, 0, 0), tan, 24),
      loft([{ p: at(-0.035, 0.026, -0.004), rx: 0.0075 }, { p: at(-0.012, 0.024, -0.004), rx: 0.0095 }, { p: at(0.016, 0.03, -0.005), rx: 0.009, ry: 0.0085 }], { seg: 16, up: [0, 1, 0], samples: 10 }), box(at(0, 0.014, -0.002), [0.018, 0.012, 0.012], { r: 0.003 }));
    b.add(lid, 'alu', loft([{ p: at(0.012, 0.034, -0.006), rx: 0.0062, ry: 0.0052 }, { p: at(0.05, 0.053, -0.012), rx: 0.0058, ry: 0.0046 }, { p: at(0.1, 0.05, -0.016), rx: 0.0055, ry: 0.0044 }, { p: at(0.128, 0.056, -0.017), rx: 0.0062, ry: 0.005 }], { seg: 14, exp: 2.6, up: [0, 1, 0], samples: 16 }));
    const port = at(-0.035, 0.026, -0.004);
    if (m) frontLever = port; else rearLever = port;
    if (!s.singleSpeed && (!m || s.chainrings.length > 1)) {
      const sid = m ? 'front_shifter' : 'shifter';
      b.add(sid, 'black', loft([{ p: at(-0.026, 0.014, -0.014), rx: 0.011, ry: 0.009 }, { p: at(-0.005, 0.022, -0.021), rx: 0.0185, ry: 0.0105 }, { p: at(0.018, 0.018, -0.019), rx: 0.0125, ry: 0.0085 }], { seg: 18, exp: 2.8, up: [0, 1, 0], samples: 12 }), lathe([[0.0112, -0.005], [0.0148, -0.005], [0.0148, 0.005], [0.0112, 0.005]], at(-0.018, 0, 0), tan, 22));
      b.add(sid, 'alu', loft([{ p: at(0.006, 0.004, -0.026), rx: 0.006, ry: 0.0028 }, { p: at(0.03, -0.012, -0.03), rx: 0.0085, ry: 0.003 }, { p: at(0.043, -0.012, -0.029), rx: 0.0065, ry: 0.0026 }], { seg: 12, exp: 3, up: [0, 1, 0], samples: 8 }));
      if (!m) shifter = at(-0.03, 0.016, -0.018);
    }
  }
  return { frontLever, rearLever, shifter };
}

interface Refs { front: P; rear: P; clamp: P; seatAt: (d: number) => P; dtTop: P; dtBot: P; up: P; fwd: P; stemBase: P; crown: P; postTop: P; BB: P; ttFront: P; ttRear: P }

function extras(b: BikeBuilder, s: BikeSpec, r: Refs) {
  const has = (x: Parameters<BikeSpec['extras']['has']>[0]) => s.extras.has(x);
  const dir2 = (a: P, z: P): P => { const d = Math.hypot(z[0] - a[0], z[1] - a[1]); return [(z[0] - a[0]) / d, (z[1] - a[1]) / d, 0]; };
  if (has('display')) {
    const c = add(r.clamp, [0.066, 0.016, 0]);
    b.add('display', 'plastic', box(c, [0.082, 0.014, 0.052], { rot: [0, 0, rad(12)], r: 0.006 }), loft([{ p: add(r.clamp, [0.012, -0.006, 0.024]), rx: 0.006, ry: 0.007 }, { p: add(r.clamp, [0.036, 0, 0.014]), rx: 0.006, ry: 0.005 }, { p: add(c, [0, -0.007, 0]), rx: 0.012, ry: 0.0045 }], { seg: 12, up: [0, 1, 0], samples: 10 }));
    b.add('display', 'screen', box(add(c, [-0.0014, 0.0069, 0]), [0.066, 0.0014, 0.042], { rot: [0, 0, rad(12)], r: 0.0006 }));
  }
  if (has('bell')) {
    const c = add(r.clamp, [0.005, 0.026, -0.07]);
    b.add('bell', 'brass', lathe([[0.0185, 0], [0.0195, 0.002], [0.0185, 0.009], [0.013, 0.0165], [0.005, 0.0195], [0, 0.02]], c, [0, 1, 0], 32));
    b.add('bell', 'black', lathe([[0, -0.008], [0.01, -0.008], [0.012, 0.0005], [0, 0.0005]], c, [0, 1, 0], 20), lathe([[0.0155, -0.005], [0.018, -0.005], [0.018, 0.005], [0.0155, 0.005]], add(r.clamp, [0.003, 0.004, -0.07]), [0, 0, 1], 22));
  }
  if (has('lights')) {
    const f = add(add(r.crown, mul(r.fwd, 0.062)), [0, 0.03, 0]);
    b.add('lights_front', 'black', lathe([[0, -0.034], [0.014, -0.032], [0.0215, -0.012], [0.0235, 0.012], [0.0225, 0.015], [0.02, 0.015]], f, [1, -0.06, 0], 32), tube([add(r.crown, [0.012, 0.004, 0]), add(f, [-0.022, -0.026, 0]), add(f, [-0.008, -0.018, 0])], 0.0035, { seg: 8 }));
    b.add('lights_front', 'lamp', lathe([[0.0205, 0.0125], [0.017, 0.0165], [0, 0.0185]], f, [1, -0.06, 0], 32));
    const rr: P = has('rack') ? [r.rear[0] - 0.205, r.rear[1] + s.R + 0.07, 0] : add(r.postTop, [-0.03, -0.09, 0]);
    b.add('lights_rear', 'black', box(rr, [0.014, 0.034, 0.066], { r: 0.005 }));
    b.add('lights_rear', 'lamp_red', box(add(rr, [-0.0065, 0, 0]), [0.008, 0.027, 0.058], { r: 0.003 }));
  }
  if (has('bottle')) {
    const d = dir2(r.dtBot, r.dtTop);
    const n: P = [-d[1], d[0], 0];
    const base = add(lerp(r.dtBot, r.dtTop, 0.26), mul(n, 0.034 * s.frameScale + 0.037));
    b.add('bottle', 'bottle', lathe([[0, 0], [0.034, 0], [0.0365, 0.004], [0.0365, 0.075], [0.0335, 0.083], [0.0335, 0.092], [0.0365, 0.1], [0.0365, 0.135], [0.027, 0.15], [0.027, 0.153]], base, d, 40));
    b.add('bottle', 'black', lathe([[0.0275, 0.151], [0.029, 0.152], [0.029, 0.163], [0.021, 0.171], [0.0095, 0.174], [0.0095, 0.183], [0, 0.184]], base, d, 36));
    const ring = (h: number, a0: number, a1: number): P[] => Array.from({ length: 13 }, (_, i) => { const a = rad(a0 + ((a1 - a0) * i) / 12); return add(add(base, mul(d, h)), add(mul(n, -Math.cos(a) * 0.0392), [0, 0, Math.sin(a) * 0.0392])); });
    b.add('bottle_cage', 'black', loft([{ p: add(add(base, mul(d, -0.004)), mul(n, -0.0405)), rx: 0.009, ry: 0.002 }, { p: add(add(base, mul(d, 0.12)), mul(n, -0.0405)), rx: 0.0075, ry: 0.002 }], { seg: 10, exp: 5, up: n }),
      ...[1, -1].map((z) => tube([add(add(base, mul(d, 0.02)), mul(n, -0.04)), ...ring(0.05, 60 * z, 150 * z).slice(0, 13)], 0.0027, { seg: 8 })), tube(ring(0.088, -140, 140), 0.0027, { seg: 8 }), tube([add(add(base, mul(d, 0.002)), mul(n, -0.04)), add(base, mul(d, -0.004)), add(add(base, mul(d, 0.01)), mul(n, 0.038))], 0.0032, { seg: 8 }));
  }
  if (has('mudguards')) {
    const arc = (c: P, a0: number, a1: number) => {
      const rr = s.R + 0.014;
      const st = Array.from({ length: 37 }, (_, i): Station => { const a = rad(a0 + ((a1 - a0) * i) / 36); return { p: [c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr, 0], rx: 0.027, ry: 0.0045 }; });
      const g = loft(st, { seg: 18, exp: 2.2, up: [0, 1, 0] });
      // Przekrój ma być skierowany promieniście: wyginamy brzegi w stronę opony.
      const p = g.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) - c[0], y = p.getY(i) - c[1], q = Math.hypot(x, y), z = p.getZ(i);
        const k = (q - (Math.abs(z) / 0.027) ** 2 * 0.012) / q;
        p.setX(i, c[0] + x * k); p.setY(i, c[1] + y * k);
      }
      g.geometry.computeVertexNormals();
      return g;
    };
    b.add('mudguards', 'paint', arc(r.front, 18, 158), arc(r.rear, 38, 196));
    for (const z of [1, -1]) {
      const p = (c: P, a: number): P => [c[0] + Math.cos(rad(a)) * (s.R + 0.012), c[1] + Math.sin(rad(a)) * (s.R + 0.012), 0.024 * z];
      b.add('mudguards', 'steel', tube([add(r.front, [-0.004, 0.022, 0.062 * z]), p(r.front, 156)], 0.0019, { seg: 6 }), tube([add(r.rear, [-0.004, 0.012, 0.074 * z]), p(r.rear, 178)], 0.0019, { seg: 6 }));
    }
  }
  if (has('rack')) {
    const y = r.rear[1] + s.R + 0.075;
    for (const z of [0.052, -0.052]) b.add('luggage_rack', 'black', tube([[r.rear[0] + 0.15, y - 0.004, z * 0.6], [r.rear[0] + 0.11, y, z], [r.rear[0] - 0.05, y, z], [r.rear[0] - 0.185, y, z], [r.rear[0] - 0.205, y - 0.006, z * 0.8]], 0.005),
      ...[0.075, -0.06, -0.15].map((x) => tube([[r.rear[0] + x, y - 0.002, z * 1.02], [r.rear[0] + x * 0.42, r.rear[1] + s.R * 0.5, 0.082 * Math.sign(z)], [r.rear[0] - 0.004, r.rear[1] + 0.018, 0.078 * Math.sign(z)]], 0.0042)));
    b.add('luggage_rack', 'black', ...[0.1, 0.03, -0.04, -0.11, -0.18].map((x) => cyl([r.rear[0] + x, y, -0.052], [r.rear[0] + x, y, 0.052], 0.004, 0.004, 10)), tube([[r.rear[0] + 0.145, y - 0.004, 0], add(r.seatAt(s.seatTube - 0.05), [-0.016, 0, 0])], 0.004, { seg: 8 }), cyl([r.rear[0] + 0.148, y - 0.004, -0.032], [r.rear[0] + 0.148, y - 0.004, 0.032], 0.0045, 0.0045, 10));
  }
  if (has('kickstand')) {
    const c: P = [r.rear[0] * 0.42, s.bb + 0.002, -0.052];
    b.add('kickstand', 'black', box(c, [0.034, 0.024, 0.024], { r: 0.005 }));
    b.add('kickstand', 'alu', loft([{ p: add(c, [0, -0.004, -0.014]), rx: 0.008, ry: 0.0085 }, { p: add(c, [-0.05, -0.006, -0.026]), rx: 0.0068, ry: 0.0075 }, { p: add(c, [-0.255, 0.012, -0.04]), rx: 0.0062, ry: 0.007 }], { seg: 14, up: [0, 0, 1], samples: 14 }));
    b.add('kickstand', 'rubber', loft([{ p: add(c, [-0.25, 0.0115, -0.04]), rx: 0.0085, ry: 0.009 }, { p: add(c, [-0.272, 0.014, -0.041]), rx: 0.0095, ry: 0.0105 }], { seg: 14, up: [0, 0, 1] }));
  }
  if (has('ebike')) {
    const c = r.BB;
    const sh = new THREE.Shape();
    sh.moveTo(-0.066, -0.028); sh.bezierCurveTo(-0.055, -0.07, 0.02, -0.078, 0.066, -0.05); sh.bezierCurveTo(0.108, -0.02, 0.112, 0.03, 0.082, 0.058); sh.bezierCurveTo(0.05, 0.086, -0.02, 0.07, -0.05, 0.04); sh.bezierCurveTo(-0.07, 0.018, -0.074, 0, -0.066, -0.028);
    b.add('motor', 'black', plate(sh, c, 0.078, { bevel: 0.007, curveSegments: 14 }));
    for (const z of [1, -1]) b.add('motor', 'dark_steel', lathe([[0.013, 0.046 * z], [0.032, 0.0462 * z], [0.034, 0.0445 * z], [0.034, 0.041 * z]], c, [0, 0, 1], 40));
    b.add('motor', 'accent', plate(capsule([0.045, -0.022], [0.075, 0.012], 0.006), add(c, [0, 0, -0.0462]), 0.0012));
    const d = dir2(r.dtTop, r.dtBot);
    const n: P = [d[1], -d[0], 0];
    const at = (t: number): P => add(lerp(r.dtTop, r.dtBot, t), mul(n, n[1] < 0 ? 0.0105 : -0.0105));
    b.add('battery', 'plastic', loft([{ p: at(0.2), rx: 0.03, ry: 0.031 }, { p: at(0.23), rx: 0.0385, ry: 0.0325 }, { p: at(0.76), rx: 0.0385, ry: 0.0325 }, { p: at(0.79), rx: 0.03, ry: 0.031 }], { seg: 30, exp: 3.4, up: [0, 1, 0] }));
    b.add('battery', 'accent', loft([{ p: at(0.27), rx: 0.0391, ry: 0.0331 }, { p: at(0.278), rx: 0.0391, ry: 0.0331 }], { seg: 30, exp: 3.4, up: [0, 1, 0] }));
    const p = add(r.seatAt(0.13), [0.004, 0, -0.0195]);
    b.add('charging_port', 'rubber', lathe([[0, -0.0055], [0.011, -0.0055], [0.0135, -0.0025], [0.0135, 0.004]], p, [0, 0, 1], 28));
    const q = add(r.clamp, [0.004, 0.036, 0]);
    b.add('display_unit', 'plastic', box(q, [0.056, 0.012, 0.086], { rot: [0, 0, rad(24)], r: 0.005 }), ...[0.026, -0.026].map((z) => box(add(r.clamp, [0, 0.018, z]), [0.014, 0.03, 0.008], { r: 0.003 })));
    b.add('display_unit', 'screen', box(add(q, [-0.0024, 0.0056, 0]), [0.046, 0.0014, 0.074], { rot: [0, 0, rad(24)], r: 0.0006 }));
  }
}
