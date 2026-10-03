import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bus, FilePlus2, Image as ImageIcon, Info, ListChecks, MapPin, Package, Pencil, ShieldCheck, Wallet } from 'lucide-react';
import { useAssignment } from '../lib/useAssignment.ts';
import { CardSkeleton, EmptyState, ErrorBanner, StatusBadge } from '../components/common/ui.tsx';
import { fmtDate } from '../lib/format.ts';
import type { Destination } from '../types/index.ts';

const list = (a?: string[]) => (a && a.length ? a.join(', ') : '—');
const money = (n?: number | null) => (n === null || n === undefined ? '—' : `₱${n}`);

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2 className="row" style={{ gap: '.5rem' }}><span style={{ color: 'var(--royal-blue)', display: 'flex' }} aria-hidden="true">{icon}</span>{title}</h2>
      {children}
    </section>
  );
}

function View({ d }: { d: Destination }) {
  return (
    <div className="stack fade-in">
      <div className="hero">
        <div>
          <h1>{d.name}</h1>
          <p className="muted" style={{ margin: '.25rem 0 0' }}>{d.location.municipality}{d.location.province ? `, ${d.location.province}` : ''} · {d.category}</p>
          <p style={{ margin: '.75rem 0 0' }}><StatusBadge status={d.publicationStatus} /></p>
        </div>
        <Link className="btn" to="/my-destination/edit"><Pencil size={16} aria-hidden="true" /> Propose changes</Link>
      </div>

      <div className="banner info" style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-start' }}>
        <Info size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
        <span>This is the <strong>live record</strong>. Changes you propose are sent to the Tourism Office for review and are not applied until approved.</span>
      </div>

      <div className="grid two">
        <Section icon={<ShieldCheck size={18} />} title="Status (managed by the Tourism Office)">
          <dl className="kv">
            <dt>Publication</dt><dd><StatusBadge status={d.publicationStatus} /></dd>
            <dt>Verification</dt><dd style={{ textTransform: 'capitalize' }}>{d.verificationStatus}</dd>
            <dt>Field verified</dt><dd>{d.isFieldVerified ? 'Yes' : 'No'}</dd>
            <dt>Last updated</dt><dd>{fmtDate(d.updatedAt)}</dd>
          </dl>
        </Section>

        <Section icon={<MapPin size={18} />} title="Basics & location">
          <dl className="kv">
            <dt>Description</dt><dd>{d.description || '—'}</dd>
            <dt>Barangay</dt><dd>{d.location.barangay || '—'}</dd>
            <dt>Province</dt><dd>{d.location.province || '—'}</dd>
            <dt>Region</dt><dd>{d.location.region || '—'}</dd>
            <dt>Coordinates</dt><dd>{d.geoJson?.coordinates ? `${d.geoJson.coordinates[1]}, ${d.geoJson.coordinates[0]}` : '—'}</dd>
          </dl>
        </Section>

        <Section icon={<Wallet size={18} />} title="Fees">
          <dl className="kv">
            <dt>Entrance</dt><dd>{money(d.fees?.entrance)}</dd>
            <dt>Environmental</dt><dd>{money(d.fees?.environmental)}</dd>
            <dt>Cottage</dt><dd>{money(d.fees?.cottage)}</dd>
            <dt>Other</dt><dd>{d.fees?.other?.length ? d.fees.other.map((o) => `${o.label}: ${money(o.amount)}`).join('; ') : '—'}</dd>
          </dl>
        </Section>

        <Section icon={<Bus size={18} />} title="Travel information">
          <dl className="kv">
            <dt>Travel time from Naval</dt><dd>{d.travelInfo?.estimatedTravelTimeFromNaval || '—'}</dd>
            <dt>Estimated fare</dt><dd>{money(d.travelInfo?.estimatedFareFromNaval)}</dd>
            <dt>Transport</dt><dd>{list(d.travelInfo?.availableTransportModes)}</dd>
            <dt>Mobile signal</dt><dd>{d.travelInfo?.mobileSignal || '—'}</dd>
            <dt>Best season</dt><dd>{d.travelInfo?.bestVisitingSeason || '—'}</dd>
            <dt>Difficulty</dt><dd>{d.travelInfo?.difficulty || '—'}</dd>
          </dl>
        </Section>

        <Section icon={<ListChecks size={18} />} title="Visitor content">
          <dl className="kv">
            <dt>Things to do</dt><dd>{list(d.content?.thingsToDo)}</dd>
            <dt>What to bring</dt><dd>{list(d.content?.whatToBring)}</dd>
            <dt>Safety reminders</dt><dd>{list(d.content?.safetyReminders)}</dd>
          </dl>
        </Section>

        <Section icon={<Package size={18} />} title="Tour packages">
          {d.packages?.length ? (
            <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>{d.packages.map((p, i) => <li key={i}>{p.name} — ₱{p.pricePerPerson} · {p.duration}{p.isPopular ? ' · popular' : ''}{p.inclusions?.length ? ` (includes ${p.inclusions.join(', ')})` : ''}</li>)}</ul>
          ) : <p className="muted" style={{ margin: 0 }}>None.</p>}
        </Section>
      </div>

      <Section icon={<ImageIcon size={18} />} title="Gallery">
        {d.gallery?.length ? (
          <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>{d.gallery.map((g, i) => <li key={i}><span className="small">{g.url}</span>{g.caption ? ` — ${g.caption}` : ''}{g.isPrimary ? ' (primary)' : ''}</li>)}</ul>
        ) : <p className="muted" style={{ margin: 0 }}>No images.</p>}
      </Section>
    </div>
  );
}

export default function MyDestinationPage() {
  const a = useAssignment();
  if (a.loading) return <CardSkeleton rows={4} label="Loading your destination" />;
  if (a.error) return <ErrorBanner message={a.error.message} onRetry={a.reload} />;
  if (!a.data) return null;
  if (a.data.kind === 'assigned') return <View d={a.data.destination} />;
  if (a.data.kind === 'dangling') {
    return <div className="banner warn" role="alert">Your account was assigned a destination that no longer exists. Please contact the Tourism Office to have it reassigned.</div>;
  }
  return (
    <EmptyState title="No destination assigned" icon={<MapPin size={32} aria-hidden="true" />}>
      <p>You do not manage a destination yet. You may propose a new one; it stays a draft until the Tourism Office approves it.</p>
      <Link className="btn" to="/my-destination/new"><FilePlus2 size={16} aria-hidden="true" /> Propose a new destination</Link>
    </EmptyState>
  );
}
