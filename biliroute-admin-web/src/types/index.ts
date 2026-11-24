import type { Island } from '../constants/islands';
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
export type StartingPointType = 'Main Terminal' | 'Sub Terminal' | 'Waiting Shed' | 'Port';

export interface StartingPoint {
  _id: string;
  name: string; // must match the Route.originName strings it resolves to
  municipality: string;
  island?: Island | null;
  type?: StartingPointType | null;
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

export type ListingType = 'Go' | 'Eat' | 'Stay';
export type DestinationCategory =
  | 'Beach' | 'Pools' | 'Waterfalls' | 'Highland Views' | 'Hot Springs' | 'Hiking' | 'Islands'
  | 'Restaurant' | 'Carinderia' | 'Cafe' | 'Street Food' | 'Bakery'
  | 'Resort' | 'Hotel' | 'Homestay' | 'Lodge' | 'Guesthouse';
export type VerificationStatus = 'pending' | 'fieldSurveyed' | 'verified' | 'published' | 'archived';
export type PublicationStatus = 'draft' | 'published' | 'archived';

export interface Destination {
  _id: string;
  slug: string;
  name: string;
  listingType: ListingType;
  /** The same place listed under another type ("Same place as…"), linked both ways. */
  relatedListingIds?: string[];
  category: DestinationCategory;
  description: string;
  location: LocationInfo;
  geoJson: GeoJsonPoint;
  island?: Island | null;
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

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: [number, number][]; // [longitude, latitude] pairs
}

/** One boat crossing as listed by `GET /routes/sea-lanes`: the lane stored once for it (if any),
 * how many routes use it, and how many of their steps carry a copy that differs from the lane. */
export interface SeaLaneLeg {
  fromName: string;
  toName: string;
  transportMode: string;
  routes: number;
  activeRoutes: number;
  /** Route steps whose line differs from the lane in effect. */
  outOfSync: number;
  /** Route steps carrying a line although no lane is stored for the crossing. */
  unmanagedCopies: number;
  hasLane: boolean;
  /** The lane is the opposite direction's, reversed (this direction has none of its own). */
  laneIsReversed: boolean;
  coordinates: [number, number][] | null;
  points: number;
  lastEdited: string | null;
  /** [longitude, latitude] of each port, when known. */
  from: [number, number] | null;
  to: [number, number] | null;
}

export type NetworkLegKind = 'main' | 'spur' | 'trail' | 'connector' | 'sea';
export type NetworkJunctionKind = 'junction' | 'boat landing' | 'trailhead';

/** One stored part of the road network. Routes are composed from these when asked for. */
export interface NetworkLeg {
  _id: string;
  legId: string;
  kind: NetworkLegKind;
  fromName: string;
  toName: string;
  mode: string;
  modes: string[];
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  /** Worked out from the line on save. */
  distanceMeters: number;
  fare: { amount: number | null; negotiable: boolean; note?: string };
  travelTime: { minMin: number; maxMin: number };
  constraint: 'C1' | 'C2' | null;
  needsReview: boolean;
  bidirectional: boolean;
  isActive: boolean;
  note: string;
  source: string;
  updatedAt?: string;
}

export interface NetworkJunction {
  _id: string;
  junctionId: string;
  name: string;
  kind: NetworkJunctionKind;
  municipality: string;
  barangay: string;
  serves: string[];
  location: { type: 'Point'; coordinates: [number, number] };
  isActive: boolean;
}

export interface NetworkCheck {
  errors: { legId: string | null; message: string }[];
  warnings: { legId: string | null; message: string }[];
  stats: {
    legs: number;
    mainLegs: number;
    junctions: number;
    destinationsChecked: number;
    destinationsWithoutCoordinates: number;
    destinationsReachable: number;
    maxRoadConnectorM: number;
  };
  uncoveredDestinations: {
    name: string;
    listingType: string;
    municipality: string;
    distanceToRoadM: number | null;
    reason: string;
  }[];
}

/** A route as the logic composes it from the network parts (what `GET /network/preview` returns). */
export interface ComposedRoute {
  routeId: string;
  label: string;
  badge: string;
  originName: string;
  destinationName: string;
  totalFarePHP: number;
  totalDurationMinutes: number;
  numberOfTransfers: number;
  fareIsVariable: boolean;
  isAvailable: boolean;
  availabilityNote: string | null;
  steps: {
    sequence: number;
    fromName: string;
    toName: string;
    transportMode: string;
    farePHP: number;
    fareIsNegotiable: boolean;
    durationMinutes: number;
    transferNote: string | null;
    legIds: string[];
    needsReview: boolean;
  }[];
  geometry?: { kind: string; legIds: string[]; mode: string; coordinates: [number, number][] }[];
}

export interface NetworkPreview {
  origin: string;
  destination: string;
  reachable: boolean;
  routes: ComposedRoute[];
}

export interface SaveSeaLaneResult {
  routesUpdated: number;
  reverseRoutesUpdated: number;
}

export interface RouteStep {
  sequence: number;
  fromName: string;
  toName: string;
  transportMode: TransportMode;
  providerId?: string | TransportProvider | null;
  providerName?: string | null;
  farePHP: number;
  fareType: FareType;
  /** True for a fare that varies (fuel prices, driver, season, headcount) — farePHP stays as a
   * typical/reference amount, but the tourist app shows "Fare varies" instead of the number. */
  fareIsNegotiable: boolean;
  durationMinutes: number;
  fareSource: string;
  departureInfo?: string | null;
  arrivalInfo?: string | null;
  transferNote?: string | null;
  scheduleId?: string | TransportSchedule | null;
  /** Hand-traced real path for this leg (pasted GeoJSON LineString) — overrides the client's
   * live Mapbox Directions call for roads/trails it doesn't route well. Null = no override. */
  customPolyline?: GeoJsonLineString | null;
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

export type ReviewStatus = 'visible' | 'hidden' | 'reported';

export interface ReviewOwnerReply {
  text: string;
  repliedBy: string | User;
  repliedAt: string;
}

export interface Review {
  _id: string;
  destinationId: string | Destination;
  userId: string | User;
  rating: number;
  comment: string;
  status: ReviewStatus;
  ownerReply: ReviewOwnerReply | null;
  createdAt: string;
  updatedAt: string;
}

export type EventCategory = 'Festival' | 'Cultural' | 'Sports' | 'Religious' | 'Tourism' | 'Other';

export interface LocalEvent {
  _id: string;
  title: string;
  description: string;
  category: EventCategory;
  startDate: string;
  endDate: string | null;
  location: string;
  imageUrl: string | null;
  isActive: boolean;
  createdBy?: string | User | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Support content (tourist app Profile tab: safety / help / legal / about) ──────────────────

export type EmergencyContactCategory =
  | 'National Hotline' | 'Disaster Response' | 'Coast Guard' | 'Police'
  | 'Fire' | 'Hospital' | 'Tourism Office' | 'Other';

export interface EmergencyContact {
  _id: string;
  name: string;
  category: EmergencyContactCategory;
  /** Empty string = placeholder: the tourist app shows "Number not yet provided". */
  phone: string;
  municipality: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type GatewayMode = 'Plane' | 'Bus' | 'Van' | 'Ferry' | 'RoRo' | 'Jeepney' | 'Tricycle' | 'Taxi' | 'Walk' | 'Other';

export interface GatewayStep {
  mode: GatewayMode;
  fromName: string;
  toName: string;
  durationText: string;
  fareText: string;
  note: string;
}

/** "Getting to Biliran": one way of reaching the island from outside, shown when the tourist is not there yet. */
export interface TravelGateway {
  _id: string;
  name: string;
  summary: string;
  steps: GatewayStep[];
  arrivalStartingPoint: string;
  totalTimeText: string;
  fareRangeText: string;
  tips: string[];
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FaqItem {
  _id: string;
  question: string;
  answer: string;
  category: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ContentPageSlug = 'privacy' | 'terms' | 'about' | 'credits' | 'contact';

export interface ContentPage {
  _id?: string;
  slug: ContentPageSlug;
  title: string;
  body: string;
  meta: Record<string, string>;
  isPublished: boolean;
  /** True when this slug has never been saved — the admin list returns an empty stub for it. */
  _empty?: boolean;
  updatedAt?: string;
}

export type IssueReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';
export type IssueReportTarget = 'destination' | 'route' | 'starting_point' | 'app' | 'other';

export interface IssueReport {
  _id: string;
  reporterName: string;
  reporterEmail: string;
  targetType: IssueReportTarget;
  targetLabel: string;
  message: string;
  status: IssueReportStatus;
  adminNote: string;
  resolvedAt: string | null;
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

export interface AlgorithmSpeeds {
  bus: number;
  van: number;
  multicab: number;
  tricycle: number;
  habalHabal: number;
  walking: number;
  sikadSikad: number;
  motorcycle: number;
}

export interface AlgorithmOsrm {
  walkingBaseUrl: string;
  walkingProfile: string;
  drivingBaseUrl: string;
  drivingProfile: string;
  timeoutMs: number;
}

/** Starting-point suggestion algorithm parameters (thesis Tables 4.6 and 4.7). */
export interface AlgorithmParameters {
  _id: string;
  farThresholdM: number;
  walkingRangeM: number;
  maxRoadConnectorM: number;
  roadsidePlaceM: number;
  roadsideDetourM: number;
  maxRoadOffsetM: number;
  outsideBiliranM: number;
  mapStopRadiusM: number;
  /** Phase 4: compose boat trips from the network instead of the stored sea routes. */
  composeSeaTrips: boolean;
  candidateCount: number;
  maxAccuracyM: number;
  maxFixAgeSeconds: number;
  speeds: AlgorithmSpeeds;
  osrm: AlgorithmOsrm;
  /** Advice shown when the suggested starting point is farther than T, and its safety tips. */
  roadsideMessage: string;
  roadsideTips: string[];
  /** Note shown under every suggestion. */
  estimateNote: string;
  /** Minutes allowed to change rides (before a road ride / before a boat), in the journey's times. */
  transferBufferMinutes: number;
  boatTransferBufferMinutes: number;
  /** The ride from a starting point to the route's first boarding place inside one town. */
  inTownRideMode: 'Tricycle' | 'Multicab';
  updatedAt: string;
}

export type AuditAction =
  | 'modified_algorithm_parameters'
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
  submittedBy: string | User | null;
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

export interface AnalyticsCount {
  label: string;
  count: number;
}

export interface AdminAnalytics {
  generatedAt: string;
  destinationsByMunicipality: AnalyticsCount[];
  destinationsByCategory: AnalyticsCount[];
  routesByType: AnalyticsCount[];
  transportModeUsage: AnalyticsCount[];
  advisoriesBySeverity: AnalyticsCount[];
  usersByRole: AnalyticsCount[];
  providersByVerification: AnalyticsCount[];
  reviews: { totalReviews: number; averageRating: number };
  queriesByTransportType: AnalyticsCount[];
  queriesLast7Days: { date: string; count: number }[];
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
