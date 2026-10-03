// Types mirror the REAL backend contracts (biliroute-api). Verified against live route
// responses in the Phase 4B audit — nothing here is invented.

export const DESTINATION_CATEGORIES = ['Island', 'Beach', 'Falls', 'Forest', 'Historical', 'Others'] as const;
export type DestinationCategory = (typeof DESTINATION_CATEGORIES)[number];

export const TRAVEL_DIFFICULTIES = ['Easy', 'Moderate', 'Difficult', 'Extreme'] as const;
export type TravelDifficulty = (typeof TRAVEL_DIFFICULTIES)[number];

export type UserRole = 'tourist' | 'admin' | 'stakeholder';
export type AccountStatus = 'active' | 'suspended';

/** `user` as returned by POST /auth/login and GET /auth/me (secrets are stripped server-side). */
export interface User {
  _id: string;
  fullName: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
  phoneNumber?: string;
  /** Raw destination id, or null when unassigned. Present-but-dangling is detected via my-destination 404. */
  assignedDestinationId: string | null;
  accountStatus: AccountStatus;
  verifiedAt?: string | null;
  createdAt: string;
}

export interface OtherFee {
  label: string;
  amount: number;
}

export interface TourPackage {
  name: string;
  pricePerPerson: number;
  duration: string;
  inclusions?: string[];
  isPopular?: boolean;
}

export interface GalleryItem {
  url: string;
  caption?: string;
  isPrimary?: boolean;
}

export type PublicationStatus = 'draft' | 'published' | 'archived';

/** GET /stakeholder/my-destination `data`. Only the whitelisted fields are editable by a stakeholder. */
export interface Destination {
  _id: string;
  slug: string; // admin-only
  name: string;
  category: DestinationCategory;
  description: string;
  location: { municipality: string; barangay?: string | null; province?: string; region?: string };
  geoJson: { type: 'Point'; coordinates: [number, number] }; // [longitude, latitude]
  fees: { entrance: number; environmental: number; cottage: number | null; other: OtherFee[] };
  travelInfo: {
    estimatedTravelTimeFromNaval: string;
    availableTransportModes: string[];
    mobileSignal: string;
    bestVisitingSeason: string;
    difficulty: TravelDifficulty;
    estimatedFareFromNaval: number;
  };
  content: { thingsToDo: string[]; whatToBring: string[]; safetyReminders: string[] };
  packages: TourPackage[];
  gallery: GalleryItem[];
  // Admin-controlled — displayed read-only, never sent.
  verificationStatus: string;
  publicationStatus: PublicationStatus;
  isFieldVerified?: boolean;
  rating?: number | null;
  updatedAt?: string;
}

/** The body a stakeholder may send as `proposedData` (backend whitelist; every key optional). */
export interface ProposedData {
  name?: string;
  category?: string;
  description?: string;
  location?: { municipality?: string; barangay?: string | null; province?: string; region?: string };
  geoJson?: { type: 'Point'; coordinates: [number, number] };
  fees?: { entrance?: number; environmental?: number; cottage?: number | null; other?: OtherFee[] };
  travelInfo?: {
    estimatedTravelTimeFromNaval?: string;
    availableTransportModes?: string[];
    mobileSignal?: string;
    bestVisitingSeason?: string;
    difficulty?: string;
    estimatedFareFromNaval?: number;
  };
  content?: { thingsToDo?: string[]; whatToBring?: string[]; safetyReminders?: string[] };
  packages?: TourPackage[];
  gallery?: GalleryItem[];
}

export type SubmissionType = 'create' | 'edit';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

/** Item of GET /stakeholder/my-submissions (and the `data` of create / resubmit). */
export interface Submission {
  _id: string;
  submissionType: SubmissionType;
  /** Populated summary for edits and approved creates; a bare id or null otherwise. */
  destinationId: null | string | { _id: string; slug: string; name: string; publicationStatus: PublicationStatus };
  proposedData: ProposedData;
  status: SubmissionStatus;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FieldError {
  field: string;
  message: string;
}

// ─── Notifications (GET /notifications …) ───────────────────────────────────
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

export interface NotificationQuery {
  unread?: boolean;
  category?: NotificationCategory;
  page?: number;
  limit?: number;
}
