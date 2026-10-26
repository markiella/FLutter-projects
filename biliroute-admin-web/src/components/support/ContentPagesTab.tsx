import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Edit2, AlertCircle, CheckCircle2, CircleDashed } from 'lucide-react';
import { supportAdminApi } from '../../api/supportAdmin.api';
import type { ContentPage, ContentPageSlug } from '../../types';
import { SupportModal, fieldStyle, labelStyle } from './SupportModal';

interface PageDef {
  label: string;
  help: string;
  /** Structured extras stored in `meta` (shown as plain inputs under the body). */
  meta: { key: string; label: string; placeholder?: string }[];
  /** Pages whose body is meaningless (the contact page is all structured fields). */
  hideBody?: boolean;
}

const PAGE_DEFS: Record<ContentPageSlug, PageDef> = {
  privacy: { label: 'Privacy Policy', help: 'Shown at Profile → Privacy Policy.', meta: [] },
  terms: { label: 'Terms of Service', help: 'Shown at Profile → Terms of Service.', meta: [] },
  about: {
    label: 'About BiliRoute',
    help: 'Shown at Profile → About. The Share and Rate buttons only appear in the app once the matching fields below are filled in.',
    meta: [
      { key: 'shareText', label: 'Share message', placeholder: 'e.g. Plan your Biliran trip with BiliRoute!' },
      { key: 'playStoreUrl', label: 'Google Play URL', placeholder: 'https://play.google.com/store/apps/details?id=...' },
      { key: 'appStoreUrl', label: 'App Store URL', placeholder: 'https://apps.apple.com/...' },
    ],
  },
  credits: { label: 'Credits & Attributions', help: 'Map and data attributions shown at Profile → About → Credits.', meta: [] },
  contact: {
    label: 'Tourism Office Contact',
    help: 'Shown at Profile → Contact the Tourism Office. Empty fields are shown as "Not yet provided".',
    hideBody: true,
    meta: [
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'address', label: 'Office address' },
      { key: 'officeHours', label: 'Office hours', placeholder: 'e.g. Mon–Fri, 8:00 AM – 5:00 PM' },
      { key: 'websiteUrl', label: 'Website URL', placeholder: 'https://...' },
      { key: 'facebookUrl', label: 'Facebook page URL', placeholder: 'https://facebook.com/...' },
    ],
  },
};

export const ContentPagesTab: React.FC = () => {
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ContentPage | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setPages(await supportAdminApi.listContentPages());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load pages.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '680px' }}>
        Legal text, About, credits and the Tourism Office's contact details. The tourist app loads these live —
        there is no copy inside the app.
      </p>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', color: '#991B1B', borderRadius: '8px', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <AlertCircle size={18} /> <span>{error}</span>
        </div>
      )}

      {loading && pages.length === 0 ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
          {pages.map((p) => {
            const def = PAGE_DEFS[p.slug];
            const isPlaceholder = p._empty || /placeholder/i.test(p.body) ||
              (p.slug === 'contact' && Object.values(p.meta || {}).every((v) => !v));
            return (
              <div key={p.slug} className="admin-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.95rem' }}>{def.label}</strong>
                  <button
                    type="button"
                    onClick={() => setEditing(p)}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.75rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFF', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}
                  >
                    <Edit2 size={14} /> Edit
                  </button>
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{def.help}</span>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {p.isPublished
                    ? <span className="badge badge-success"><CheckCircle2 size={12} /> Published</span>
                    : <span className="badge badge-neutral"><CircleDashed size={12} /> Not published</span>}
                  {isPlaceholder && <span className="badge badge-warning">Placeholder content</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <PageForm
          page={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await load(); }}
        />
      )}
    </div>
  );
};

const PageForm: React.FC<{ page: ContentPage; onClose: () => void; onSaved: () => Promise<void> }> = ({ page, onClose, onSaved }) => {
  const def = PAGE_DEFS[page.slug];
  const [title, setTitle] = useState(page.title || def.label);
  const [body, setBody] = useState(page.body || '');
  const [meta, setMeta] = useState<Record<string, string>>(
    Object.fromEntries(def.meta.map((m) => [m.key, page.meta?.[m.key] ?? ''])),
  );
  const [isPublished, setIsPublished] = useState(page._empty ? true : page.isPublished);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError('Title is required.'); return; }
    try {
      setSubmitting(true);
      await supportAdminApi.saveContentPage(page.slug, {
        title: title.trim(),
        body,
        meta: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, v.trim()])),
        isPublished,
      });
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SupportModal
      title={`Edit — ${def.label}`}
      icon={<FileText size={22} />}
      error={error}
      submitting={submitting}
      submitLabel="Save Page"
      onClose={onClose}
      onSubmit={submit}
    >
      <div>
        <label style={labelStyle}>Title *</label>
        <input style={fieldStyle} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>

      {!def.hideBody && (
        <div>
          <label style={labelStyle}>Content</label>
          <textarea
            style={{ ...fieldStyle, fontFamily: 'inherit', lineHeight: 1.5 }}
            rows={12}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Plain text. Start a line with # for a heading or - for a bullet. Leave a blank line between paragraphs."
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Formatting: <code># Heading</code>, <code>## Subheading</code>, <code>- bullet</code>, blank line = new paragraph.
          </span>
        </div>
      )}

      {def.meta.map((m) => (
        <div key={m.key}>
          <label style={labelStyle}>{m.label}</label>
          <input
            style={fieldStyle}
            value={meta[m.key] ?? ''}
            onChange={(e) => setMeta((prev) => ({ ...prev, [m.key]: e.target.value }))}
            placeholder={m.placeholder}
          />
        </div>
      ))}

      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
        <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} style={{ width: 18, height: 18 }} />
        Published (visible in the tourist app)
      </label>
    </SupportModal>
  );
};
