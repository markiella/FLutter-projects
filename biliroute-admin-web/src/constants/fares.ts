// Mirrors biliroute-api/src/constants/fares.js — keep both in sync.
export const FARE_MODES = ['Bus', 'Van', 'Multicab', 'Jeepney', 'Tricycle', 'Habal-habal', 'Boat', 'Boat Charter', 'Ferry'] as const;
export type FareMode = (typeof FARE_MODES)[number];

/** Pakyaw / charter modes: the fare is agreed with the driver or boatman unless a rule says otherwise. */
export const NEGOTIABLE_MODES: readonly string[] = ['Tricycle', 'Habal-habal', 'Boat Charter'];

export const FARE_KINDS = ['official', 'estimate'] as const;
export type FareKind = (typeof FARE_KINDS)[number];
