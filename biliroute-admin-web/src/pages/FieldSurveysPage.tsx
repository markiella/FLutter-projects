import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { RefreshCw, Search, ShieldCheck, CheckCircle2, XCircle, Clock, Eye, AlertCircle } from 'lucide-react';
import { fieldSurveyApi } from '../api/fieldSurvey.api';
import { SurveyReviewModal } from '../components/fieldSurveys/SurveyReviewModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { FieldSurvey, FieldSurveyStatus } from '../types';

export const FieldSurveysPage: React.FC = () => {
  const [surveys, setSurveys] = useState<FieldSurvey[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [page, setPage] = useState(1);

  // Modal States
  const [selectedSurvey, setSelectedSurvey] = useState<FieldSurvey | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

  const fetchSurveys = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fieldSurveyApi.getFieldSurveys();
      setSurveys(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch field survey records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSurveys();
  }, [fetchSurveys]);

  const filteredSurveys = useMemo(() => {
    return surveys.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const destMatch = s.destinationName?.toLowerCase().includes(q);
        const teamMatch = s.surveyorTeam?.some((t) => t.toLowerCase().includes(q));
        const notesMatch = s.rawFieldNotes?.toLowerCase().includes(q);
        if (!destMatch && !teamMatch && !notesMatch) return false;
      }

      if (selectedStatus !== 'all' && s.verificationStatus !== selectedStatus) {
        return false;
      }

      return true;
    });
  }, [surveys, searchQuery, selectedStatus]);

  useEffect(() => setPage(1), [searchQuery, selectedStatus]);

  const pageItems = useMemo(
    () => filteredSurveys.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredSurveys, page],
  );

  const handleOpenReview = (survey: FieldSurvey) => {
    setSelectedSurvey(survey);
    setIsModalOpen(true);
  };

  const handleApprove = async (id: string, reviewNotes: string) => {
    await fieldSurveyApi.approveFieldSurvey(id, reviewNotes);
    await fetchSurveys();
  };

  const handleReject = async (id: string, reviewNotes: string) => {
    await fieldSurveyApi.rejectFieldSurvey(id, reviewNotes);
    await fetchSurveys();
  };

  const getStatusBadge = (status: FieldSurveyStatus) => {
    if (status === 'approved') {
      return <span className="badge badge-success"><CheckCircle2 size={13} /> Approved</span>;
    } else if (status === 'rejected') {
      return <span className="badge badge-danger"><XCircle size={13} /> Rejected</span>;
    }
    return <span className="badge badge-warning"><Clock size={13} /> Pending Review</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Title & Header Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Field Surveys & Audit Review
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Inspect primary research field records, ground-truth GPS coordinates, and reviewer verifications.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchSurveys}
          disabled={loading}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            backgroundColor: '#FFFFFF',
            border: '1px solid var(--card-border)',
            borderRadius: '8px',
            padding: '0.625rem 1rem',
            fontSize: '0.875rem',
            fontWeight: 600,
            color: 'var(--text-primary)',
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          Refresh Data
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Status Chips */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Filter Status:</span>
        {[
          { key: 'all', label: `All Records (${surveys.length})` },
          { key: 'pending', label: `Pending Review (${surveys.filter((s) => s.verificationStatus === 'pending').length})` },
          { key: 'approved', label: `Approved (${surveys.filter((s) => s.verificationStatus === 'approved').length})` },
          { key: 'rejected', label: `Rejected (${surveys.filter((s) => s.verificationStatus === 'rejected').length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedStatus(chip.key)}
            style={{
              padding: '0.35rem 0.75rem',
              borderRadius: '9999px',
              fontSize: '0.75rem',
              fontWeight: 600,
              border: selectedStatus === chip.key ? '1px solid #8B5CF6' : '1px solid var(--card-border)',
              backgroundColor: selectedStatus === chip.key ? '#8B5CF6' : '#FFFFFF',
              color: selectedStatus === chip.key ? '#FFFFFF' : 'var(--text-primary)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Search Input */}
      <div style={{ position: 'relative', maxWidth: '480px' }}>
        <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search surveys by destination or surveyor team..."
          style={{
            width: '100%',
            padding: '0.625rem 1rem 0.625rem 2.5rem',
            borderRadius: '8px',
            border: '1px solid var(--card-border)',
            fontSize: '0.875rem',
            backgroundColor: '#FFFFFF',
          }}
        />
      </div>

      {/* Main Table */}
      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Target Destination</th>
              <th>GeoJSON Coordinates [lng, lat]</th>
              <th>Surveyor Team</th>
              <th>Survey Date</th>
              <th>Verification Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && surveys.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading primary field survey records...
                </td>
              </tr>
            ) : filteredSurveys.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No field survey records match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((survey) => {
                const lng = survey.gps?.coordinates?.[0] ?? 'N/A';
                const lat = survey.gps?.coordinates?.[1] ?? 'N/A';

                return (
                  <tr key={survey._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{survey.destinationName}</strong>
                      {survey.destinationId && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--status-success)', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                          <ShieldCheck size={12} /> Linked to Destination
                        </span>
                      )}
                    </td>
                    <td>
                      <code style={{ fontSize: '0.75rem', color: '#1E40AF', backgroundColor: '#EFF6FF', padding: '0.2rem 0.4rem', borderRadius: '4px' }}>
                        [{lng}, {lat}]
                      </code>
                      {survey.gpsAccuracyMeters !== null && survey.gpsAccuracyMeters !== undefined && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          ±{survey.gpsAccuracyMeters}m accuracy
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: '0.85rem' }}>{survey.surveyorTeam?.join(', ') || 'Research Team'}</div>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.85rem' }}>
                        {survey.surveyDate ? new Date(survey.surveyDate).toLocaleDateString() : 'N/A'}
                      </span>
                    </td>
                    <td>{getStatusBadge(survey.verificationStatus)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenReview(survey)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.4rem 0.75rem',
                          borderRadius: '6px',
                          border: '1px solid #CBD5E1',
                          backgroundColor: '#FFFFFF',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                        }}
                      >
                        <Eye size={14} style={{ color: 'var(--royal-blue)' }} />
                        Review
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={page}
        totalItems={filteredSurveys.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      {/* Survey Review Modal */}
      <SurveyReviewModal
        isOpen={isModalOpen}
        survey={selectedSurvey}
        onClose={() => setIsModalOpen(false)}
        onApprove={handleApprove}
        onReject={handleReject}
      />
    </div>
  );
};
