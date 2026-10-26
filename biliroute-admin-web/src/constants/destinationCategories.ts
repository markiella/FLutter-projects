// Mirrors biliroute-api/src/constants/destinationCategories.js — keep both in sync.
import type { DestinationCategory, ListingType } from '../types';

export const LISTING_TYPES: ListingType[] = ['Go', 'Eat', 'Stay'];

export const CATEGORY_BY_LISTING_TYPE: Record<ListingType, DestinationCategory[]> = {
  Go: ['Beach', 'Pools', 'Waterfalls', 'Highland Views', 'Hot Springs', 'Hiking', 'Islands'],
  Eat: ['Restaurant', 'Carinderia', 'Cafe', 'Street Food', 'Bakery'],
  Stay: ['Resort', 'Hotel', 'Homestay', 'Lodge', 'Guesthouse'],
};

export const ALL_CATEGORIES: DestinationCategory[] = Object.values(CATEGORY_BY_LISTING_TYPE).flat();
