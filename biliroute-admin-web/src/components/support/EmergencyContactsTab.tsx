import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Phone, AlertCircle } from 'lucide-react';
import { supportAdminApi } from '../../api/supportAdmin.api';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import type { EmergencyContact, EmergencyContactCategory } from '../../types';
import { SupportModal, fieldStyle, labelStyle } from './SupportModal';

const CATEGORIES: EmergencyContactCategory[] = [
  'National Hotline', 'Disaster Response', 'Coast Guard', 'Police', 'Fire', 'Hospital', 'Tourism Office', 'Other',
];

export const EmergencyContactsTab: React.FC = () => {
  const [items, setItems] = useState<EmergencyContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<EmergencyContact | null>(null);
  const [open, setOpen] = useState(false);
  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setItems(await supportAdminApi.listEmergencyContacts());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load emergency contacts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (c: EmergencyContact) => {
    const ok = await confirm({ title: 'Delete Contact', message: `Delete "${c.name}"? Tourists will no longer see it.`, danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      await supportAdminApi.deleteEmergencyContact(c._id);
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
          Tap-to-call numbers shown in the tourist app under Profile → Emergency &amp; Safety. A contact with no
          number appears as "Number not yet provided" until you add one.
        </p>
        <button
          type="button"
          onClick={() => { setEditing(null); setOpen(true); }}
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', backgroundColor: 'var(--royal-blue)', color: '#FFF', border: 'none', borderRadius: '8px', padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer' }}
        >
          <Plus size={18} /> Add Contact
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
            <tr>
              <th>Name</th><th>Category</th><th>Phone</th><th>Municipality</th><th>Order</th><th>Visible</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>Loading...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>No emergency contacts yet.</td></tr>
            ) : items.map((c) => (
              <tr key={c._id}>
                <td>
                  <strong style={{ display: 'block' }}>{c.name}</strong>
                  {c.description && <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{c.description}</span>}
                </td>
                <td><span className="badge badge-info">{c.category}</span></td>
                <td>
                  {c.phone
                    ? <span style={{ fontWeight: 600 }}>{c.phone}</span>
                    : <span className="badge badge-warning">Placeholder — add number</span>}
                </td>
                <td style={{ fontSize: '0.85rem' }}>{c.municipality || '—'}</td>
                <td>{c.sortOrder}</td>
                <td>{c.isActive ? <span className="badge badge-success">Shown</span> : <span className="badge badge-neutral">Hidden</span>}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                    <button type="button" title="Edit" onClick={() => { setEditing(c); setOpen(true); }}
                      style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFF', cursor: 'pointer' }}>
                      <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                    </button>
                    <button type="button" title="Delete" onClick={() => handleDelete(c)}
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
        <ContactForm
          contact={editing}
          onClose={() => setOpen(false)}
          onSaved={async () => { setOpen(false); await load(); }}
        />
      )}
    </div>
  );
};

const ContactForm: React.FC<{ contact: EmergencyContact | null; onClose: () => void; onSaved: () => Promise<void> }> = ({ contact, onClose, onSaved }) => {
  const [name, setName] = useState(contact?.name ?? '');
  const [category, setCategory] = useState<EmergencyContactCategory>(contact?.category ?? 'Other');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [municipality, setMunicipality] = useState(contact?.municipality ?? '');
  const [description, setDescription] = useState(contact?.description ?? '');
  const [sortOrder, setSortOrder] = useState(String(contact?.sortOrder ?? 100));
  const [isActive, setIsActive] = useState(contact?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Name is required.'); return; }
    const payload: Partial<EmergencyContact> = {
      name: name.trim(), category, phone: phone.trim(), municipality: municipality.trim(),
      description: description.trim(), sortOrder: Number(sortOrder) || 0, isActive,
    };
    try {
      setSubmitting(true);
      if (contact) await supportAdminApi.updateEmergencyContact(contact._id, payload);
      else await supportAdminApi.createEmergencyContact(payload);
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SupportModal
      title={contact ? 'Edit Emergency Contact' : 'Add Emergency Contact'}
      icon={<Phone size={22} />}
      error={error}
      submitting={submitting}
      submitLabel={contact ? 'Save Changes' : 'Add Contact'}
      onClose={onClose}
      onSubmit={submit}
    >
      <div>
        <label style={labelStyle}>Name *</label>
        <input style={fieldStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Philippine Coast Guard - Biliran" />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={labelStyle}>Category</label>
          <select style={fieldStyle} value={category} onChange={(e) => setCategory(e.target.value as EmergencyContactCategory)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Phone number</label>
          <input style={fieldStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Leave empty if not yet known" />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div>
          <label style={labelStyle}>Municipality (optional)</label>
          <input style={fieldStyle} value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Display order</label>
          <input style={fieldStyle} type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        </div>
      </div>
      <div>
        <label style={labelStyle}>Description (optional)</label>
        <textarea style={fieldStyle} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="When to call, hours, etc." />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} style={{ width: 18, height: 18 }} />
        Show in the tourist app
      </label>
    </SupportModal>
  );
};
