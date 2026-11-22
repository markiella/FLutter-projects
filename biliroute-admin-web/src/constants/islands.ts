// Mirrors biliroute-api/src/constants/islands.js — keep both in sync.
// A boat is suggested only between two different islands.
export const ISLANDS = ['Biliran Mainland', 'Sambawan', 'Higatangan', 'Maripipi'] as const;

export type Island = (typeof ISLANDS)[number];
