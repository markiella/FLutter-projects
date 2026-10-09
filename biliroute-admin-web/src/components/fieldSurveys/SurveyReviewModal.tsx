import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, XCircle, ShieldCheck, MapPin, Bus, Signal, AlertTriangle, FileText, Camera, UserCheck } from 'lucide-react';
import type { FieldSurvey } from '../../types';

interface SurveyReviewModalProps {
  survey: FieldSurvey | null;
  isOpen: boolean;
  onClose: () => void;
  onApprove: (id: string, reviewNotes: string) => Promise<void>;
  onReject: (id: string, reviewNotes: string) => Promise<void>;
}

export const SurveyReviewModal: React.FC<SurveyReviewModalProps> = ({
  survey,
  isOpen,
  onClose,
  onApprove,
  onReject,
}) => {
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !survey) return null;

  const isPending = survey.verificationStatus === 'pending';
  const isApproved = survey.verificationStatus === 'approved';
  const isRejected = survey.verificationStatus === 'rejected';

  // GeoJSON coordinates: [longitude, latitude]
  const lng = survey.gps?.coordinates?.[0] ?? 'N/A';
  const lat = survey.gps?.coordinates?.[1] ?? 'N/A';

  const handleApprove = async () => {
    try {
      setSubmitting(true);
      setError(null);
      await onApprove(survey._id, reviewNotes.trim());
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to approve survey.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!reviewNotes.trim()) {
      setError('Please provide reviewer notes explaining why the survey was rejected.');
      return;
    }
    try {
      setSubmitting(true);
      setError(null);
      await onReject(survey._id, reviewNotes.trim());
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reject survey.');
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
          maxWidth: '780px',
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
            <ShieldCheck size={22} style={{ color: '#8B5CF6' }} />
            <div>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, margin: 0 }}>
                Field Survey Verification — {survey.destinationName}
              </h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--teal)' }}>
                Primary Field Research Data Record
              </span>
            </div>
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

        {/* Modal Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {error && (
            <div style={{ padding: '0.875rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem' }}>
              {error}
            </div>
          )}

          {/* Section 1: Survey Metadata & Status Banner */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div>
              <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Surveyor Team</span>
              <p style={{ margin: '0.2rem 0 0', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                {survey.surveyorTeam?.join(', ') || 'Research Team'}
              </p>
            </div>

            <div>
              <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Survey Date</span>
              <p style={{ margin: '0.2rem 0 0', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                {survey.surveyDate ? new Date(survey.surveyDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'N/A'}
              </p>
            </div>

            <div>
              <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Status</span>
              <div style={{ marginTop: '0.2rem' }}>
                {isApproved ? (
                  <span className="badge badge-success"><CheckCircle2 size={13} /> Approved</span>
                ) : isRejected ? (
                  <span className="badge badge-danger"><XCircle size={13} /> Rejected</span>
                ) : (
                  <span className="badge badge-warning">Pending Review</span>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: GeoJSON GPS Information */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--royal-blue)', fontWeight: 700, fontSize: '0.95rem' }}>
              <MapPin size={18} />
              <span>GeoJSON GPS Coordinates & Ground Truth</span>
            </div>

            <div style={{ padding: '1rem', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: '#1E40AF', fontWeight: 600 }}>MongoDB GeoJSON [Longitude, Latitude]:</span>
                <div style={{ fontFamily: 'monospace', fontSize: '1.1rem', fontWeight: 800, color: '#1E3A8A', marginTop: '0.25rem' }}>
                  [{lng}, {lat}]
                </div>
              </div>

              {survey.gpsAccuracyMeters !== null && survey.gpsAccuracyMeters !== undefined && (
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.75rem', color: '#1E40AF', fontWeight: 600 }}>GPS Accuracy:</span>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1E3A8A' }}>
                    ±{survey.gpsAccuracyMeters} meters
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Observed Fees & Transport */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem' }}>
            {/* Fees */}
            <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
              <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Observed Fees
              </h4>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <li style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Entrance Fee:</span>
                  <strong>₱{survey.fees?.entrance ?? 0}</strong>
                </li>
                <li style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Environmental Fee:</span>
                  <strong>₱{survey.fees?.environmental ?? 0}</strong>
                </li>
                <li style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Cottage Fee:</span>
                  <strong>{survey.fees?.cottage ? `₱${survey.fees.cottage}` : 'None'}</strong>
                </li>
              </ul>
            </div>

            {/* Transport Findings */}
            <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0 0 0.75rem' }}>
                <Bus size={16} style={{ color: 'var(--status-success)' }} />
                <h4 style={{ margin: 0, fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Transportation Findings
                </h4>
              </div>
              <p style={{ fontSize: '0.85rem', margin: '0 0 0.5rem', color: 'var(--text-primary)' }}>
                <strong>Typical Fare from Naval:</strong> ₱{survey.transport?.typicalFareFromNaval ?? 'N/A'} ({survey.transport?.travelTimeFromNaval || 'N/A'})
              </p>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {survey.transport?.modesObserved?.map((m) => (
                  <span key={m} className="badge badge-success" style={{ fontSize: '0.7rem' }}>{m}</span>
                )) || <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No transport modes recorded</span>}
              </div>
            </div>
          </div>

          {/* Section 4: Mobile Signal & Infrastructure */}
          <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Signal size={20} style={{ color: 'var(--teal)' }} />
              <div>
                <strong style={{ fontSize: '0.875rem', display: 'block' }}>Mobile Signal Coverage</strong>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Strength: {survey.mobileSignal?.strength || 'None'} • Networks: {survey.mobileSignal?.networks?.join(', ') || 'None'}
                </span>
              </div>
            </div>
            <span className={survey.mobileSignal?.hasSignal ? 'badge badge-success' : 'badge badge-neutral'}>
              {survey.mobileSignal?.hasSignal ? 'Signal Available' : 'No Coverage'}
            </span>
          </div>

          {/* Section 5: Safety & Raw Notes */}
          {(survey.safetyNotes || survey.rawFieldNotes) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {survey.safetyNotes && (
                <div style={{ padding: '0.875rem', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', color: '#B45309', fontSize: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, marginBottom: '0.25rem' }}>
                    <AlertTriangle size={16} /> Safety Hazards & Reminders
                  </div>
                  <div>{survey.safetyNotes}</div>
                </div>
              )}

              {survey.rawFieldNotes && (
                <div style={{ padding: '0.875rem', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', fontSize: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                    <FileText size={16} /> Surveyor Raw Field Notes
                  </div>
                  <div style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-line' }}>{survey.rawFieldNotes}</div>
                </div>
              )}
            </div>
          )}

          {/* Section 6: Photos */}
          {survey.photos && survey.photos.length > 0 && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.75rem' }}>
                <Camera size={18} style={{ color: 'var(--royal-blue)' }} />
                <span>Primary Photo Evidence ({survey.photos.length})</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.75rem' }}>
                {survey.photos.map((p, idx) => (
                  <div key={idx} style={{ borderRadius: '8px', overflow: 'hidden', border: '1px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
                    <img src={p.url} alt={p.caption || 'Survey Evidence'} style={{ width: '100%', height: '110px', objectFit: 'cover' }} />
                    {p.caption && (
                      <p style={{ padding: '0.35rem 0.5rem', margin: 0, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {p.caption}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 7: Reviewer Decision Section */}
          <div style={{ borderTop: '2px solid #E2E8F0', paddingTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Reviewer Decision & Rationale Notes
            </label>
            <textarea
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder={isPending ? 'Add administrative verification notes or approval/rejection rationale...' : 'Review notes recorded.'}
              disabled={!isPending || submitting}
              rows={3}
              style={{
                width: '100%',
                padding: '0.625rem 0.875rem',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '0.875rem',
                backgroundColor: isPending ? '#FFFFFF' : '#F8FAFC',
              }}
            />
            {survey.reviewedBy && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                <UserCheck size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                Reviewed by <strong>{survey.reviewedBy}</strong> on {survey.reviewedAt ? new Date(survey.reviewedAt).toLocaleDateString() : ''}
              </span>
            )}
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div style={{ padding: '1.25rem 1.5rem', backgroundColor: '#F8FAFC', borderTop: '1px solid var(--card-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer' }}
          >
            Close
          </button>

          {isPending && (
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={handleReject}
                disabled={submitting}
                style={{ padding: '0.625rem 1.25rem', borderRadius: '8px', border: '1px solid #EF4444', backgroundColor: '#FEF2F2', color: '#991B1B', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer' }}
              >
                Reject Survey
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={submitting}
                style={{ padding: '0.625rem 1.5rem', borderRadius: '8px', border: 'none', backgroundColor: '#10B981', color: '#FFFFFF', fontWeight: 600, fontSize: '0.875rem', cursor: submitting ? 'not-allowed' : 'pointer', boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.25)' }}
              >
                {submitting ? 'Processing...' : 'Approve & Link Destination'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
