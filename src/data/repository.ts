import type {
  BicycleComponent, BicycleModel, BicycleOverview, ComponentDetails, ComponentIssue, ComponentPhoto, ComponentRecommendation, ComponentSummary,
  CorrectEntryInput, CreateEntryInput, HistoryItem, ReportIssueInput, ServiceBook, ServiceHistoryEntry, ServiceOrder, Session, UpdateStatusInput, UploadPhotoInput,
} from '../domain/entities';

/**
 * Jedyna droga interfejsu do danych. Komponenty 3D i panele nie wiedzą, czy dane
 * przychodzą z HTTP, czy z trybu demonstracyjnego.
 */
export interface BikeRepository {
  getSession(): Promise<Session>;
  listBicycles(): Promise<BicycleOverview[]>;
  getBicycleModel(bicycleId: string): Promise<BicycleModel>;
  getBicycleComponents(bicycleId: string): Promise<ComponentSummary[]>;
  getComponentDetails(bicycleId: string, componentId: string): Promise<ComponentDetails>;
  getComponentHistory(bicycleId: string, componentId: string): Promise<HistoryItem[]>;
  getComponentPhotos(bicycleId: string, componentId: string): Promise<ComponentPhoto[]>;
  getComponentRecommendations(bicycleId: string, componentId: string | null): Promise<ComponentRecommendation[]>;
  listServiceOrders(bicycleId: string): Promise<ServiceOrder[]>;
  getServiceBook(bicycleId: string): Promise<ServiceBook>;
  updateComponentStatus(input: UpdateStatusInput): Promise<BicycleComponent>;
  createComponentServiceEntry(input: CreateEntryInput): Promise<ServiceHistoryEntry>;
  correctServiceEntry(input: CorrectEntryInput): Promise<ServiceHistoryEntry>;
  uploadComponentPhoto(input: UploadPhotoInput): Promise<ComponentPhoto>;
  reportIssue(input: ReportIssueInput): Promise<ComponentIssue>;
}
