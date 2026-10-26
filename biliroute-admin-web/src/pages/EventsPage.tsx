import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, Search, RefreshCw, Edit2, Trash2, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { eventAdminApi } from '../api/eventAdmin.api';
import { EventFormModal } from '../components/events/EventFormModal';
import { Pagination, DEFAULT_PAGE_SIZE } from '../components/common/Pagination';
import type { LocalEvent } from '../types';
import { useConfirmDialog } from '../hooks/useConfirmDialog';

export const EventsPage: React.FC = () => {
  const [events, setEvents] = useState<LocalEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingEvent, setEditingEvent] = useState<LocalEvent | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const { confirm, alert: alertDialog, dialog } = useConfirmDialog();

  const fetchEvents = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await eventAdminApi.getAllEventsAdmin();
      setEvents(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch events.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const isPast = (e: LocalEvent) => {
    const end = e.endDate ? new Date(e.endDate) : new Date(e.startDate);
    return end < new Date();
  };

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const titleMatch = e.title?.toLowerCase().includes(q);
        const locMatch = e.location?.toLowerCase().includes(q);
        if (!titleMatch && !locMatch) return false;
      }
      if (selectedCategory !== 'all' && e.category !== selectedCategory) return false;

      if (selectedStatus === 'upcoming' && (!e.isActive || isPast(e))) return false;
      if (selectedStatus === 'past' && !isPast(e)) return false;
      if (selectedStatus === 'inactive' && e.isActive) return false;

      return true;
    });
  }, [events, searchQuery, selectedCategory, selectedStatus]);

  useEffect(() => setPage(1), [searchQuery, selectedCategory, selectedStatus]);

  const pageItems = useMemo(
    () => filteredEvents.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE),
    [filteredEvents, page],
  );

  const handleOpenAddModal = () => {
    setEditingEvent(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (e: LocalEvent) => {
    setEditingEvent(e);
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (data: Partial<LocalEvent>) => {
    if (editingEvent) {
      await eventAdminApi.updateEvent(editingEvent._id, data);
    } else {
      await eventAdminApi.createEvent(data);
    }
    await fetchEvents();
  };

  const handleDelete = async (id: string, title: string) => {
    const ok = await confirm({ title: 'Delete Event', message: `Delete the event "${title}"? This cannot be undone.`, danger: true, confirmLabel: 'Delete' });
    if (!ok) return;
    try {
      setActionLoadingId(id);
      await eventAdminApi.deleteEvent(id);
      await fetchEvents();
    } catch (err: unknown) {
      await alertDialog({ title: 'Delete Failed', message: err instanceof Error ? err.message : 'Failed to delete event.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const getStatusBadge = (e: LocalEvent) => {
    if (!e.isActive) return <span className="badge badge-neutral">Hidden</span>;
    if (isPast(e)) return <span className="badge badge-neutral"><XCircle size={12} /> Past</span>;
    return <span className="badge badge-success"><CheckCircle2 size={12} /> Upcoming</span>;
  };

  return (
    <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {dialog}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Upcoming Events
          </h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
            Festivals and local events shown on the tourist app's Home screen.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchEvents}
            disabled={loading}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              backgroundColor: '#FFFFFF', border: '1px solid var(--card-border)', borderRadius: '8px',
              padding: '0.625rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer',
            }}
          >
            <RefreshCw size={16} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleOpenAddModal}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              backgroundColor: 'var(--royal-blue)', color: '#FFFFFF', border: 'none', borderRadius: '8px',
              padding: '0.625rem 1.25rem', fontSize: '0.875rem', fontWeight: 600, cursor: 'pointer',
              boxShadow: '0 4px 6px -1px rgba(20, 88, 212, 0.25)',
            }}
          >
            <Plus size={18} />
            Add Event
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '1rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#991B1B', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: '0.25rem' }}>Status:</span>
        {[
          { key: 'all', label: `All Events (${events.length})` },
          { key: 'upcoming', label: `Upcoming (${events.filter((e) => e.isActive && !isPast(e)).length})` },
          { key: 'past', label: `Past (${events.filter((e) => isPast(e)).length})` },
          { key: 'inactive', label: `Hidden (${events.filter((e) => !e.isActive).length})` },
        ].map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setSelectedStatus(chip.key)}
            style={{
              padding: '0.35rem 0.75rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 600,
              border: selectedStatus === chip.key ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
              backgroundColor: selectedStatus === chip.key ? 'var(--navy-blue)' : '#FFFFFF',
              color: selectedStatus === chip.key ? '#FFFFFF' : 'var(--text-primary)',
              cursor: 'pointer', transition: 'all 0.15s ease',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search events by title or location..."
            style={{ width: '100%', padding: '0.625rem 1rem 0.625rem 2.5rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          style={{ padding: '0.625rem 0.875rem', borderRadius: '8px', border: '1px solid var(--card-border)', fontSize: '0.875rem', backgroundColor: '#FFFFFF' }}
        >
          <option value="all">All Categories</option>
          <option value="Festival">Festival</option>
          <option value="Cultural">Cultural</option>
          <option value="Sports">Sports</option>
          <option value="Religious">Religious</option>
          <option value="Tourism">Tourism</option>
          <option value="Other">Other</option>
        </select>
      </div>

      <div className="table-container">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Event</th>
              <th>Category</th>
              <th>Dates</th>
              <th>Location</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && events.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading events...
                </td>
              </tr>
            ) : filteredEvents.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  No events match your search or filter criteria.
                </td>
              </tr>
            ) : (
              pageItems.map((e) => {
                const isActionLoading = actionLoadingId === e._id;
                const startStr = new Date(e.startDate).toLocaleDateString();
                const endStr = e.endDate ? new Date(e.endDate).toLocaleDateString() : null;

                return (
                  <tr key={e._id}>
                    <td>
                      <strong style={{ display: 'block', color: 'var(--text-primary)' }}>{e.title}</strong>
                      {e.description && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {e.description}
                        </span>
                      )}
                    </td>
                    <td><span className="badge badge-info">{e.category}</span></td>
                    <td>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                        {startStr}{endStr ? ` → ${endStr}` : ''}
                      </div>
                    </td>
                    <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{e.location || '—'}</td>
                    <td>{getStatusBadge(e)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(e)}
                          disabled={isActionLoading}
                          title="Edit event"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer' }}
                        >
                          <Edit2 size={15} style={{ color: 'var(--text-secondary)' }} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(e._id, e.title)}
                          disabled={isActionLoading}
                          title="Delete event"
                          style={{ padding: '0.35rem 0.5rem', borderRadius: '6px', border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', cursor: 'pointer' }}
                        >
                          <Trash2 size={15} style={{ color: 'var(--status-danger)' }} />
                        </button>
                      </div>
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
        totalItems={filteredEvents.length}
        pageSize={DEFAULT_PAGE_SIZE}
        onPageChange={setPage}
      />

      <EventFormModal
        isOpen={isModalOpen}
        event={editingEvent}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </div>
  );
};
