/** Magazyn plików: zdjęcia części i modele rowerów. */
export interface PhotoStorage {
  /** Zapisuje obraz i zwraca adresy do odczytu. */
  save(photoId: string, image: string, thumbnail: string): Promise<{ imageUrl: string; thumbnailUrl: string }>;
  /** Zapisuje plik GLB i zwraca adres do odczytu, zakończony `/<fileId>`. */
  saveModel(bicycleId: string, fileId: string, file: string): Promise<string>;
}
/** Wersja w pamięci przeglądarki nie ma serwera, więc plik jest swoim adresem. */
export const inlinePhotoStorage: PhotoStorage = { save: async (_id, image, thumbnail) => ({ imageUrl: image, thumbnailUrl: thumbnail }), saveModel: async (_bike, _id, file) => file };
