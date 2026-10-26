import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, HelpCircle, AlertCircle } from 'lucide-react';
import { supportAdminApi } from '../../api/supportAdmin.api';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import type { FaqItem } from '../../types';
import { SupportModal, fieldStyle, labelStyle } from './SupportModal';

export const FaqTab: React.FC = () => {
  const [items, setItems] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<FaqItem | null>(null);
  const [open, setOpen] = useState(false);
  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setItems(await supportAdminApi.listFaqs());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load FAQs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (f: FaqItem) => {
    const ok = await confirm({ title: 'Delete FAQ', message: `Delete "${f.question}"?`, danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      await supportAdminApi.deleteFaq(f._id);
      await load();
    } catch (err: unknown) {
      await alertDialog({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Failed to delete.' });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '640px' }}>
          Questions and answers shown in the tourist app under Profile → Help &amp; FAQ, in display order.
        </p>
        <button
          type="button"
          onClick={() => { setEditing(null); setOpen(true); }}
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--royal-blue)', color: '#FFF', border: 'none', borderRadius: '8px', padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}
        >
          <Plus size={18} /> Add FAQ
        </button>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: '8px', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <AlertCircle size={18} /> <span>{error}</span>
        </div>
      )}

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr><th>Question</th><th>Category</th><th>Order</th><th>Visible</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>Loading...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>No FAQs yet.</td></tr>
            ) : items.map((f) => (
              <tr key={f._id}>
                <td>
                  <strong style={{ display: 'block' }}>{f.question}</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{f.answer}</span>
                </td>
                <td><span className="badge badge-info">{f.category}</span></td>
                <td>{f.sortOrder}</td>
                <td>{f.isActive ? <span className="badge badge-success">Shown</span> : <span className="badge badge-neutral">Hidden</span>}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                    <button type="button" title="Edit" onClick={() => { setEditing(f); setOpen(true); }}
                      style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFF', cursor: 'pointer' }}>
                      <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                    </button>
                    <button type="button" title="Delete" onClick={() => handleDelete(f)}
                      style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', cursor: 'pointer' }}>
                      <Trash2 size={15} style={{ color: 'var(--status-danger)' }} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <FaqForm faq={editing} onClose={() => setOpen(false)} onSaved={async () => { setOpen(false); await load(); }} />
      )}
    </div>
  );
};

const FaqForm: React.FC<{ faq: FaqItem | null; onClose: () => void; onSaved: () => Promise<void> }> = ({ faq, onClose, onSaved }) => {
  const [question, setQuestion] = useState(faq?.question ?? '');
  const [answer, setAnswer] = useState(faq?.answer ?? '');
  const [category, setCategory] = useState(faq?.category ?? 'General');
  const [sortOrder, setSortOrder] = useState(String(faq?.sortOrder ?? 100));
  const [isActive, setIsActive] = useState(faq?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !answer.trim()) { setError('Both a question and an answer are required.'); return; }
    const payload: Partial<FaqItem> = {
      question: question.trim(), answer: answer.trim(), category: category.trim() || 'General',
      sortOrder: Number(sortOrder) || 0, isActive,
    };
    try {
      setSubmitting(true);
      if (faq) await supportAdminApi.updateFaq(faq._id, payload);
      else await supportAdminApi.createFaq(payload);
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SupportModal
      title={faq ? 'Edit FAQ' : 'Add FAQ'}
      icon={<HelpCircle size={22} />}
      error={error}
      submitting={submitting}
      submitLabel={faq ? 'Save Changes' : 'Add FAQ'}
      onClose={onClose}
      onSubmit={submit}
    >
      <div>
        <label style={labelStyle}>Question *</label>
        <input style={fieldStyle} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} />
      </div>
      <div>
        <label style={labelStyle}>Answer *</label>
        <textarea style={fieldStyle} rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={2000} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={labelStyle}>Category</label>
          <input style={fieldStyle} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Fares" />
        </div>
        <div>
          <label style={labelStyle}>Display order</label>
          <input style={fieldStyle} type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </div>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} style={{ width: 18, height: 18 }} />
        Show in the tourist app
      </label>
    </SupportModal>
  );
};
