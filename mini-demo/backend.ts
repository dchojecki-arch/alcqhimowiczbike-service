import { photos } from 'virtual:mini-demo-assets';
import { DEMO_PHOTOS } from '../src/app/demoPhotos';
import { createBikeService } from '../src/backend/bikeService';
import { MemoryStore } from '../src/backend/store';
import { buildDemoSnapshot, DEMO_USERS } from '../src/data/demo';
import { createLocalRepository } from '../src/data/repositories';
import type { BikeRepository } from '../src/data/repository';
import { modelManifestUrl } from '../src/domain/registry';
import { DEFAULT_SETTINGS, type ShopSettings } from '../src/domain/shop';
import { MODEL_BASE } from './setup';

export type Role = 'client' | 'technician';
/** Rowery z modelem 3D w pliku. Pozostałe istnieją tylko w kalendarzu i na kartach serwisowych. */
export const SHOWN = ['bic_mtb', 'bic_ebike'];

const price = (name: string, from: number, to?: number) => ({ name, price: from * 100, priceTo: to ? to * 100 : null });
const pack = (name: string, zl: number | null, description: string) => ({ name, description, price: zl === null ? null : zl * 100, priceTo: null });
/** Zmyślony kontakt i ceny. */
const SETTINGS: ShopSettings = {
  ...DEFAULT_SETTINGS,
  info: {
    ...DEFAULT_SETTINGS.info, about: 'Serwis rowerowy.', phone: '600 000 000', email: 'serwis@example.com', address: 'ul. Przykładowa 1', hours: 'Pon-Pt 9:00-18:00, Sob 10:00-13:00',
    services: [pack('Mały serwis', 180, 'Mycie, czyszczenie napędu i regulacja.'), pack('Duży serwis', 320, 'Mały serwis oraz łożyska, koła i suport.'), pack('Serwis e-bike', null, 'Diagnostyka napędu i akumulatora.'), pack('Bikefitting', null, 'Ustaw rower do siebie.')],
  },
  prices: [price('Regulacja przerzutek', 60), price('Centrowanie koła', 70, 130), price('Wymiana klocków hamulcowych', 40), price('Odpowietrzenie hamulców hydraulicznych', 90), price('Serwis amortyzatora powietrznego', 280), price('Wymiana dętki lub opony', 35, 55), price('Mycie roweru i czyszczenie napędu', 90)],
};

export interface Demo { connect(role: Role): BikeRepository }

export async function createDemo(): Promise<Demo> {
  const pictures = DEMO_PHOTOS.filter((p) => photos[p.url]).map((p) => ({ ...p, url: photos[p.url]!, thumb: photos[p.thumb]! }));
  const snapshot = await buildDemoSnapshot(pictures);
  snapshot.settings = [{ id: 'shop', data: SETTINGS }];
  snapshot.credentials = [];
  const service = createBikeService({ store: new MemoryStore(snapshot), resolveManifestUrl: modelManifestUrl(MODEL_BASE) });
  return { connect: (role) => createLocalRepository(service, DEMO_USERS[role]) };
}
