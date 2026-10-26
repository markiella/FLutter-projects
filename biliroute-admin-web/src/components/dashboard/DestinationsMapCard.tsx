import React, { useEffect, useMemo, useState } from 'react';
import { Map, Marker, NavigationControl } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Link } from 'react-router-dom';
import { Map as MapIcon } from 'lucide-react';
import { destinationAdminApi } from '../../api/destinationAdmin.api';
import { LISTING_TYPES, CATEGORY_BY_LISTING_TYPE } from '../../constants/destinationCategories';
import { BILIRAN_MUNICIPALITIES } from '../../constants/municipalities';
import { MAP_STYLE_URL } from '../../constants/map';
import { DestinationDetailModal } from '../destinations/DestinationDetailModal';
import type { Destination, ListingType, DestinationCategory } from '../../types';

// Biliran Province's approximate geographic center — the default view before any destinations load.
const BILIRAN_CENTER = { longitude: 124.47, latitude: 11.58, zoom: 10 };

const LISTING_TYPE_COLOR: Record<ListingType, string> = {
  Go: '#15C6D9', // teal
  Eat: '#F59E0B', // warning/orange
  Stay: '#8B5CF6', // purple
};

export const DestinationsMapCard: React.FC = () => {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Destination | null>(null);

  const [listingType, setListingType] = useState<ListingType | 'all'>('all');
  const [category, setCategory] = useState<DestinationCategory | 'all'>('all');
  const [municipality, setMunicipality] = useState<string>('all');

  useEffect(() => {
    destinationAdminApi
      .getAllDestinations()
      .then(setDestinations)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load destinations.'))
      .finally(() => setLoading(false));
  }, []);

  // Category options narrow to the selected listing type; flattens across all three when "All".
  const categoryOptions = useMemo(() => {
    if (listingType === 'all') return Object.values(CATEGORY_BY_LISTING_TYPE).flat();
    return CATEGORY_BY_LISTING_TYPE[listingType];
  }, [listingType]);

  // Switching listing type resets category if it's no longer valid for the new type.
  useEffect(() => {
    if (category !== 'all' && !categoryOptions.includes(category)) setCategory('all');
  }, [categoryOptions, category]);

  const filtered = useMemo(() => {
    return destinations.filter((d) => {
      if (listingType !== 'all' && d.listingType !== listingType) return false;
      if (category !== 'all' && d.category !== category) return false;
      if (municipality !== 'all' && d.location.municipality !== municipality) return false;
      return true;
    });
  }, [destinations, listingType, category, municipality]);

  const selectStyle: React.CSSProperties = {
    padding: '0.5rem 0.75rem',
    borderRadius: '8px',
    border: '1px solid var(--card-border)',
    fontSize: '0.8rem',
    backgroundColor: '#FFFFFF',
    color: 'var(--text-primary)',
  };

  return (
    <div className="admin-card" style={{ position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <MapIcon size={18} color="var(--royal-blue)" />
            Destinations Map
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            {filtered.length} of {destinations.length} destinations shown
          </p>
        </div>
        <Link
          to="/destinations"
          style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--royal-blue)', textDecoration: 'none' }}
        >
          Manage Destinations
        </Link>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <select value={listingType} onChange={(e) => setListingType(e.target.value as ListingType | 'all')} style={selectStyle}>
          <option value="all">All Listing Types</option>
          {LISTING_TYPES.map((t) => (
            <option key={t} value={t}>{t === 'Go' ? 'Where to Go' : t === 'Eat' ? 'Where to Eat' : 'Where to Stay'}</option>
          ))}
        </select>

        <select value={category} onChange={(e) => setCategory(e.target.value as DestinationCategory | 'all')} style={selectStyle}>
          <option value="all">All Categories</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select value={municipality} onChange={(e) => setMunicipality(e.target.value)} style={selectStyle}>
          <option value="all">All Municipalities</option>
          {BILIRAN_MUNICIPALITIES.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div style={{ height: '360px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          Loading destinations…
        </div>
      ) : error ? (
        <div style={{ height: '360px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--status-danger)', fontSize: '0.85rem' }}>
          {error}
        </div>
      ) : (
        <div style={{ height: '360px', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--card-border)' }}>
          <Map
            initialViewState={BILIRAN_CENTER}
            mapStyle={MAP_STYLE_URL}
            style={{ width: '100%', height: '100%' }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            {filtered.map((d) => (
              <Marker
                key={d._id}
                longitude={d.geoJson.coordinates[0]}
                latitude={d.geoJson.coordinates[1]}
                onClick={(e) => {
                  e.originalEvent.stopPropagation();
                  setSelected(d);
                }}
              >
                <div
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    backgroundColor: LISTING_TYPE_COLOR[d.listingType],
                    border: '2px solid #fff',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
                    cursor: 'pointer',
                  }}
                />
              </Marker>
            ))}
          </Map>
        </div>
      )}

      <DestinationDetailModal destination={selected} onClose={() => setSelected(null)} />

      {/* Legend */}
      <div style={{ display: 'flex', gap: '1.25rem', marginTop: '0.875rem', flexWrap: 'wrap' }}>
        {LISTING_TYPES.map((t) => (
          <div key={t} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: LISTING_TYPE_COLOR[t], display: 'inline-block' }} />
            {t === 'Go' ? 'Where to Go' : t === 'Eat' ? 'Where to Eat' : 'Where to Stay'}
          </div>
        ))}
      </div>
    </div>
  );
};
