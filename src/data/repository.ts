import type {
  BicycleComponent, BicycleModel, BicycleOverview, ComponentDetails, ComponentIssue, ComponentPhoto, ComponentRecommendation, ComponentSummary,
  CorrectEntryInput, CreateEntryInput, HistoryItem, ReportIssueInput, ServiceBook, ServiceHistoryEntry, ServiceOrder, Session, UpdateStatusInput, UploadPhotoInput,
} from '../domain/entities';

import type {
  Access, AddWarrantyInput, ChangePasswordInput, Channels, ContactInput, DeliveryView, CompleteInspectionInput, CreateBicycleInput, CustomerRow, DecideEstimateInput, Estimate, LoyaltyCard, LoyaltyInput, MessageInput, Notification,
  Passport, SaveComponentInput, SaveEstimateInput, ShopInfo, ShopSettings, WarrantyInspection, WarrantyView,
} from '../domain/shop';

/** Logowanie i dane widoczne przed zalogowaniem. */
export interface AccountClient {
  getShopInfo(): Promise<ShopInfo>;
  login(login: string, password: string): Promise<void>;
  logout(): Promise<void>;
  changePassword(input: ChangePasswordInput): Promise<void>;
}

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

  getSettings(): Promise<ShopSettings>;
  saveSettings(input: ShopSettings): Promise<ShopSettings>;
  listEstimates(bicycleId: string): Promise<Estimate[]>;
  saveEstimate(input: SaveEstimateInput): Promise<Estimate>;
  sendEstimate(id: string): Promise<Estimate>;
  withdrawEstimate(id: string): Promise<Estimate>;
  decideEstimate(input: DecideEstimateInput): Promise<Estimate>;
  completeEstimate(id: string): Promise<Estimate>;
  getPassport(bicycleId: string): Promise<Passport>;
  getWarranties(bicycleId: string): Promise<WarrantyView[]>;
  addWarranty(input: AddWarrantyInput): Promise<WarrantyView>;
  completeInspection(input: CompleteInspectionInput): Promise<WarrantyInspection>;
  getLoyaltyCard(bicycleId: string): Promise<LoyaltyCard>;
  changeLoyalty(input: LoyaltyInput): Promise<LoyaltyCard>;
  listNotifications(): Promise<Notification[]>;
  markNotificationsRead(): Promise<Notification[]>;
  sendMessage(input: MessageInput): Promise<{ ok: true }>;
  getChannels(): Promise<Channels>;
  saveContact(input: ContactInput): Promise<{ ok: true }>;
  listDeliveries(bicycleId: string): Promise<DeliveryView[]>;
  saveComponent(input: SaveComponentInput): Promise<BicycleComponent>;
  listCustomers(): Promise<CustomerRow[]>;
  createBicycle(input: CreateBicycleInput): Promise<Access>;
  issueAccess(bicycleId: string): Promise<Access>;
}
