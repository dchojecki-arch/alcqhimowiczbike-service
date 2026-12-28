import type { BikeSpec } from './bike';

/** Modele demonstracyjne. Proporcje są typowe dla danego rodzaju roweru, bez odwołania do marki. */
export const SPECS: BikeSpec[] = [
  { id: 'mountain-bike', label: 'Górski sztywny', paint: { color: '#c9c4b8', metal: 0.35, rough: 0.38 }, accent: '#4b5b66',
    R: 0.37, tireW: 0.061, rimDepth: 0.021, rimW: 0.035, tread: 'knob', bb: 0.312, cs: 0.435, reach: 0.455, stack: 0.625, ha: 66, sa: 75.5, ht: 0.11, rake: 0.044, seatTube: 0.42, saddleHeight: 0.71,
    fork: 'suspension', bar: 'riser', barWidth: 0.77, stem: 0.048, brake: 'disc', rotor: 0.18, chainrings: [32], cogs: [10, 12, 14, 16, 18, 21, 24, 28, 33, 39, 45, 51], cogInUse: 6, frameScale: 1, topTubeDrop: 0.035, extras: new Set() },
  { id: 'full-suspension-bike', label: 'Górski full', paint: { color: '#5d7063', metal: 0.4, rough: 0.36 }, accent: '#a5784a',
    R: 0.37, tireW: 0.063, rimDepth: 0.021, rimW: 0.036, tread: 'knob', bb: 0.335, cs: 0.448, reach: 0.47, stack: 0.625, ha: 64.5, sa: 76.5, ht: 0.11, rake: 0.044, seatTube: 0.43, saddleHeight: 0.7,
    fork: 'suspension', bar: 'riser', barWidth: 0.78, stem: 0.042, brake: 'disc', rotor: 0.2, chainrings: [32], cogs: [10, 12, 14, 16, 18, 21, 24, 28, 33, 39, 45, 51], cogInUse: 6, frameScale: 1.02, topTubeDrop: 0.03, rearSuspension: true, extras: new Set() },
  { id: 'trekking-bike', label: 'Trekkingowy', paint: { color: '#4f6878', metal: 0.45, rough: 0.35 }, accent: '#8fa3ad',
    R: 0.352, tireW: 0.042, rimDepth: 0.021, rimW: 0.027, tread: 'file', bb: 0.282, cs: 0.45, reach: 0.39, stack: 0.615, ha: 70, sa: 73, ht: 0.16, rake: 0.05, seatTube: 0.51, saddleHeight: 0.71,
    fork: 'rigid', bar: 'riser', barWidth: 0.64, stem: 0.075, brake: 'disc', rotor: 0.16, chainrings: [46, 30], cogs: [11, 13, 15, 17, 19, 21, 24, 28, 32, 36], cogInUse: 4, frameScale: 0.9, topTubeDrop: 0.035, extras: new Set(['bell', 'lights', 'mudguards', 'kickstand', 'rack', 'bottle']) },
  { id: 'road-bike', label: 'Szosa', paint: { color: '#a9b1ba', metal: 0.85, rough: 0.27 }, accent: '#5c6772',
    R: 0.338, tireW: 0.03, rimDepth: 0.046, rimW: 0.028, tread: 'slick', bb: 0.268, cs: 0.41, reach: 0.388, stack: 0.555, ha: 73, sa: 73.5, ht: 0.145, rake: 0.045, seatTube: 0.52, saddleHeight: 0.735,
    fork: 'rigid', bar: 'drop', barWidth: 0.42, stem: 0.1, brake: 'disc', rotor: 0.16, chainrings: [50, 34], cogs: [11, 12, 13, 14, 15, 17, 19, 21, 24, 27, 30], cogInUse: 5, frameScale: 0.88, topTubeDrop: 0.03, extras: new Set(['display', 'bottle']) },
  { id: 'gravel-bike', label: 'Gravel', paint: { color: '#8d8a72', metal: 0.25, rough: 0.5 }, accent: '#6d5a40',
    R: 0.352, tireW: 0.044, rimDepth: 0.03, rimW: 0.031, tread: 'file', sidewall: true, bb: 0.272, cs: 0.425, reach: 0.385, stack: 0.58, ha: 71, sa: 74, ht: 0.15, rake: 0.05, seatTube: 0.5, saddleHeight: 0.725,
    fork: 'rigid', bar: 'drop', barWidth: 0.46, stem: 0.08, brake: 'disc', rotor: 0.16, chainrings: [40], cogs: [11, 13, 15, 17, 19, 21, 24, 28, 32, 37, 42], cogInUse: 5, frameScale: 0.93, topTubeDrop: 0.05, extras: new Set(['display', 'bottle', 'lights']) },
  { id: 'city-bike', label: 'Miejski', paint: { color: '#d8d3c4', metal: 0.05, rough: 0.35 }, accent: '#6b7278',
    R: 0.35, tireW: 0.038, rimDepth: 0.02, rimW: 0.025, tread: 'slick', sidewall: true, bb: 0.285, cs: 0.46, reach: 0.355, stack: 0.62, ha: 69.5, sa: 71, ht: 0.17, rake: 0.055, seatTube: 0.5, saddleHeight: 0.67,
    fork: 'rigid', bar: 'swept', barWidth: 0.6, stem: 0.06, brake: 'rim', rotor: 0, chainrings: [42], cogs: [12, 14, 16, 18, 21, 24, 28], cogInUse: 3, frameScale: 0.82, topTubeDrop: 0.03, extras: new Set(['bell', 'lights', 'mudguards', 'kickstand', 'rack']), mergedPads: true },
  { id: 'ebike', label: 'E-bike', paint: { color: '#7b8187', metal: 0.6, rough: 0.33 }, accent: '#9fb4c4',
    R: 0.37, tireW: 0.062, rimDepth: 0.022, rimW: 0.036, tread: 'knob', bb: 0.325, cs: 0.455, reach: 0.44, stack: 0.635, ha: 66, sa: 75.5, ht: 0.125, rake: 0.044, seatTube: 0.43, saddleHeight: 0.7,
    fork: 'suspension', bar: 'riser', barWidth: 0.76, stem: 0.05, brake: 'disc', rotor: 0.2, chainrings: [36], cogs: [11, 13, 15, 17, 20, 23, 26, 30, 36, 42, 50], cogInUse: 5, frameScale: 1.06, topTubeDrop: 0.035, extras: new Set(['ebike', 'lights']) },
];
