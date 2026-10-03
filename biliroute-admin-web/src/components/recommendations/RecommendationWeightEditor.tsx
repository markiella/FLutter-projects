import React, { useState, useEffect } from 'react';
import { Save, CheckCircle2, AlertTriangle, RotateCcw } from 'lucide-react';
import type { RecommendationSettings, RecommendationWeights } from '../../types';

interface RecommendationWeightEditorProps {
  setting: RecommendationSettings;
  onSave: (
    profileKey: string,
    data: { weights: RecommendationWeights; description?: string; isActive?: boolean }
  ) => Promise<void>;
}

export const RecommendationWeightEditor: React.FC<RecommendationWeightEditorProps> = ({
  setting,
  onSave,
}) => {
  const [description, setDescription] = useState<string>(setting.description || '');
  const [isActive, setIsActive] = useState<boolean>(setting.isActive !== undefined ? setting.isActive : true);

  const [cost, setCost] = useState<number>(setting.weights?.cost || 0);
  const [time, setTime] = useState<number>(setting.weights?.time || 0);
  const [transfers, setTransfers] = useState<number>(setting.weights?.transfers || 0);
  const [scheduleAvailability, setScheduleAvailability] = useState<number>(setting.weights?.scheduleAvailability || 0);

  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setDescription(setting.description || '');
    setIsActive(setting.isActive !== undefined ? setting.isActive : true);
    setCost(setting.weights?.cost || 0);
    setTime(setting.weights?.time || 0);
    setTransfers(setting.weights?.transfers || 0);
    setScheduleAvailability(setting.weights?.scheduleAvailability || 0);
    setError(null);
    setSuccessMsg(null);
  }, [setting]);

  // Total sum calculation
  const totalWeight = cost + time + transfers + scheduleAvailability;
  const isValidTotal = totalWeight === 100;

  const handleNormalize = () => {
    if (totalWeight === 0) return;
    const factor = 100 / totalWeight;

    let newCost = Math.round(cost * factor);
    let newTime = Math.round(time * factor);
    let newTransfers = Math.round(transfers * factor);
    let newSchedule = Math.round(scheduleAvailability * factor);

    let diff = 100 - (newCost + newTime + newTransfers + newSchedule);
    newCost += diff; // Adjust remainder into cost

    setCost(Math.max(0, newCost));
    setTime(Math.max(0, newTime));
    setTransfers(Math.max(0, newTransfers));
    setScheduleAvailability(Math.max(0, newSchedule));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!isValidTotal) {
      setError(`Weights must total exactly 100%. Current sum is ${totalWeight}%.`);
      return;
    }

    const payloadWeights: RecommendationWeights = {
      cost,
      time,
      transfers,
      scheduleAvailability,
    };

    try {
      setSaving(true);
      await onSave(setting.profileKey, {
        weights: payloadWeights,
        description: description.trim(),
        isActive,
      });
      setSuccessMsg(`Profile "${setting.profileLabel}" weights saved successfully!`);
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save recommendation weights.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="admin-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        border: isValidTotal ? '1px solid var(--card-border)' : '1px solid #FCA5A5',
        transition: 'border-color 0.2s ease',
      }}
    >
      {/* Profile Card Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {setting.profileLabel}
            </h3>
            <code style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>[{setting.profileKey}]</code>
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            {setting.description || 'Scoring weights configuration.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Total Sum Badge */}
          {isValidTotal ? (
            <span className="badge badge-success" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
              <CheckCircle2 size={13} /> Total: 100%
            </span>
          ) : (
            <span className="badge badge-danger" style={{ fontSize: '0.8rem', fontWeight: 700 }}>
              <AlertTriangle size={13} /> Total: {totalWeight}% (Must = 100%)
            </span>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <input
              type="checkbox"
              id={`active-${setting.profileKey}`}
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            <label htmlFor={`active-${setting.profileKey}`} style={{ fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
              Active
            </label>
          </div>
        </div>
      </div>

      {error && (
        <div style={{ padding: '0.75rem', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', borderRadius: '8px', fontSize: '0.85rem' }}>
          {error}
        </div>
      )}

      {successMsg && (
        <div style={{ padding: '0.75rem', backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={16} /> {successMsg}
        </div>
      )}

      {/* Sliders Grid */}
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.25rem' }}>
          {/* Cost Weight Slider */}
          <div style={{ padding: '0.75rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>Cost Weight</label>
              <strong style={{ fontSize: '0.85rem', color: 'var(--royal-blue)' }}>{cost}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={cost}
              onChange={(e) => setCost(Number(e.target.value))}
              style={{ width: '100%', cursor: 'pointer' }}
            />
          </div>

          {/* Time Weight Slider */}
          <div style={{ padding: '0.75rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>Time Weight</label>
              <strong style={{ fontSize: '0.85rem', color: 'var(--royal-blue)' }}>{time}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={time}
              onChange={(e) => setTime(Number(e.target.value))}
              style={{ width: '100%', cursor: 'pointer' }}
            />
          </div>

          {/* Transfers Weight Slider */}
          <div style={{ padding: '0.75rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>Transfers Weight</label>
              <strong style={{ fontSize: '0.85rem', color: 'var(--royal-blue)' }}>{transfers}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={transfers}
              onChange={(e) => setTransfers(Number(e.target.value))}
              style={{ width: '100%', cursor: 'pointer' }}
            />
          </div>

          {/* Schedule Availability Slider */}
          <div style={{ padding: '0.75rem', backgroundColor: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>Schedule Availability</label>
              <strong style={{ fontSize: '0.85rem', color: 'var(--royal-blue)' }}>{scheduleAvailability}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={scheduleAvailability}
              onChange={(e) => setScheduleAvailability(Number(e.target.value))}
              style={{ width: '100%', cursor: 'pointer' }}
            />
          </div>
        </div>

        {/* Card Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.5rem', borderTop: '1px solid #F1F5F9' }}>
          <button
            type="button"
            onClick={handleNormalize}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.4rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #CBD5E1',
              backgroundColor: '#FFFFFF',
              fontSize: '0.8rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={14} /> Auto-Balance (100%)
          </button>

          <button
            type="submit"
            disabled={!isValidTotal || saving}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.5rem 1.25rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: isValidTotal ? 'var(--royal-blue)' : '#CBD5E1',
              color: '#FFFFFF',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: isValidTotal && !saving ? 'pointer' : 'not-allowed',
            }}
          >
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Profile Weights'}
          </button>
        </div>
      </form>
    </div>
  );
};
