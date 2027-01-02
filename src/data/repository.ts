import type {
  Bicycle, BicycleComponent, BicycleModel, BicycleOverview, ComponentDetails, ComponentIssue, ComponentPhoto, ComponentRecommendation, ComponentSummary,
  CorrectEntryInput, CreateEntryInput, HistoryItem, ReportIssueInput, ServiceBook, ServiceHistoryEntry, ServiceOrder, Session, UpdateStatusInput, UploadPhotoInput,
} from '../domain/entities';

import type {
  Access, AddWarrantyInput, ChangePasswordInput, Channels, DeliveryView, CompleteInspectionInput, CreateBicycleInput, CustomerDetails, CustomerRow, DecideEstimateInput, Estimate, LoyaltyCard, LoyaltyInput, MessageInput, ModelOffer, ModelOrderView, Notification,
  PassportDocument, PassportOrder, PassportOrderInput, PassportView, SaveComponentInput, SaveCustomerInput, SaveEstimateInput, ShopInfo, ShopSettings, Staff, StaffAccess, StaffInput, UpdateBicycleInput, UploadModelInput, WarrantyInspection, WarrantyView,
} from '../domain/shop';
import type { Stats } from '../domain/stats';
import type {
  Appointment, AppointmentView, BookingDay, CancelAppointmentInput, Intake, ReceiveBicycleInput, RepairState, SaveAppointmentInput, SaveDayMarkInput, SaveVisitPlanInput, DayMark, SaveCardInput, ServiceCard, ServiceCardView, SetCardStatusInput, SetTaskInput,
} from '../domain/workshop';

/** Logowanie i dane widoczne przed zalogowaniem. */
export interface AccountClient {
  getShopInfo(): Promise<ShopInfo>;
  login(login: string, password: string): Promise<void>;
  logout(): Promise<void>;
  /** Wejście właściciela przez konto platformy, na której działa aplikacja. Brak, gdy platforma tego nie oferuje. */
  ownerLogin?(): Promise<void>;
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
  getPassport(bicycleId: string): Promise<PassportView>;
  /** Treść płatnego PDF. Serwer wydaje ją dopiero po potwierdzeniu wpłaty. */
  getPassportDocument(bicycleId: string): Promise<PassportDocument>;
  changePassportOrder(input: PassportOrderInput): Promise<PassportOrder>;
  getModelOffer(bicycleId: string): Promise<ModelOffer>;
  changeModelOrder(input: PassportOrderInput): Promise<ModelOrderView>;
  /** Gotowy model GLB. Serwis wgrywa go po potwierdzeniu wpłaty. */
  uploadModel(input: UploadModelInput): Promise<ModelOrderView>;
  getWarranties(bicycleId: string): Promise<WarrantyView[]>;
  addWarranty(input: AddWarrantyInput): Promise<WarrantyView>;
  completeInspection(input: CompleteInspectionInput): Promise<WarrantyInspection>;
  getLoyaltyCard(bicycleId: string): Promise<LoyaltyCard>;
  changeLoyalty(input: LoyaltyInput): Promise<LoyaltyCard>;
  listNotifications(): Promise<Notification[]>;
  markNotificationsRead(): Promise<Notification[]>;
  sendMessage(input: MessageInput): Promise<{ ok: true }>;
  getChannels(): Promise<Channels>;
  saveCustomer(input: SaveCustomerInput): Promise<{ ok: true }>;
  getCustomer(customerId: string): Promise<CustomerDetails>;
  updateBicycle(input: UpdateBicycleInput): Promise<Bicycle>;
  listBookingDays(): Promise<BookingDay[]>;
  listAppointments(from: string, to: string): Promise<AppointmentView[]>;
  listDayMarks(from: string, to: string): Promise<DayMark[]>;
  saveDayMark(input: SaveDayMarkInput): Promise<DayMark>;
  removeDayMark(id: string): Promise<DayMark>;
  saveAppointment(input: SaveAppointmentInput): Promise<Appointment>;
  saveVisitPlan(input: SaveVisitPlanInput): Promise<AppointmentView>;
  cancelAppointment(input: CancelAppointmentInput): Promise<Appointment>;
  listServiceCards(): Promise<ServiceCardView[]>;
  listRepairs(): Promise<RepairState[]>;
  getIntake(bicycleId: string): Promise<Intake>;
  receiveBicycle(input: ReceiveBicycleInput): Promise<ServiceCard>;
  saveServiceCard(input: SaveCardInput): Promise<ServiceCard>;
  setCardTask(input: SetTaskInput): Promise<ServiceCard>;
  setCardStatus(input: SetCardStatusInput): Promise<ServiceCard>;
  listDeliveries(bicycleId: string): Promise<DeliveryView[]>;
  saveComponent(input: SaveComponentInput): Promise<BicycleComponent>;
  listCustomers(): Promise<CustomerRow[]>;
  createBicycle(input: CreateBicycleInput): Promise<Access>;
  issueAccess(bicycleId: string): Promise<Access>;
  listStaff(): Promise<Staff[]>;
  saveStaff(input: StaffInput): Promise<StaffAccess>;
  getStats(): Promise<Stats>;
  /** Liczy wejście klienta. Dla serwisu nic nie robi. */
  recordVisit(): Promise<{ ok: true }>;
}
