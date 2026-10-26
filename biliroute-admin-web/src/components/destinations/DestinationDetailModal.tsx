import React from 'react';
import { X, MapPin, Star, ShieldCheck, Backpack, ListChecks, AlertTriangle, Package, Image as ImageIcon, Compass, Utensils, BedDouble } from 'lucide-react';
import type { Destination, ListingType } from '../../types';

interface DestinationDetailModalProps {
  destination: Destination | null;
  onClose: () => void;
}

const LISTING_TYPE_COLOR: Record<ListingType, string> = {
  Go: '#15C6D9',
  Eat: '#F59E0B',
  Stay: '#8B5CF6',
};

const LISTING_TYPE_ICON: Record<ListingType, React.ReactNode> = {
  Go: <Compass size={40} color="#FFFFFF" strokeWidth={1.5} />,
  Eat: <Utensils size={40} color="#FFFFFF" strokeWidth={1.5} />,
  Stay: <BedDouble size={40} color="#FFFFFF" strokeWidth={1.5} />,
};

function publicationBadgeClass(status: Destination['publicationStatus']): string {
  if (status === 'published') return 'badge badge-success';
  if (status === 'archived') return 'badge badge-danger';
  return 'badge badge-neutral';
}

function verificationBadgeClass(status: Destination['verificationStatus']): string {
  if (status === 'published' || status === 'verified') return 'badge badge-info';
  if (status === 'fieldSurveyed') return 'badge badge-warning';
  if (status === 'archived') return 'badge badge-danger';
  return 'badge badge-neutral';
}

const SectionTitle: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '1.5rem 0 0.75rem' }}>
    {icon}
    <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
      {children}
    </h4>
  </div>
);

export const DestinationDetailModal: React.FC<DestinationDetailModalProps> = ({ destination, onClose }) => {
  if (!destination) return null;
  const d = destination;
  const isGo = d.listingType === 'Go';

  const listingTypeLabel = d.listingType === 'Go' ? 'Where to Go' : d.listingType === 'Eat' ? 'Where to Eat' : 'Where to Stay';

  const hasFees = d.fees && (d.fees.entrance > 0 || d.fees.environmental > 0 || (d.fees.cottage ?? 0) > 0 || d.fees.other.length > 0);
  const hasTravelInfo = d.travelInfo && (
    d.travelInfo.estimatedTravelTimeFromNaval ||
    d.travelInfo.availableTransportModes.length > 0 ||
    d.travelInfo.mobileSignal ||
    d.travelInfo.bestVisitingSeason ||
    d.travelInfo.estimatedFareFromNaval > 0
  );

  const primaryImage = d.gallery.find((g) => g.isPrimary) ?? d.gallery[0];

  return (
    <div
      onClick={onClose}
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 20,
        borderRadius: 'inherit',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '14px',
          width: '100%',
          height: '100%',
          maxWidth: '520px',
          overflowY: 'auto',
          boxShadow: '0 20px 50px rgba(0,0,0,0.3)',
        }}
      >
        {/* Primary image — a styled placeholder when no photo has been uploaded yet */}
        {primaryImage ? (
          <div style={{ width: '100%', height: '160px', overflow: 'hidden', borderRadius: '14px 14px 0 0', backgroundColor: '#F1F5F9' }}>
            <img
              src={primaryImage.url}
              alt={d.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
        ) : (
          <div
            style={{
              width: '100%',
              height: '160px',
              borderRadius: '14px 14px 0 0',
              background: `linear-gradient(135deg, ${LISTING_TYPE_COLOR[d.listingType]}CC, ${LISTING_TYPE_COLOR[d.listingType]}66)`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
            }}
          >
            {LISTING_TYPE_ICON[d.listingType]}
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'rgba(255,255,255,0.9)' }}>No photo uploaded yet</span>
          </div>
        )}

        <div style={{ padding: '1.5rem' }}>
          {/* Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
            <div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                <span className="badge badge-neutral">{listingTypeLabel}</span>
                <span className="badge badge-neutral">{d.category}</span>
                <span className={publicationBadgeClass(d.publicationStatus)}>{d.publicationStatus}</span>
                <span className={verificationBadgeClass(d.verificationStatus)}>{d.verificationStatus}</span>
              </div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>{d.name}</h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.35rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                <MapPin size={14} />
                {[d.location.barangay, d.location.municipality, d.location.province].filter(Boolean).join(', ')}
              </div>
              {typeof d.rating === 'number' && d.rating > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '0.35rem', color: '#D97706', fontSize: '0.85rem', fontWeight: 600 }}>
                  <Star size={14} fill="#D97706" />
                  {d.rating.toFixed(1)} / 5
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: '0.25rem', flexShrink: 0 }}
            >
              <X size={22} />
            </button>
          </div>

          {/* Description */}
          {d.description && (
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: '1rem' }}>
              {d.description}
            </p>
          )}

          {/* Fees */}
          {hasFees && (
            <>
              <SectionTitle icon={<ShieldCheck size={15} color="var(--royal-blue)" />}>Fees</SectionTitle>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                {d.fees.entrance > 0 && <FeeChip label="Entrance" amount={d.fees.entrance} />}
                {d.fees.environmental > 0 && <FeeChip label="Environmental" amount={d.fees.environmental} />}
                {!!d.fees.cottage && d.fees.cottage > 0 && <FeeChip label="Cottage" amount={d.fees.cottage} />}
                {d.fees.other.map((f, i) => (
                  <FeeChip key={i} label={f.label} amount={f.amount} />
                ))}
              </div>
            </>
          )}

          {/* Travel Info */}
          {hasTravelInfo && (
            <>
              <SectionTitle icon={<MapPin size={15} color="var(--royal-blue)" />}>Getting There</SectionTitle>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', fontSize: '0.825rem' }}>
                {d.travelInfo.estimatedTravelTimeFromNaval && (
                  <InfoRow label="Travel time from Naval" value={d.travelInfo.estimatedTravelTimeFromNaval} />
                )}
                {d.travelInfo.estimatedFareFromNaval > 0 && (
                  <InfoRow label="Estimated fare from Naval" value={`₱${d.travelInfo.estimatedFareFromNaval}`} />
                )}
                {d.travelInfo.availableTransportModes.length > 0 && (
                  <InfoRow label="Transport modes" value={d.travelInfo.availableTransportModes.join(', ')} />
                )}
                {d.travelInfo.mobileSignal && <InfoRow label="Mobile signal" value={d.travelInfo.mobileSignal} />}
                {d.travelInfo.bestVisitingSeason && <InfoRow label="Best season" value={d.travelInfo.bestVisitingSeason} />}
                {isGo && <InfoRow label="Difficulty" value={d.travelInfo.difficulty} />}
              </div>
            </>
          )}

          {/* What to Bring — every listing type */}
          {d.content.whatToBring.length > 0 && (
            <>
              <SectionTitle icon={<Backpack size={15} color="var(--royal-blue)" />}>What to Bring</SectionTitle>
              <TagList items={d.content.whatToBring} />
            </>
          )}

          {/* Go-only content */}
          {isGo && d.content.thingsToDo.length > 0 && (
            <>
              <SectionTitle icon={<ListChecks size={15} color="var(--royal-blue)" />}>Things to Do</SectionTitle>
              <TagList items={d.content.thingsToDo} />
            </>
          )}

          {isGo && d.content.safetyReminders.length > 0 && (
            <>
              <SectionTitle icon={<AlertTriangle size={15} color="var(--status-warning)" />}>Safety Reminders</SectionTitle>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.825rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {d.content.safetyReminders.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </>
          )}

          {isGo && d.packages.length > 0 && (
            <>
              <SectionTitle icon={<Package size={15} color="var(--royal-blue)" />}>Tour Packages</SectionTitle>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {d.packages.map((p, i) => (
                  <div key={i} style={{ padding: '0.75rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid var(--card-border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: '0.825rem' }}>{p.name}{p.isPopular && <span className="badge badge-neutral" style={{ marginLeft: '0.5rem' }}>Popular</span>}</strong>
                      <span style={{ fontSize: '0.825rem', fontWeight: 700, color: 'var(--royal-blue)' }}>₱{p.pricePerPerson} / person</span>
                    </div>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.3rem 0 0' }}>{p.duration}</p>
                    {p.inclusions.length > 0 && (
                      <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0' }}>
                        Includes: {p.inclusions.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Gallery thumbnails (beyond the primary hero image) */}
          {d.gallery.length > 1 && (
            <>
              <SectionTitle icon={<ImageIcon size={15} color="var(--royal-blue)" />}>Gallery</SectionTitle>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {d.gallery.map((g, i) => (
                  <img
                    key={i}
                    src={g.url}
                    alt={g.caption || d.name}
                    title={g.caption}
                    style={{ width: '64px', height: '64px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--card-border)' }}
                  />
                ))}
              </div>
            </>
          )}

          {/* Verification */}
          <SectionTitle icon={<ShieldCheck size={15} color="var(--royal-blue)" />}>Verification</SectionTitle>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', fontSize: '0.825rem' }}>
            {d.verification.surveyDate && <InfoRow label="Survey date" value={new Date(d.verification.surveyDate).toLocaleDateString()} />}
            {d.verification.surveyorTeam.length > 0 && <InfoRow label="Surveyor team" value={d.verification.surveyorTeam.join(', ')} />}
            {typeof d.verification.gpsAccuracyMeters === 'number' && (
              <InfoRow label="GPS accuracy" value={`±${d.verification.gpsAccuracyMeters}m`} />
            )}
            {d.verification.verifiedBy && <InfoRow label="Verified by" value={d.verification.verifiedBy} />}
            {d.verification.verifiedAt && <InfoRow label="Verified at" value={new Date(d.verification.verifiedAt).toLocaleDateString()} />}
          </div>
          {d.verification.verificationNotes && (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.5rem', fontStyle: 'italic' }}>
              "{d.verification.verificationNotes}"
            </p>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
            <a
              href={`/destinations?highlight=${d._id}`}
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '0.75rem',
                borderRadius: '8px',
                backgroundColor: 'var(--royal-blue)',
                color: '#FFFFFF',
                fontSize: '0.85rem',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Manage in Destinations
            </a>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '0.75rem 1.5rem',
                borderRadius: '8px',
                border: '1px solid var(--card-border)',
                backgroundColor: '#FFFFFF',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const FeeChip: React.FC<{ label: string; amount: number }> = ({ label, amount }) => (
  <div style={{ padding: '0.5rem 0.875rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid var(--card-border)' }}>
    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}</div>
    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>₱{amount}</div>
  </div>
);

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}</div>
    <div style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{value}</div>
  </div>
);

const TagList: React.FC<{ items: string[] }> = ({ items }) => (
  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
    {items.map((item, i) => (
      <span key={i} className="badge badge-neutral">{item}</span>
    ))}
  </div>
);
