import React, { useEffect, useState, useCallback } from 'react';
import { Sliders, RefreshCw, AlertCircle } from 'lucide-react';
import { recommendationSettingsApi } from '../api/recommendationSettings.api';
import { RecommendationWeightEditor } from '../components/recommendations/RecommendationWeightEditor';
import { AlgorithmParametersEditor } from '../components/recommendations/AlgorithmParametersEditor';
import type { RecommendationSettings, RecommendationWeights } from '../types';

export const RecommendationSettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<RecommendationSettings[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await recommendationSettingsApi.getRecommendationSettings();
      setSettings(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch recommendation engine settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleSaveProfile = async (
    profileKey: string,
    payload: { weights: RecommendationWeights; description?: string; isActive?: boolean }
  ) => {
    await recommendationSettingsApi.updateRecommendationSettings(profileKey, payload);
    await fetchSettings();
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Title & Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Recommendation Engine Profile Weights
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Configure profile weights (Cost, Time, Transfers, Schedule = 100%) feeding the BiliRoute scoring engine.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchSettings}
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
          Refresh Settings
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Info Banner */}
      <div style={{ padding: '1rem 1.25rem', backgroundColor: 'rgba(21, 198, 217, 0.08)', border: '1px solid rgba(21, 198, 217, 0.25)', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
        <Sliders size={24} style={{ color: 'var(--teal)', flexShrink: 0 }} />
        <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
          <strong style={{ display: 'block', marginBottom: '0.15rem' }}>Recommendation Scoring Rule</strong>
          All 4 profile weights per profile MUST sum to exactly <strong>100%</strong> before updates are accepted by the backend. Modified weights immediately affect tourist route ranking calculations upon save.
        </div>
      </div>

      {/* Recommendation Profiles List */}
      {loading && settings.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '4rem 0', color: 'var(--text-muted)' }}>
          Loading recommendation profile settings...
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {settings.map((setting) => (
            <RecommendationWeightEditor
              key={setting._id || setting.profileKey}
              setting={setting}
              onSave={handleSaveProfile}
            />
          ))}
        </div>
      )}

      <AlgorithmParametersEditor />
    </div>
  );
};
