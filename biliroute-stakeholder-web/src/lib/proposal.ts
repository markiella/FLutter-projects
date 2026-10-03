// Form ⇄ proposal logic. Pure functions, no React, no I/O — unit-tested with `npm test`.
//
// Contract facts (verified against the backend, Phase 4B audit):
//  • The backend merges an edit BY FIELD: only keys present in `proposedData` change anything.
//    So an edit must contain ONLY the fields the stakeholder actually changed.
//  • Arrays (fees.other, packages, gallery, travelInfo.availableTransportModes, content.*) and
//    geoJson are replaced whole when sent; explicit `null` clears (fees.cottage, location.barangay).
//  • A create needs name, category, location.municipality and geoJson; other omitted fields
//    receive the backend's own defaults — the portal never invents values.

import type { Destination, ProposedData } from '../types/index.ts';

// ── Form model (all inputs are strings; list fields are one-item-per-line text) ────────────

export interface PackageForm {
  name: string;
  price: string;
  duration: string;
  inclusionsText: string;
  isPopular: boolean;
}
export interface GalleryForm {
  url: string;
  caption: string;
  isPrimary: boolean;
}
export interface OtherFeeForm {
  label: string;
  amount: string;
}

export interface FormValues {
  name: string;
  category: string;
  description: string;
  municipality: string;
  barangay: string;
  province: string;
  region: string;
  latitude: string;
  longitude: string;
  entrance: string;
  environmental: string;
  cottage: string;
  otherFees: OtherFeeForm[];
  travelTime: string;
  transportModesText: string;
  mobileSignal: string;
  bestSeason: string;
  difficulty: string;
  fare: string;
  thingsToDoText: string;
  whatToBringText: string;
  safetyRemindersText: string;
  packages: PackageForm[];
  gallery: GalleryForm[];
}

export type FieldErrors = Record<string, string>;

export function emptyFormValues(): FormValues {
  return {
    name: '', category: '', description: '',
    municipality: '', barangay: '', province: '', region: '',
    latitude: '', longitude: '',
    entrance: '', environmental: '', cottage: '', otherFees: [],
    travelTime: '', transportModesText: '', mobileSignal: '', bestSeason: '', difficulty: '', fare: '',
    thingsToDoText: '', whatToBringText: '', safetyRemindersText: '',
    packages: [], gallery: [],
  };
}

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));
const linesOf = (a: string[] | undefined | null): string => (a ?? []).join('\n');

/** Destination (as returned by the API) → editable form values. */
export function destinationToForm(d: Partial<Destination>): FormValues {
  const coords = d.geoJson?.coordinates;
  return {
    name: str(d.name),
    category: str(d.category),
    description: str(d.description),
    municipality: str(d.location?.municipality),
    barangay: str(d.location?.barangay),
    province: str(d.location?.province),
    region: str(d.location?.region),
    latitude: coords ? str(coords[1]) : '',
    longitude: coords ? str(coords[0]) : '',
    entrance: str(d.fees?.entrance),
    environmental: str(d.fees?.environmental),
    cottage: str(d.fees?.cottage),
    otherFees: (d.fees?.other ?? []).map((o) => ({ label: str(o.label), amount: str(o.amount) })),
    travelTime: str(d.travelInfo?.estimatedTravelTimeFromNaval),
    transportModesText: linesOf(d.travelInfo?.availableTransportModes),
    mobileSignal: str(d.travelInfo?.mobileSignal),
    bestSeason: str(d.travelInfo?.bestVisitingSeason),
    difficulty: str(d.travelInfo?.difficulty),
    fare: str(d.travelInfo?.estimatedFareFromNaval),
    thingsToDoText: linesOf(d.content?.thingsToDo),
    whatToBringText: linesOf(d.content?.whatToBring),
    safetyRemindersText: linesOf(d.content?.safetyReminders),
    packages: (d.packages ?? []).map((p) => ({
      name: str(p.name), price: str(p.pricePerPerson), duration: str(p.duration),
      inclusionsText: linesOf(p.inclusions), isPopular: Boolean(p.isPopular),
    })),
    gallery: (d.gallery ?? []).map((g) => ({ url: str(g.url), caption: str(g.caption), isPrimary: Boolean(g.isPrimary) })),
  };
}

/**
 * Overlays a stored proposal on the current destination — used to pre-fill a RESUBMIT of a
 * rejected edit with exactly what the stakeholder proposed before. Objects merge by field,
 * arrays and geoJson replace, mirroring how the backend applies a proposal.
 */
export function overlayProposal(dest: Destination, p: ProposedData): Destination {
  const out: Destination = JSON.parse(JSON.stringify(dest));
  if (p.name !== undefined) out.name = p.name;
  if (p.category !== undefined) out.category = p.category as Destination['category'];
  if (p.description !== undefined) out.description = p.description;
  if (p.location) Object.assign(out.location, p.location);
  if (p.geoJson) out.geoJson = { type: 'Point', coordinates: p.geoJson.coordinates };
  if (p.fees) Object.assign(out.fees, p.fees);
  if (p.travelInfo) Object.assign(out.travelInfo, p.travelInfo);
  if (p.content) Object.assign(out.content, p.content);
  if (p.packages) out.packages = p.packages;
  if (p.gallery) out.gallery = p.gallery;
  return out;
}

// ── Parsing ───────────────────────────────────────────────────────────────────────────

export interface Parsed {
  name: string;
  category: string;
  description: string;
  municipality: string;
  barangay: string;
  province: string;
  region: string;
  coordinates: [number, number] | null;
  entrance: number | null;
  environmental: number | null;
  cottage: number | null;
  otherFees: { label: string; amount: number | null }[];
  travelTime: string;
  transportModes: string[];
  mobileSignal: string;
  bestSeason: string;
  difficulty: string;
  fare: number | null;
  thingsToDo: string[];
  whatToBring: string[];
  safetyReminders: string[];
  packages: { name: string; price: number | null; duration: string; inclusions: string[]; isPopular: boolean }[];
  gallery: { url: string; caption: string; isPrimary: boolean }[];
}

const NUMBER_RE = /^-?\d+(\.\d+)?$/;

/** '' → null; a valid decimal → number; anything else → NaN (reported as an error by validation). */
export function parseNumber(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  return NUMBER_RE.test(t) ? Number(t) : NaN;
}

export function parseLines(s: string): string[] {
  return s.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
}

export function parseForm(f: FormValues): Parsed {
  const lat = parseNumber(f.latitude);
  const lng = parseNumber(f.longitude);
  return {
    name: f.name.trim(),
    category: f.category,
    description: f.description.trim(),
    municipality: f.municipality.trim(),
    barangay: f.barangay.trim(),
    province: f.province.trim(),
    region: f.region.trim(),
    coordinates: lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng) ? null : [lng, lat],
    entrance: parseNumber(f.entrance),
    environmental: parseNumber(f.environmental),
    cottage: parseNumber(f.cottage),
    otherFees: f.otherFees.map((o) => ({ label: o.label.trim(), amount: parseNumber(o.amount) })),
    travelTime: f.travelTime.trim(),
    transportModes: parseLines(f.transportModesText),
    mobileSignal: f.mobileSignal.trim(),
    bestSeason: f.bestSeason.trim(),
    difficulty: f.difficulty,
    fare: parseNumber(f.fare),
    thingsToDo: parseLines(f.thingsToDoText),
    whatToBring: parseLines(f.whatToBringText),
    safetyReminders: parseLines(f.safetyRemindersText),
    packages: f.packages.map((p) => ({
      name: p.name.trim(), price: parseNumber(p.price), duration: p.duration.trim(),
      inclusions: parseLines(p.inclusionsText), isPopular: p.isPopular,
    })),
    gallery: f.gallery.map((g) => ({ url: g.url.trim(), caption: g.caption.trim(), isPrimary: g.isPrimary })),
  };
}

// ── Client-side validation (usability only — the backend is authoritative) ────────────────
// Rules are copied from the backend schema/validators; none are invented.

export function validateForm(f: FormValues, categories: readonly string[], difficulties: readonly string[]): FieldErrors {
  const e: FieldErrors = {};
  const need = (key: string, v: string, msg: string) => { if (v.trim() === '') e[key] = msg; };

  need('name', f.name, 'Enter the destination name.');
  if (f.category === '') e.category = 'Choose a category.';
  else if (!categories.includes(f.category)) e.category = 'Choose one of the listed categories.';
  need('municipality', f.municipality, 'Enter the municipality.');

  const lat = parseNumber(f.latitude);
  const lng = parseNumber(f.longitude);
  if (f.latitude.trim() === '' || f.longitude.trim() === '') e.geoJson = 'Enter both latitude and longitude.';
  else if (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng)) e.geoJson = 'Latitude and longitude must be numbers.';
  else if (lat < -90 || lat > 90) e.geoJson = 'Latitude must be between -90 and 90.';
  else if (lng < -180 || lng > 180) e.geoJson = 'Longitude must be between -180 and 180.';

  const money = (key: string, v: string, label: string, required: boolean) => {
    const n = parseNumber(v);
    if (n === null) { if (required) e[key] = `Enter ${label} (use 0 if there is no charge).`; return; }
    if (Number.isNaN(n)) e[key] = `${label[0].toUpperCase()}${label.slice(1)} must be a number.`;
    else if (n < 0) e[key] = `${label[0].toUpperCase()}${label.slice(1)} cannot be negative.`;
  };
  // entrance/environmental are required numbers on the backend once the fees object is touched;
  // for a create they are optional (backend default 0), so they are only checked when filled in.
  money('entrance', f.entrance, 'the entrance fee', false);
  money('environmental', f.environmental, 'the environmental fee', false);
  money('cottage', f.cottage, 'the cottage fee', false);
  money('fare', f.fare, 'the estimated fare', false);

  f.otherFees.forEach((o, i) => {
    need(`otherFees.${i}.label`, o.label, 'Enter a label for this fee.');
    const n = parseNumber(o.amount);
    if (n === null) e[`otherFees.${i}.amount`] = 'Enter an amount.';
    else if (Number.isNaN(n) || n < 0) e[`otherFees.${i}.amount`] = 'Amount must be a number, 0 or more.';
  });

  if (f.difficulty !== '' && !difficulties.includes(f.difficulty)) e.difficulty = 'Choose one of the listed difficulty levels.';

  f.packages.forEach((p, i) => {
    need(`packages.${i}.name`, p.name, 'Enter the package name.');
    need(`packages.${i}.duration`, p.duration, 'Enter the package duration.');
    const n = parseNumber(p.price);
    if (n === null) e[`packages.${i}.price`] = 'Enter the price per person.';
    else if (Number.isNaN(n) || n < 0) e[`packages.${i}.price`] = 'Price must be a number, 0 or more.';
  });

  f.gallery.forEach((g, i) => {
    need(`gallery.${i}.url`, g.url, 'Enter the image URL.');
  });

  return e;
}

// ── Proposal building ─────────────────────────────────────────────────────────────────

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export interface BuiltProposal {
  proposal: ProposedData;
  /** Dot-paths (or array/geoJson roots) that differ from the original — used to scope validation errors. */
  changedPaths: string[];
}

/**
 * EDIT: the minimal proposal — only what differs from the destination the stakeholder started from.
 * Untouched fields (including untouched nested siblings) are never included, so they are preserved
 * by the backend's field-level merge. Blank optional strings that were previously filled become
 * explicit clears (null for barangay/cottage, '' elsewhere); nothing else is invented.
 */
export function buildEditProposal(original: FormValues, current: FormValues): BuiltProposal {
  const o = parseForm(original);
  const c = parseForm(current);
  const p: ProposedData = {};
  const changed: string[] = [];
  const mark = (path: string) => changed.push(path);

  if (c.name !== o.name) { p.name = c.name; mark('name'); }
  if (c.category !== o.category) { p.category = c.category; mark('category'); }
  if (c.description !== o.description) { p.description = c.description; mark('description'); }

  const loc: NonNullable<ProposedData['location']> = {};
  if (c.municipality !== o.municipality) { loc.municipality = c.municipality; mark('location.municipality'); }
  if (c.barangay !== o.barangay) { loc.barangay = c.barangay === '' ? null : c.barangay; mark('location.barangay'); }
  if (c.province !== o.province) { loc.province = c.province; mark('location.province'); }
  if (c.region !== o.region) { loc.region = c.region; mark('location.region'); }
  if (Object.keys(loc).length) p.location = loc;

  if (!same(c.coordinates, o.coordinates) || (c.coordinates === null && (current.latitude !== original.latitude || current.longitude !== original.longitude))) {
    if (c.coordinates) p.geoJson = { type: 'Point', coordinates: c.coordinates };
    mark('geoJson');
  }

  const fees: NonNullable<ProposedData['fees']> = {};
  if (c.entrance !== o.entrance) { if (c.entrance !== null) fees.entrance = c.entrance; mark('fees.entrance'); }
  if (c.environmental !== o.environmental) { if (c.environmental !== null) fees.environmental = c.environmental; mark('fees.environmental'); }
  if (c.cottage !== o.cottage) { fees.cottage = c.cottage; mark('fees.cottage'); } // null = explicit clear
  if (!same(c.otherFees, o.otherFees)) {
    fees.other = c.otherFees.map((x) => ({ label: x.label, amount: x.amount ?? 0 }));
    mark('fees.other');
  }
  if (Object.keys(fees).length) p.fees = fees;

  const ti: NonNullable<ProposedData['travelInfo']> = {};
  if (c.travelTime !== o.travelTime) { ti.estimatedTravelTimeFromNaval = c.travelTime; mark('travelInfo.estimatedTravelTimeFromNaval'); }
  if (!same(c.transportModes, o.transportModes)) { ti.availableTransportModes = c.transportModes; mark('travelInfo.availableTransportModes'); }
  if (c.mobileSignal !== o.mobileSignal) { ti.mobileSignal = c.mobileSignal; mark('travelInfo.mobileSignal'); }
  if (c.bestSeason !== o.bestSeason) { ti.bestVisitingSeason = c.bestSeason; mark('travelInfo.bestVisitingSeason'); }
  if (c.difficulty !== o.difficulty && c.difficulty !== '') { ti.difficulty = c.difficulty; mark('travelInfo.difficulty'); }
  if (c.fare !== o.fare) { if (c.fare !== null) ti.estimatedFareFromNaval = c.fare; mark('travelInfo.estimatedFareFromNaval'); }
  if (Object.keys(ti).length) p.travelInfo = ti;

  const ct: NonNullable<ProposedData['content']> = {};
  if (!same(c.thingsToDo, o.thingsToDo)) { ct.thingsToDo = c.thingsToDo; mark('content.thingsToDo'); }
  if (!same(c.whatToBring, o.whatToBring)) { ct.whatToBring = c.whatToBring; mark('content.whatToBring'); }
  if (!same(c.safetyReminders, o.safetyReminders)) { ct.safetyReminders = c.safetyReminders; mark('content.safetyReminders'); }
  if (Object.keys(ct).length) p.content = ct;

  if (!same(c.packages, o.packages)) {
    p.packages = c.packages.map((x) => ({
      name: x.name, pricePerPerson: x.price ?? 0, duration: x.duration, inclusions: x.inclusions, isPopular: x.isPopular,
    }));
    mark('packages');
  }
  if (!same(c.gallery, o.gallery)) {
    p.gallery = c.gallery.map((x) => ({ url: x.url, caption: x.caption, isPrimary: x.isPrimary }));
    mark('gallery');
  }

  return { proposal: p, changedPaths: changed };
}

/**
 * CREATE: every required field plus ONLY the optional fields the stakeholder filled in.
 * Blank optional inputs are omitted so the backend applies its own defaults.
 */
export function buildCreateProposal(current: FormValues): BuiltProposal {
  const c = parseForm(current);
  const p: ProposedData = {};
  const changed: string[] = [];

  p.name = c.name; changed.push('name');
  p.category = c.category; changed.push('category');
  if (c.description !== '') { p.description = c.description; changed.push('description'); }

  p.location = { municipality: c.municipality };
  changed.push('location.municipality');
  if (c.barangay !== '') p.location.barangay = c.barangay;
  if (c.province !== '') p.location.province = c.province;
  if (c.region !== '') p.location.region = c.region;

  if (c.coordinates) p.geoJson = { type: 'Point', coordinates: c.coordinates };
  changed.push('geoJson');

  const fees: NonNullable<ProposedData['fees']> = {};
  if (c.entrance !== null) fees.entrance = c.entrance;
  if (c.environmental !== null) fees.environmental = c.environmental;
  if (c.cottage !== null) fees.cottage = c.cottage;
  if (c.otherFees.length) fees.other = c.otherFees.map((x) => ({ label: x.label, amount: x.amount ?? 0 }));
  if (Object.keys(fees).length) p.fees = fees;

  const ti: NonNullable<ProposedData['travelInfo']> = {};
  if (c.travelTime !== '') ti.estimatedTravelTimeFromNaval = c.travelTime;
  if (c.transportModes.length) ti.availableTransportModes = c.transportModes;
  if (c.mobileSignal !== '') ti.mobileSignal = c.mobileSignal;
  if (c.bestSeason !== '') ti.bestVisitingSeason = c.bestSeason;
  if (c.difficulty !== '') ti.difficulty = c.difficulty;
  if (c.fare !== null) ti.estimatedFareFromNaval = c.fare;
  if (Object.keys(ti).length) p.travelInfo = ti;

  const ct: NonNullable<ProposedData['content']> = {};
  if (c.thingsToDo.length) ct.thingsToDo = c.thingsToDo;
  if (c.whatToBring.length) ct.whatToBring = c.whatToBring;
  if (c.safetyReminders.length) ct.safetyReminders = c.safetyReminders;
  if (Object.keys(ct).length) p.content = ct;

  if (c.packages.length) {
    p.packages = c.packages.map((x) => ({ name: x.name, pricePerPerson: x.price ?? 0, duration: x.duration, inclusions: x.inclusions, isPopular: x.isPopular }));
  }
  if (c.gallery.length) p.gallery = c.gallery.map((x) => ({ url: x.url, caption: x.caption, isPrimary: x.isPrimary }));

  return { proposal: p, changedPaths: changed };
}

/** Keep only errors that concern something the stakeholder changed (legacy data they didn't touch must not block them). */
export function scopeErrorsToChanges(errors: FieldErrors, changedPaths: string[]): FieldErrors {
  const formKeyToPaths: Record<string, string[]> = {
    municipality: ['location.municipality'], geoJson: ['geoJson'],
    entrance: ['fees.entrance'], environmental: ['fees.environmental'], cottage: ['fees.cottage'],
    fare: ['travelInfo.estimatedFareFromNaval'], difficulty: ['travelInfo.difficulty'],
  };
  const out: FieldErrors = {};
  for (const [key, msg] of Object.entries(errors)) {
    const root = key.split('.')[0];
    const candidates = formKeyToPaths[key] ?? [root === 'otherFees' ? 'fees.other' : root];
    if (candidates.some((c) => changedPaths.includes(c))) out[key] = msg;
  }
  return out;
}

// ── Display helpers ───────────────────────────────────────────────────────────────────

/** Mirrors the backend's flattening: objects → dot-paths; arrays and geoJson stay whole. */
export function flattenProposal(p: unknown, prefix = ''): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  if (p === null || typeof p !== 'object' || Array.isArray(p)) return out;
  for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
    if (v === undefined) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (path !== 'geoJson' && v !== null && typeof v === 'object' && !Array.isArray(v)) out.push(...flattenProposal(v, path));
    else out.push([path, v]);
  }
  return out;
}

export function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, k) => (acc !== null && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), obj);
}

const LABELS: Record<string, string> = {
  name: 'Name', category: 'Category', description: 'Description',
  'location.municipality': 'Municipality', 'location.barangay': 'Barangay', 'location.province': 'Province', 'location.region': 'Region',
  geoJson: 'GPS coordinates (longitude, latitude)',
  'fees.entrance': 'Entrance fee', 'fees.environmental': 'Environmental fee', 'fees.cottage': 'Cottage fee', 'fees.other': 'Other fees',
  'travelInfo.estimatedTravelTimeFromNaval': 'Travel time from Naval', 'travelInfo.availableTransportModes': 'Transport modes',
  'travelInfo.mobileSignal': 'Mobile signal', 'travelInfo.bestVisitingSeason': 'Best season to visit', 'travelInfo.difficulty': 'Difficulty',
  'travelInfo.estimatedFareFromNaval': 'Estimated fare from Naval',
  'content.thingsToDo': 'Things to do', 'content.whatToBring': 'What to bring', 'content.safetyReminders': 'Safety reminders',
  packages: 'Tour packages', gallery: 'Gallery',
};
export const pathLabel = (path: string): string => LABELS[path] ?? path;

/** Human-readable value for the review / history views. Never shows raw JSON for simple values. */
export function displayValue(v: unknown): string {
  if (v === undefined) return '—';
  if (v === null) return '(cleared)';
  if (typeof v === 'string') return v === '' ? '(empty)' : v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return '(none)';
    return v.map((x) => (typeof x === 'object' && x !== null ? Object.values(x as object).filter((y) => y !== '' && y !== null && y !== undefined).join(' · ') : String(x))).join('; ');
  }
  if (typeof v === 'object' && v !== null && 'coordinates' in v) {
    const c = (v as { coordinates: [number, number] }).coordinates;
    return `${c[0]}, ${c[1]}`;
  }
  return JSON.stringify(v);
}

// ── Edit validation (scoped to what the stakeholder actually changed) ─────────────────────

/**
 * Builds the minimal edit proposal AND validates it. Errors are limited to fields the stakeholder
 * changed, so pre-existing legacy data they never touched cannot block their submission. A
 * previously-numeric fee/fare that was blanked is reported (never silently dropped).
 */
export function validateEdit(
  original: FormValues,
  current: FormValues,
  categories: readonly string[],
  difficulties: readonly string[],
): { built: BuiltProposal; errors: FieldErrors } {
  const built = buildEditProposal(original, current);
  const errors = scopeErrorsToChanges(validateForm(current, categories, difficulties), built.changedPaths);
  const o = parseForm(original);
  const c = parseForm(current);
  const blanked = (key: string, path: string, ov: number | null, cv: number | null, msg: string) => {
    if (built.changedPaths.includes(path) && ov !== null && cv === null) errors[key] = msg;
  };
  blanked('entrance', 'fees.entrance', o.entrance, c.entrance, 'Enter the entrance fee (use 0 if there is no charge).');
  blanked('environmental', 'fees.environmental', o.environmental, c.environmental, 'Enter the environmental fee (use 0 if there is no charge).');
  blanked('fare', 'travelInfo.estimatedFareFromNaval', o.fare, c.fare, 'Enter the estimated fare (use 0 if unknown/none).');
  return { built, errors };
}

/** Validation for a CREATE: full required-field check on everything entered. */
export function validateCreate(current: FormValues, categories: readonly string[], difficulties: readonly string[]) {
  return { built: buildCreateProposal(current), errors: validateForm(current, categories, difficulties) };
}
