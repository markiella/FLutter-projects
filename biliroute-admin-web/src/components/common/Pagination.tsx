import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Default page size used by every paginated admin list, for consistency across pages. */
export const DEFAULT_PAGE_SIZE = 10;

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

function navButtonStyle(disabled: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '2rem',
    height: '2rem',
    borderRadius: '6px',
    border: '1px solid var(--card-border)',
    backgroundColor: '#FFFFFF',
    color: disabled ? 'var(--text-muted)' : 'var(--text-primary)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
  };
}

/**
 * Shared pagination control for every admin list/table. Purely presentational — the page owns
 * `currentPage` state and slices its own already-filtered array; this component only renders the
 * "Showing X–Y of Z" label and the page-number controls, and reports the chosen page back via
 * `onPageChange`. Renders nothing when there's nothing to paginate (`totalItems === 0`).
 */
export const Pagination: React.FC<PaginationProps> = ({ currentPage, totalItems, pageSize, onPageChange }) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems === 0) return null;

  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, totalItems);

  // Compact page list: first, last, current ±1, with "…" filling the gaps.
  const pages: (number | 'ellipsis')[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
      pages.push(p);
    } else if (pages[pages.length - 1] !== 'ellipsis') {
      pages.push('ellipsis');
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        padding: '0.5rem 0 0',
      }}
    >
      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
        Showing {start}–{end} of {totalItems}
      </span>

      {totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage === 1}
            style={navButtonStyle(currentPage === 1)}
            aria-label="Previous page"
          >
            <ChevronLeft size={15} />
          </button>

          {pages.map((p, i) =>
            p === 'ellipsis' ? (
              <span key={`ellipsis-${i}`} style={{ padding: '0 0.25rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                style={{
                  minWidth: '2rem',
                  padding: '0.35rem 0.5rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  border: p === currentPage ? '1px solid var(--royal-blue)' : '1px solid var(--card-border)',
                  backgroundColor: p === currentPage ? 'var(--royal-blue)' : '#FFFFFF',
                  color: p === currentPage ? '#FFFFFF' : 'var(--text-primary)',
                  cursor: 'pointer',
                }}
              >
                {p}
              </button>
            ),
          )}

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage === totalPages}
            style={navButtonStyle(currentPage === totalPages)}
            aria-label="Next page"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
};
