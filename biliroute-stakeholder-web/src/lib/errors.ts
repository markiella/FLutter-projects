import type { FieldError } from '../types/index.ts';
import type { FieldErrors } from './proposal.ts';

/** Normalized API failure. `fieldErrors` carries the backend's `errors[]` when present. */
export class ApiError extends Error {
  status: number; // 0 = the server could not be reached
  fieldErrors: FieldError[];

  constructor(message: string, status: number, fieldErrors: FieldError[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export const isSuspendedError = (e: unknown): boolean =>
  e instanceof ApiError && e.status === 403 && /suspended/i.test(e.message);

/** Backend (Mongoose / express-validator) wording → a readable sentence. Unknown text passes through unchanged. */
export function friendlyMessage(message: string): string {
  if (/Path `[^`]+` is required\./.test(message)) return 'This field is required.';
  const min = message.match(/is less than minimum allowed value \(([^)]+)\)/);
  if (min) return `Must be ${min[1]} or more.`;
  if (/is not a valid enum value/.test(message)) return 'Choose one of the listed options.';
  if (/Cast to .* failed/.test(message)) return 'Enter a valid value.';
  return message;
}

const TRAVEL_KEYS: Record<string, string> = {
  estimatedTravelTimeFromNaval: 'travelTime',
  availableTransportModes: 'transportModes',
  mobileSignal: 'mobileSignal',
  bestVisitingSeason: 'bestSeason',
  difficulty: 'difficulty',
  estimatedFareFromNaval: 'fare',
};

/** Maps a backend field path (e.g. `location.municipality`, `packages.0.pricePerPerson`) to a form key. */
export function backendFieldToFormKey(field: string): string | null {
  const f = field.replace(/^proposedData\./, '');
  if (['name', 'category', 'description'].includes(f)) return f;
  if (f === 'geoJson' || f.startsWith('geoJson.')) return 'geoJson';
  let m = f.match(/^location\.(municipality|barangay|province|region)$/);
  if (m) return m[1];
  if (f === 'location') return 'municipality';
  m = f.match(/^fees\.(entrance|environmental|cottage)$/);
  if (m) return m[1];
  m = f.match(/^fees\.other\.(\d+)\.(label|amount)$/);
  if (m) return `otherFees.${m[1]}.${m[2]}`;
  if (f === 'fees.other' || f.startsWith('fees.other.')) return 'otherFees';
  m = f.match(/^travelInfo\.(\w+)/);
  if (m && TRAVEL_KEYS[m[1]]) return TRAVEL_KEYS[m[1]];
  m = f.match(/^content\.(thingsToDo|whatToBring|safetyReminders)/);
  if (m) return m[1];
  m = f.match(/^packages\.(\d+)\.(name|pricePerPerson|duration)$/);
  if (m) return `packages.${m[1]}.${m[2] === 'pricePerPerson' ? 'price' : m[2]}`;
  if (f === 'packages' || f.startsWith('packages.')) return 'packages';
  m = f.match(/^gallery\.(\d+)\.url$/);
  if (m) return `gallery.${m[1]}.url`;
  if (f === 'gallery' || f.startsWith('gallery.')) return 'gallery';
  return null;
}

/** Splits backend errors into per-field messages and a list of messages that cannot be attached to a field. */
export function mapBackendErrors(errors: FieldError[]): { fieldErrors: FieldErrors; general: string[] } {
  const fieldErrors: FieldErrors = {};
  const general: string[] = [];
  for (const e of errors) {
    const key = backendFieldToFormKey(e.field);
    const msg = friendlyMessage(e.message);
    if (key) fieldErrors[key] = fieldErrors[key] ? `${fieldErrors[key]} ${msg}` : msg;
    else general.push(`${e.field}: ${msg}`);
  }
  return { fieldErrors, general };
}
