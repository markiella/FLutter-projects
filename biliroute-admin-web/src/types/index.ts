// BiliRoute Admin Web Portal - Shared TypeScript Definitions
// Strictly mapped from Node.js + Express backend models (biliroute-api)

export type UserRole = 'tourist' | 'admin' | 'stakeholder';
export type PreferenceProfile = 'budget' | 'fastest' | 'fewer_transfers' | 'recommended';
export type AccountStatus = 'active' | 'suspended';

export interface UserPreferences {
  preferenceProfile: PreferenceProfile;
  customWeights?: Record<string, number> | null;
}

export interface User {
  _id: string;
  fullName: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  emailVerifiedAt?: string | null;
  preferences?: UserPreferences;
  savedDestinations?: string[];
  // Stakeholder fields (Phase 4A) — present only for role: 'stakeholder'.
  // As returned by GET /admin/stakeholders: the raw id, plus backend-derived
  // indicators (populate() yields null for a dangling reference, which is
  // indistinguishable from "unassigned" — so never infer assignment from it).
  assignedDestinationId?: string | Destination | null;
  hasAssignment?: boolean;
  assignedDestination?: Pick<Destination, '_id' | 'name' | 'slug' | 'publicationStatus'> | null;
  assignedDestinationMissing?: boolean;
  accountStatus?: AccountStatus;
  verifiedByAdminId?: string | User | null;
  verifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeoJsonPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

export type StartingPointStatus = 'active' | 'inactive';

/** One per municipality — the Commute GPS-snap target. `geoJson: null` = no coordinate yet. */
export interface StartingPoint {
  _id: string;
  name: string; // must match the Route.originName strings it resolves to
  municipality: string;
  geoJson: GeoJsonPoint | null;
  description: string;
  status: StartingPointStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OtherFee {
  label: string;
  amount: number;
}

export interface DestinationFees {
  entrance: number;
  environmental: number;
  cottage?: number | null;
  other: OtherFee[];
}

export type TravelDifficulty = 'Easy' | 'Moderate' | 'Difficult' | 'Extreme';

export interface TravelInfo {
  estimatedTravelTimeFromNaval: string;
  availableTransportModes: string[];
  mobileSignal: string;
  bestVisitingSeason: string;
  difficulty: TravelDifficulty;
  estimatedFareFromNaval: number;
}

export interface DestinationContent {
  thingsToDo: string[];
  whatToBring: string[];
  safetyReminders: string[];
}

export interface TourPackage {
  name: string;
  pricePerPerson: number;
  duration: string;
  inclusions: string[];
  isPopular: boolean;
}

export interface GalleryItem {
  url: string;
  caption?: string;
  isPrimary?: boolean;
}

export interface DestinationVerification {
  fieldSurveyId?: string | null;
  surveyDate?: string | null;
  surveyorTeam: string[];
  gpsAccuracyMeters?: number | null;
  verificationNotes?: string;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  photoEvidenceUrls: string[];
}

export interface LocationInfo {
  municipality: string;
  barangay?: string | null;
  province: string;
  region: string;
}

export type DestinationCategory = 'Island' | 'Beach' | 'Falls' | 'Forest' | 'Historical' | 'Others';
export type VerificationStatus = 'pending' | 'fieldSurveyed' | 'verified' | 'published' | 'archived';
export type PublicationStatus = 'draft' | 'published' | 'archived';

export interface Destination {
  _id: string;
  slug: string;
  name: string;
  category: DestinationCategory;
  description: string;
  location: LocationInfo;
  geoJson: GeoJsonPoint;
  fees: DestinationFees;
  travelInfo: TravelInfo;
  content: DestinationContent;
  packages: TourPackage[];
  gallery: GalleryItem[];
  verificationStatus: VerificationStatus;
  publicationStatus: PublicationStatus;
  verification: DestinationVerification;
  isFieldVerified: boolean;
  rating?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface SurveyFee {
  entrance: number;
  environmental: number;
  cottage?: number | null;
  other: OtherFee[];
}

export interface SurveyTransport {
  modesObserved: string[];
  typicalFareFromNaval?: number | null;
  travelTimeFromNaval: string;
  notes: string;
}

export type SignalStrength = 'None' | 'Weak' | 'Fair' | 'Good' | 'Excellent';

export interface SurveySignal {
  hasSignal: boolean;
  networks: string[];
  strength: SignalStrength;
}

export interface SurveyPhoto {
  url: string;
  caption?: string;
  takenAt?: string;
}

export type FieldSurveyStatus = 'pending' | 'reviewed' | 'approved' | 'rejected';

export interface FieldSurvey {
  _id: string;
  destinationId?: string | Destination | null;
  destinationName: string;
  surveyDate: string;
  surveyorTeam: string[];
  gps: GeoJsonPoint;
  gpsAccuracyMeters?: number | null;
  fees: SurveyFee;
  transport: SurveyTransport;
  mobileSignal: SurveySignal;
  safetyNotes: string;
  rawFieldNotes: string;
  photos: SurveyPhoto[];
  verificationStatus: FieldSurveyStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TransportMode =
  | 'Jeepney'
  | 'Multicab'
  | 'Van'
  | 'Habal-habal'
  | 'Tricycle'
  | 'Boat'
  | 'Boat Charter'
  | 'Ferry'
  | 'Bus';

export type FareType = 'per_person' | 'per_charter';

export interface RouteStep {
  sequence: number;
  fromName: string;
  toName: string;
  transportMode: TransportMode;
  providerId?: string | TransportProvider | null;
  providerName?: string | null;
  farePHP: number;
  fareType: FareType;
  durationMinutes: number;
  fareSource: string;
  departureInfo?: string | null;
  arrivalInfo?: string | null;
  transferNote?: string | null;
  scheduleId?: string | TransportSchedule | null;
}

export interface AccessibilityInfo {
  isAccessible: boolean;
  notes: string;
}

export type RouteLabel = 'Budget-Friendly' | 'Fastest' | 'Recommended' | 'Alternative' | 'Comfort';
export type RouteType = 'Land' | 'Sea' | 'Land + Sea';
export type SafetyStatus = 'safe' | 'caution' | 'warning' | 'unsafe';

export interface Route {
  _id: string;
  routeId: string;
  label: RouteLabel;
  badge?: string;
  originName: string;
  destinationId: string | Destination;
  destinationName: string;
  totalFarePHP: number;
  totalDurationMinutes: number;
  numberOfTransfers: number;
  routeType: RouteType;
  transportModes: string[];
  hasSeaTravel: boolean;
  steps: RouteStep[];
  accessibility: AccessibilityInfo;
  safetyStatus: SafetyStatus;
  activeAdvisoryIds: string[] | Advisory[];
  isActive: boolean;
  isAvailable: boolean;
  availabilityNote?: string | null;
  tags: string[];
  note?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProviderType =
  | 'Habal-habal'
  | 'Multicab'
  | 'Van'
  | 'Boat'
  | 'Ferry'
  | 'Tour Guide'
  | 'Jeepney'
  | 'Tricycle'
  | 'Bus';

export type ProviderVerificationStatus = 'unverified' | 'pending' | 'verified';

export interface TransportProvider {
  _id: string;
  name: string;
  type: ProviderType;
  contactNumber?: string | null;
  serviceArea: string[];
  supportedRouteIds: string[];
  verificationStatus: ProviderVerificationStatus;
  isActive: boolean;
  rating?: number | null;
  ratingCount: number;
  notes: string;
  addedBy?: string | User | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleAvailability {
  weatherDependent: boolean;
  minimumPassengers: number;
  maximumPassengers?: number | null;
  advanceBookingRequired: boolean;
}

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export interface TransportSchedule {
  _id: string;
  providerId: string | TransportProvider;
  routeId: string | Route;
  routeStepSequence: number;
  transportMode: TransportMode;
  departureTimes: string[];
  estimatedDurationMinutes: number;
  operatingDays: DayOfWeek[];
  isSeasonalOnly: boolean;
  seasonalMonths?: number[] | null;
  isAvailable: boolean;
  availability: ScheduleAvailability;
  notes: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AdvisoryCategory =
  | 'Weather'
  | 'Sea Condition'
  | 'Road Condition'
  | 'Transport Disruption'
  | 'Safety'
  | 'General Tourism';

export type AdvisorySeverity = 'Info' | 'Caution' | 'Warning' | 'Critical';

export interface Advisory {
  _id: string;
  title: string;
  message: string;
  category: AdvisoryCategory;
  severity: AdvisorySeverity;
  affectedDestinationIds: string[] | Destination[];
  affectedRouteIds: string[] | Route[];
  affectedAreas: string[];
  effectiveFrom: string;
  expiresAt: string;
  isActive: boolean;
  issuedBy: string;
  createdBy?: string | User | null;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecommendationWeights {
  cost: number;
  time: number;
  transfers: number;
  scheduleAvailability: number;
}

export interface RecommendationSettings {
  _id: string;
  profileKey: PreferenceProfile;
  profileLabel: string;
  description: string;
  weights: RecommendationWeights;
  isActive: boolean;
  lastModifiedBy?: string | User | null;
  createdAt: string;
  updatedAt: string;
}

export type AuditAction =
  | 'created_destination'
  | 'edited_destination'
  | 'verified_destination'
  | 'published_destination'
  | 'archived_destination'
  | 'created_provider'
  | 'verified_provider'
  | 'edited_provider'
  | 'modified_route'
  | 'created_route'
  | 'deleted_route'
  | 'modified_schedule'
  | 'created_schedule'
  | 'deleted_schedule'
  | 'published_advisory'
  | 'deactivated_advisory'
  | 'approved_field_survey'
  | 'rejected_field_survey'
  | 'submitted_field_survey'
  | 'modified_recommendation_weights'
  // ─── Stakeholder workflow (Phase 4A) ────────────────────────────────────
  | 'created_stakeholder'
  | 'assigned_destination'
  | 'revoked_destination_assignment'
  | 'suspended_user'
  | 'reactivated_user'
  | 'submitted_destination_submission'
  | 'approved_destination_submission'
  | 'rejected_destination_submission';

export type AuditEntityType =
  | 'destination'
  | 'provider'
  | 'route'
  | 'schedule'
  | 'advisory'
  | 'field_survey'
  | 'settings'
  | 'user'
  | 'destination_submission';

// ─── Stakeholder destination submissions (Phase 4A) ─────────────────────────

export type DestinationSubmissionType = 'create' | 'edit';
export type DestinationSubmissionStatus = 'pending' | 'approved' | 'rejected';

/** Partial mirror of Destination — only the fields a stakeholder may propose. */
export interface ProposedDestinationData {
  name?: string;
  category?: DestinationCategory;
  description?: string;
  location?: Partial<LocationInfo>;
  geoJson?: GeoJsonPoint;
  fees?: Partial<DestinationFees>;
  travelInfo?: Partial<TravelInfo>;
  content?: Partial<DestinationContent>;
  packages?: TourPackage[];
  gallery?: GalleryItem[];
}

/** Operation state of an in-flight or interrupted approval (token is never sent to the client). */
export interface ApprovalClaim {
  by?: string | null;
  at: string;
  destinationId?: string | null;
  failedAt?: string | null;
  failureMessage?: string | null;
}

export interface DestinationSubmission {
  _id: string;
  approvalClaim?: ApprovalClaim | null;
  submissionType: DestinationSubmissionType;
  destinationId?: string | Destination | null;
  submittedBy: string | User;
  proposedData: ProposedDestinationData;
  status: DestinationSubmissionStatus;
  reviewedBy?: string | User | null;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  _id: string;
  actorId: string | User;
  actorName: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  entityLabel: string;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  ipAddress?: string | null;
  timestamp: string;
}

export interface AdminStats {
  destinations: { total: number; published: number; fieldVerified: number };
  routes: { active: number };
  providers: { verified: number };
  fieldSurveys: { pendingReview: number };
  advisories: { active: number };
  users: { tourists: number };
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  count?: number;
  total?: number;
  page?: number;
  pages?: number;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: Array<{ field?: string; message: string }>;
}
// ─── Notifications ───────────────────────────────────────────────────────────
export type NotificationCategory = 'submission' | 'assignment' | 'account' | 'destination';

/** Named AppNotification to avoid clashing with the DOM `Notification` type. */
export interface AppNotification {
  _id: string;
  type: string;
  category: NotificationCategory;
  title: string;
  message: string;
  entityType: 'destination_submission' | 'destination' | 'user' | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: AppNotification[];
  total: number;
  page: number;
  limit: number;
  unreadCount: number;
}
