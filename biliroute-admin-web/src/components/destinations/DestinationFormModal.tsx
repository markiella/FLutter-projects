import ImageUploadButton from '../common/ImageUploadButton';
import { ISLANDS, type Island } from '../../constants/islands';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Trash2, MapPin, AlertCircle } from 'lucide-react';
import type { Destination, DestinationCategory, ListingType, TravelDifficulty, TourPackage, GalleryItem } from '../../types';
import { CATEGORY_BY_LISTING_TYPE, LISTING_TYPES } from '../../constants/destinationCategories';

interface DestinationFormModalProps {
  destination?: Destination | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Partial<Destination>) => Promise<void>;
  /** Every listing, for "Same place as…". */
  allDestinations?: Destination[];
}

/** Metres between two [lng, lat] points (to suggest listings at the same spot). */
const metresBetween = (a?: [number, number], b?: [number, number]) => {
  if (!a || !b) return Infinity;
  const t = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * t) / 2) ** 2 + Math.cos(a[1] * t) * Math.cos(b[1] * t) * Math.sin(((b[0] - a[0]) * t) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};

const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  Go: 'Where to Go',
  Eat: 'Where to Eat',
  Stay: 'Where to Stay',
};
const DIFFICULTIES: TravelDifficulty[] = ['Easy', 'Moderate', 'Difficult', 'Extreme'];
const TRANSPORT_MODES = ['Multicab', 'Habal-habal', 'Boat Charter', 'Van', 'Jeepney', 'Boat', 'Ferry', 'Tricycle'];

export const DestinationFormModal: React.FC<DestinationFormModalProps> = ({
  destination,
  isOpen,
  onClose,
  onSubmit,
  allDestinations = [],
}) => {
  const isEdit = Boolean(destination);
  // "Same place as…": the other listings of this place (Go / Eat / Stay); saved both ways by the API.
  const [relatedIds, setRelatedIds] = useState<string[]>([]);

  // General Information
  const [name, setName] = useState<string>('');
  const [slug, setSlug] = useState<string>('');
  const [listingType, setListingType] = useState<ListingType>('Go');
  const [category, setCategory] = useState<DestinationCategory>('Islands');
  const [description, setDescription] = useState<string>('');

  // Location & Coordinates
  const [municipality, setMunicipality] = useState<string>('');
  const [island, setIsland] = useState<Island | ''>('');
  const [barangay, setBarangay] = useState<string>('');
  const [province, setProvince] = useState<string>('Biliran Province');
  const [region, setRegion] = useState<string>('Eastern Visayas (Region VIII)');
  const [latitude, setLatitude] = useState<string>('');
  const [longitude, setLongitude] = useState<string>('');

  // Fees
  const [entranceFee, setEntranceFee] = useState<number>(0);
  const [environmentalFee, setEnvironmentalFee] = useState<number>(0);
  const [cottageFee, setCottageFee] = useState<string>('');

  // Travel Info
  const [travelTime, setTravelTime] = useState<string>('');
  const [selectedModes, setSelectedModes] = useState<string[]>([]);
  const [mobileSignal, setMobileSignal] = useState<string>('');
  const [bestSeason, setBestSeason] = useState<string>('');
  const [difficulty, setDifficulty] = useState<TravelDifficulty>('Moderate');
  const [estimatedFare, setEstimatedFare] = useState<number>(0);

  // Content Lists
  const [thingsToDoInput, setThingsToDoInput] = useState<string>('');
  const [whatToBringInput, setWhatToBringInput] = useState<string>('');
  const [safetyRemindersInput, setSafetyRemindersInput] = useState<string>('');

  // Tour Packages
  const [packages, setPackages] = useState<TourPackage[]>([]);
  const [pkgName, setPkgName] = useState<string>('');
  const [pkgPrice, setPkgPrice] = useState<number>(0);
  const [pkgDuration, setPkgDuration] = useState<string>('');

  // Gallery Items
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [imgUrl, setImgUrl] = useState<string>('');
  const [imgCaption, setImgCaption] = useState<string>('');

  // Form State
  const [activeTab, setActiveTab] = useState<'basic' | 'gps' | 'fees' | 'content' | 'gallery'>('basic');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (destination) {
      setName(destination.name || '');
      setSlug(destination.slug || '');
      setListingType(destination.listingType || 'Go');
      setCategory(destination.category || 'Islands');
      setDescription(destination.description || '');

      setMunicipality(destination.location?.municipality || '');
      setIsland(destination.island || '');
      setRelatedIds((destination.relatedListingIds || []).map(String));
      setBarangay(destination.location?.barangay || '');
      setProvince(destination.location?.province || 'Biliran Province');
      setRegion(destination.location?.region || 'Eastern Visayas (Region VIII)');

      // Extract GeoJSON [longitude, latitude]
      if (destination.geoJson?.coordinates && destination.geoJson.coordinates.length === 2) {
        setLongitude(destination.geoJson.coordinates[0].toString());
        setLatitude(destination.geoJson.coordinates[1].toString());
      } else {
        setLatitude('');
        setLongitude('');
      }

      setEntranceFee(destination.fees?.entrance || 0);
      setEnvironmentalFee(destination.fees?.environmental || 0);
      setCottageFee(destination.fees?.cottage !== undefined && destination.fees?.cottage !== null ? destination.fees.cottage.toString() : '');

      setTravelTime(destination.travelInfo?.estimatedTravelTimeFromNaval || '');
      setSelectedModes(destination.travelInfo?.availableTransportModes || []);
      setMobileSignal(destination.travelInfo?.mobileSignal || '');
      setBestSeason(destination.travelInfo?.bestVisitingSeason || '');
      setDifficulty(destination.travelInfo?.difficulty || 'Moderate');
      setEstimatedFare(destination.travelInfo?.estimatedFareFromNaval || 0);

      setThingsToDoInput(destination.content?.thingsToDo?.join(', ') || '');
      setWhatToBringInput(destination.content?.whatToBring?.join(', ') || '');
      setSafetyRemindersInput(destination.content?.safetyReminders?.join(', ') || '');

      setPackages(destination.packages || []);
      setGallery(destination.gallery || []);
    } else {
      // Reset form
      setName('');
      setRelatedIds([]);
      setSlug('');
      setListingType('Go');
      setCategory('Islands');
      setDescription('');
      setMunicipality('Naval');
      setBarangay('');
      setProvince('Biliran Province');
      setRegion('Eastern Visayas (Region VIII)');
      setLatitude('');
      setLongitude('');
      setEntranceFee(0);
      setEnvironmentalFee(0);
      setCottageFee('');
      setTravelTime('');
      setSelectedModes(['Multicab', 'Habal-habal']);
      setMobileSignal('');
      setBestSeason('');
      setDifficulty('Moderate');
      setEstimatedFare(0);
      setThingsToDoInput('');
      setWhatToBringInput('');
      setSafetyRemindersInput('');
      setPackages([]);
      setGallery([]);
    }
    setError(null);
    setActiveTab('basic');
  }, [destination, isOpen]);

  if (!isOpen) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!isEdit) {
      const generatedSlug = val
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, '')
        .replace(/\s+/g, '-');
      setSlug(generatedSlug);
    }
  };

  const categoryOptions = CATEGORY_BY_LISTING_TYPE[listingType];

  const handleListingTypeChange = (next: ListingType) => {
    setListingType(next);
    const nextOptions = CATEGORY_BY_LISTING_TYPE[next];
    if (!nextOptions.includes(category)) {
      setCategory(nextOptions[0]);
    }
  };

  const toggleTransportMode = (mode: string) => {
    setSelectedModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]
    );
  };

  const addPackage = () => {
    if (!pkgName.trim() || pkgPrice <= 0) return;
    setPackages((prev) => [
      ...prev,
      {
        name: pkgName.trim(),
        pricePerPerson: pkgPrice,
        duration: pkgDuration.trim() || 'Day Tour',
        inclusions: [],
        isPopular: false,
      },
    ]);
    setPkgName('');
    setPkgPrice(0);
    setPkgDuration('');
  };

  const removePackage = (index: number) => {
    setPackages((prev) => prev.filter((_, i) => i !== index));
  };

  // A plain non-empty string isn't enough to prove it's really an image URL, but catching obviously
  // malformed input here (not a URL at all) is what actually explains the "nothing happens" feeling —
  // the button used to silently no-op on empty input with zero feedback, which looked like it was
  // broken/unclickable rather than just waiting for a URL.
  const isValidImgUrl = (() => {
    const trimmed = imgUrl.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  })();

  const addGalleryItem = () => {
    if (!isValidImgUrl) return;
    const newItem: GalleryItem = {
      url: imgUrl.trim(),
      caption: imgCaption.trim(),
      isPrimary: gallery.length === 0,
    };
    setGallery((prev) => [...prev, newItem]);
    setImgUrl('');
    setImgCaption('');
  };

  const setPrimaryGalleryItem = (index: number) => {
    setGallery((prev) =>
      prev.map((item, i) => ({ ...item, isPrimary: i === index }))
    );
  };

  const removeGalleryItem = (index: number) => {
    setGallery((prev) => prev.filter((_, i) => i !== index));
  };

  const validate = (): boolean => {
    if (!name.trim()) {
      setError('Destination name is required.');
      setActiveTab('basic');
      return false;
    }
    if (!slug.trim()) {
      setError('Destination slug is required.');
      setActiveTab('basic');
      return false;
    }
    if (!municipality.trim()) {
      setError('Municipality is required.');
      setActiveTab('basic');
      return false;
    }

    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);

    if (isNaN(latNum) || latNum < -90 || latNum > 90) {
      setError('Valid Latitude is required (-90 to 90). E.g. 11.766385 for Sambawan.');
      setActiveTab('gps');
      return false;
    }
    if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      setError('Valid Longitude is required (-180 to 180). E.g. 124.264290 for Sambawan.');
      setActiveTab('gps');
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validate()) return;

    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);

    const payload: Partial<Destination> = {
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      listingType,
      category,
      description: description.trim(),
      location: {
        municipality: municipality.trim(),
        barangay: barangay.trim() || null,
        province: province.trim() || 'Biliran Province',
        region: region.trim() || 'Eastern Visayas (Region VIII)',
      },
      // GeoJSON Standard: [longitude, latitude]
      geoJson: {
        type: 'Point',
        coordinates: [lngNum, latNum],
      },
      ...(island ? { island } : {}),
      relatedListingIds: relatedIds,
      fees: {
        entrance: Number(entranceFee) || 0,
        environmental: Number(environmentalFee) || 0,
        cottage: cottageFee !== '' ? Number(cottageFee) : null,
        other: destination?.fees?.other || [],
      },
      travelInfo: {
        estimatedTravelTimeFromNaval: travelTime.trim(),
        availableTransportModes: selectedModes,
        mobileSignal: mobileSignal.trim(),
        bestVisitingSeason: bestSeason.trim(),
        difficulty,
        estimatedFareFromNaval: Number(estimatedFare) || 0,
      },
      content: {
        thingsToDo: thingsToDoInput.split(',').map((s) => s.trim()).filter(Boolean),
        whatToBring: whatToBringInput.split(',').map((s) => s.trim()).filter(Boolean),
        safetyReminders: safetyRemindersInput.split(',').map((s) => s.trim()).filter(Boolean),
      },
      packages,
      gallery,
    };

    try {
      setSubmitting(true);
      await onSubmit(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save destination.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(10, 46, 115, 0.5)',
        backdropFilter: 'blur(4px)',
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        className="fade-in"
        style={{
          width: '100%',
          maxWidth: '760px',
          maxHeight: '90vh',
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--card-border)',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            backgroundColor: 'var(--navy-blue)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <MapPin size={22} style={{ color: 'var(--teal)' }} />
            <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
              {isEdit ? `Edit Destination — ${destination?.name}` : 'Create New Destination'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-sidebar)',
              cursor: 'pointer',
              padding: '0.25rem',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Listing Type Toggle */}
        <div style={{ display: 'flex', gap: '0.5rem', padding: '0.875rem 1.5rem', backgroundColor: '#F8FAFC', borderBottom: '1px solid var(--card-border)' }}>
          {LISTING_TYPES.map((lt) => (
            <button
              key={lt}
              type="button"
              onClick={() => handleListingTypeChange(lt)}
              style={{
                flex: 1,
                padding: '0.5rem',
                borderRadius: '8px',
                fontSize: '0.8rem',
                fontWeight: 700,
                border: listingType === lt ? '1px solid var(--royal-blue)' : '1px solid #CBD5E1',
                backgroundColor: listingType === lt ? 'var(--navy-blue)' : '#FFFFFF',
                color: listingType === lt ? '#FFFFFF' : 'var(--text-primary)',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {LISTING_TYPE_LABELS[lt]}
            </button>
          ))}
        </div>

        {/* Tab Navigation */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--card-border)', backgroundColor: '#F8FAFC' }}>
          <button
            type="button"
            onClick={() => setActiveTab('basic')}
            style={{
              flex: 1,
              padding: '0.75rem',
              border: 'none',
              background: 'transparent',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: activeTab === 'basic' ? 'var(--royal-blue)' : 'var(--text-secondary)',
              borderBottom: activeTab === 'basic' ? '2px solid var(--royal-blue)' : '2px solid transparent',
              cursor: 'pointer',
            }}
          >
            1. Basic Info
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('gps')}
            style={{
              flex: 1,
              padding: '0.75rem',
              border: 'none',
              background: 'transparent',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: activeTab === 'gps' ? 'var(--royal-blue)' : 'var(--text-secondary)',
              borderBottom: activeTab === 'gps' ? '2px solid var(--royal-blue)' : '2px solid transparent',
              cursor: 'pointer',
            }}
          >
            2. GeoJSON GPS
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fees')}
            style={{
              flex: 1,
              padding: '0.75rem',
              border: 'none',
              background: 'transparent',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: activeTab === 'fees' ? 'var(--royal-blue)' : 'var(--text-secondary)',
              borderBottom: activeTab === 'fees' ? '2px solid var(--royal-blue)' : '2px solid transparent',
              cursor: 'pointer',
            }}
          >
            3. Fees & Travel
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('content')}
            style={{
              flex: 1,
              padding: '0.75rem',
              border: 'none',
              background: 'transparent',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: activeTab === 'content' ? 'var(--royal-blue)' : 'var(--text-secondary)',
              borderBottom: activeTab === 'content' ? '2px solid var(--royal-blue)' : '2px solid transparent',
              cursor: 'pointer',
            }}
          >
            4. Content & Packages
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('gallery')}
            style={{
              flex: 1,
              padding: '0.75rem',
              border: 'none',
              background: 'transparent',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: activeTab === 'gallery' ? 'var(--royal-blue)' : 'var(--text-secondary)',
              borderBottom: activeTab === 'gallery' ? '2px solid var(--royal-blue)' : '2px solid transparent',
              cursor: 'pointer',
            }}
          >
            5. Gallery ({gallery.length})
          </button>
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {error && (
            <div style={{ padding: '0.875rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: BASIC INFO */}
          {activeTab === 'basic' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Destination Name *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g. Sambawan Island"
                    required
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DestinationCategory)}
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>URL Slug *</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="e.g. sambawan-island"
                  required
                  style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', fontFamily: 'monospace' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Municipality *</label>
                  <input
                    type="text"
                    value={municipality}
                    onChange={(e) => setMunicipality(e.target.value)}
                    placeholder="e.g. Maripipi"
                    required
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Barangay</label>
                  <input
                    type="text"
                    value={barangay}
                    onChange={(e) => setBarangay(e.target.value)}
                    placeholder="e.g. Sambawan"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Island</label>
                <select
                  value={island}
                  onChange={(e) => setIsland(e.target.value as Island | '')}
                  style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
                >
                  <option value="">— not set (worked out from the map position) —</option>
                  {ISLANDS.map((i) => (
                    <option key={i} value={i}>{i}</option>
                  ))}
                </select>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.35rem 0 0' }}>
                  A boat is suggested only when the tourist and the destination are on different islands. Higatangan belongs to Naval and Sambawan to Maripipi, but they are their own islands.
                </p>
              </div>

              {(() => {
                // "Same place as…": the same place listed under another type (a resort that is a place to go and to stay).
                const selfId = destination?._id;
                const here: [number, number] | undefined = latitude && longitude ? [parseFloat(longitude), parseFloat(latitude)] : undefined;
                const others = allDestinations.filter((d) => d._id !== selfId);
                const suggested = (d: Destination) =>
                  d.name.trim().toLowerCase() === name.trim().toLowerCase() || metresBetween(here, d.geoJson?.coordinates as [number, number] | undefined) <= 100;
                const options = others
                  .filter((d) => !relatedIds.includes(d._id))
                  .sort((a, b) => Number(suggested(b)) - Number(suggested(a)) || a.name.localeCompare(b.name));
                const byId = new Map(allDestinations.map((d) => [d._id, d]));
                return (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }} htmlFor="same-place-as">Same place as…</label>
                    {relatedIds.length > 0 && (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                        {relatedIds.map((id) => {
                          const d = byId.get(id);
                          return (
                            <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.25rem 0.6rem', borderRadius: '999px', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', fontSize: '0.8rem' }}>
                              {d ? `${d.name} · ${LISTING_TYPE_LABELS[d.listingType]}` : 'Listing not found'}
                              <button type="button" aria-label="Remove link" onClick={() => setRelatedIds((ids) => ids.filter((x) => x !== id))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, lineHeight: 1, color: '#1E40AF' }}>×</button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <select
                      id="same-place-as" value=""
                      onChange={(e) => { if (e.target.value) setRelatedIds((ids) => [...ids, e.target.value]); }}
                      style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
                    >
                      <option value="">Add a listing of the same place…</option>
                      {options.map((d) => (
                        <option key={d._id} value={d._id}>
                          {suggested(d) ? '★ ' : ''}{d.name} · {LISTING_TYPE_LABELS[d.listingType]} ({d.category})
                        </option>
                      ))}
                    </select>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', margin: '0.35rem 0 0' }}>
                      For one place listed under several types (e.g. a resort that is both a place to go and a place to stay). The app shows
                      them as one pin on the map and "Also listed under" on the details, and fares set for one apply to all. ★ = same name
                      or within 100 m. Links are saved both ways.
                    </p>
                  </div>
                );
              })()}

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={4}
                  placeholder="Comprehensive description of tourist attraction..."
                  style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                />
              </div>
            </div>
          )}

          {/* TAB 2: GeoJSON GPS COORDINATES */}
          {activeTab === 'gps' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ padding: '1rem', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '10px', fontSize: '0.85rem', color: '#1E40AF' }}>
                <strong style={{ display: 'block', marginBottom: '0.25rem' }}>GeoJSON Standard Notice</strong>
                MongoDB GeoJSON uses <code>[longitude, latitude]</code> order. Input exact latitude and longitude values below. The web client automatically maps them into the backend GeoJSON Point array.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Latitude (-90 to 90) *</label>
                  <input
                    type="number"
                    step="any"
                    value={latitude}
                    onChange={(e) => setLatitude(e.target.value)}
                    placeholder="e.g. 11.766385"
                    required
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', fontFamily: 'monospace' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Longitude (-180 to 180) *</label>
                  <input
                    type="number"
                    step="any"
                    value={longitude}
                    onChange={(e) => setLongitude(e.target.value)}
                    placeholder="e.g. 124.264290"
                    required
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', fontFamily: 'monospace' }}
                  />
                </div>
              </div>

              <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>API Payload Preview</span>
                <pre style={{ margin: '0.5rem 0 0', fontSize: '0.85rem', color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                  {JSON.stringify({ type: 'Point', coordinates: [parseFloat(longitude) || 0, parseFloat(latitude) || 0] }, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 3: FEES & TRAVEL INFO */}
          {activeTab === 'fees' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Entrance Fee (PHP)</label>
                  <input
                    type="number"
                    min="0"
                    value={entranceFee}
                    onChange={(e) => setEntranceFee(Number(e.target.value))}
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Environmental Fee (PHP)</label>
                  <input
                    type="number"
                    min="0"
                    value={environmentalFee}
                    onChange={(e) => setEnvironmentalFee(Number(e.target.value))}
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Cottage Fee (PHP)</label>
                  <input
                    type="number"
                    min="0"
                    value={cottageFee}
                    onChange={(e) => setCottageFee(e.target.value)}
                    placeholder="Optional"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Travel Time from Naval</label>
                  <input
                    type="text"
                    value={travelTime}
                    onChange={(e) => setTravelTime(e.target.value)}
                    placeholder="e.g. 2–3 hours"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Estimated Fare (PHP)</label>
                  <input
                    type="number"
                    min="0"
                    value={estimatedFare}
                    onChange={(e) => setEstimatedFare(Number(e.target.value))}
                    placeholder="e.g. 915"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem' }}>Available Transport Modes</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {TRANSPORT_MODES.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => toggleTransportMode(mode)}
                      style={{
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        border: '1px solid #CBD5E1',
                        backgroundColor: selectedModes.includes(mode) ? 'var(--navy-blue)' : '#FFFFFF',
                        color: selectedModes.includes(mode) ? '#FFFFFF' : 'var(--text-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Mobile Signal</label>
                  <input
                    type="text"
                    value={mobileSignal}
                    onChange={(e) => setMobileSignal(e.target.value)}
                    placeholder="e.g. Weak (Globe/TM)"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Best Visiting Season</label>
                  <input
                    type="text"
                    value={bestSeason}
                    onChange={(e) => setBestSeason(e.target.value)}
                    placeholder="e.g. March to May"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
                {listingType === 'Go' && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Difficulty</label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as TravelDifficulty)}
                      style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem', backgroundColor: '#FFFFFF' }}
                    >
                      {DIFFICULTIES.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: CONTENT & PACKAGES */}
          {activeTab === 'content' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {listingType === 'Go' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Things To Do (Comma separated)</label>
                  <input
                    type="text"
                    value={thingsToDoInput}
                    onChange={(e) => setThingsToDoInput(e.target.value)}
                    placeholder="Snorkeling, Hilltop Trekking, Camping"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>What To Bring (Comma separated)</label>
                <input
                  type="text"
                  value={whatToBringInput}
                  onChange={(e) => setWhatToBringInput(e.target.value)}
                  placeholder="Sunscreen, Drinking Water, Cash"
                  style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                />
              </div>

              {listingType === 'Go' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Safety Reminders (Comma separated)</label>
                  <input
                    type="text"
                    value={safetyRemindersInput}
                    onChange={(e) => setSafetyRemindersInput(e.target.value)}
                    placeholder="Wear life vests, Follow marked trails"
                    style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.9rem' }}
                  />
                </div>
              )}

              {/* Tour Packages Manager — tourist-attraction-only */}
              {listingType === 'Go' && (
                <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '1rem' }}>
                  <span style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
                    Tour Packages ({packages.length})
                  </span>

                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <input
                      type="text"
                      value={pkgName}
                      onChange={(e) => setPkgName(e.target.value)}
                      placeholder="Package Name"
                      style={{ padding: '0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                    />
                    <input
                      type="number"
                      value={pkgPrice}
                      onChange={(e) => setPkgPrice(Number(e.target.value))}
                      placeholder="Price PHP"
                      style={{ padding: '0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                    />
                    <input
                      type="text"
                      value={pkgDuration}
                      onChange={(e) => setPkgDuration(e.target.value)}
                      placeholder="Duration"
                      style={{ padding: '0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                    />
                    <button
                      type="button"
                      onClick={addPackage}
                      style={{ padding: '0.5rem 0.875rem', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', border: 'none', borderRadius: '6px', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}
                    >
                      Add
                    </button>
                  </div>

                  {packages.map((pkg, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0.75rem', backgroundColor: '#F8FAFC', borderRadius: '6px', marginBottom: '0.35rem', fontSize: '0.85rem' }}>
                      <span><strong>{pkg.name}</strong> • ₱{pkg.pricePerPerson} ({pkg.duration})</span>
                      <button type="button" onClick={() => removePackage(idx)} style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: 'pointer' }}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: GALLERY ITEMS */}
          {activeTab === 'gallery' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: '0.5rem' }}>
                <input
                  type="url"
                  value={imgUrl}
                  onChange={(e) => setImgUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/photo-..."
                  style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                />
                <input
                  type="text"
                  value={imgCaption}
                  onChange={(e) => setImgCaption(e.target.value)}
                  placeholder="Caption (Optional)"
                  style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem' }}
                />
                <button
                  type="button"
                  onClick={addGalleryItem}
                  disabled={!isValidImgUrl}
                  title={isValidImgUrl ? 'Add this image to the gallery' : 'Paste a valid image URL (starting with http:// or https://) first'}
                  style={{
                    padding: '0.625rem 1rem',
                    backgroundColor: isValidImgUrl ? 'var(--royal-blue)' : '#CBD5E1',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 600,
                    fontSize: '0.85rem',
                    cursor: isValidImgUrl ? 'pointer' : 'not-allowed',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <Plus size={16} /> Add Image
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                <ImageUploadButton
                  folder="destinations"
                  label="Upload from this computer"
                  onUploaded={(url) =>
                    setGallery((prev) => [...prev, { url, caption: imgCaption.trim(), isPrimary: prev.length === 0 }])
                  }
                />
                <p style={{ margin: 0, flex: 1, minWidth: '14rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Upload a JPG, PNG, WebP or GIF (up to 5 MB): it is stored for you and added to the gallery right
                  away (the caption box is used if filled in). Or paste a direct link to an image above and click
                  "Add Image" — the link must point straight at the image file, not a webpage.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem', marginTop: '0.5rem' }}>
                {gallery.map((item, idx) => (
                  <div key={idx} style={{ border: item.isPrimary ? '2px solid var(--teal)' : '1px solid #E2E8F0', borderRadius: '10px', overflow: 'hidden', backgroundColor: '#F8FAFC', position: 'relative' }}>
                    <img src={item.url} alt={item.caption || 'Gallery item'} style={{ width: '100%', height: '120px', objectFit: 'cover' }} />
                    <div style={{ padding: '0.5rem' }}>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-primary)', margin: '0 0 0.35rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.caption || 'No caption'}
                      </p>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <button
                          type="button"
                          onClick={() => setPrimaryGalleryItem(idx)}
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.15rem 0.5rem',
                            borderRadius: '4px',
                            border: 'none',
                            backgroundColor: item.isPrimary ? 'var(--teal)' : '#CBD5E1',
                            color: item.isPrimary ? '#FFFFFF' : 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          {item.isPrimary ? '★ Primary' : 'Set Primary'}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeGalleryItem(idx)}
                          style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: 'pointer' }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Modal Actions Footer */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem', marginTop: 'auto' }}>
            <button
              type="button"
              onClick={onClose}
              style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.75 : 1 }}
            >
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Destination'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
