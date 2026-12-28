const PATHS = {
  check: 'M4 10.5l4 4 8-9', eye: 'M1.8 10S5 4.5 10 4.5 18.2 10 18.2 10 15 15.5 10 15.5 1.8 10 1.8 10zM10 12.3a2.3 2.3 0 100-4.6 2.3 2.3 0 000 4.6z',
  wave: 'M2 11c2-4 4-4 5.3 0s3.4 4 5.3 0S16 7 18 11', cross: 'M5 5l10 10M15 5L5 15', swap: 'M4 7h11l-3-3M16 13H5l3 3', dash: 'M5 10h10',
  close: 'M5 5l10 10M15 5L5 15', back: 'M12 4l-6 6 6 6', next: 'M8 4l6 6-6 6', down: 'M4 7.5l6 6 6-6', plus: 'M10 4v12M4 10h12', minus: 'M4 10h12', reset: 'M4 4v4h4M4.5 8A6.2 6.2 0 1110 16.2',
  list: 'M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01', book: 'M4 3.5h9a3 3 0 013 3v10H6.5A2.5 2.5 0 014 14V3.5zM4 14a2.5 2.5 0 012.5-2.5H16', camera: 'M3 6.5h3l1.3-2h5.4l1.3 2h3v9H3zM10 13.6a2.7 2.7 0 100-5.4 2.7 2.7 0 000 5.4z',
  flag: 'M5 17V3.5h9.5L12.5 7l2 3.5H5', wrench: 'M12.5 3.2a4.3 4.3 0 00-4 5.9L3.4 14.2a1.7 1.7 0 002.4 2.4l5.1-5.1a4.3 4.3 0 005.7-5.2l-2.4 2.4-2.6-.6-.6-2.6z', gear: 'M10 12.6a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2zM10 2.5v2.2M10 15.3v2.2M2.5 10h2.2M15.3 10h2.2M4.7 4.7l1.6 1.6M13.7 13.7l1.6 1.6M15.3 4.7l-1.6 1.6M6.3 13.7l-1.6 1.6',
  search: 'M9 14.5a5.5 5.5 0 100-11 5.5 5.5 0 000 11zM13 13l4 4', download: 'M10 3v9M6 8.5l4 4 4-4M4 16.5h12', edit: 'M4 16l.8-3.4L13.5 4l2.6 2.6-8.7 8.6z', part: 'M10 2.8l6.3 3.6v7.2L10 17.2l-6.3-3.6V6.4z', group: 'M7 3l4 2.3v4.6L7 12.2 3 9.900V5.300zM13.500 8.500l3.500 2v4l-3.500 2-3.500-2',
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
