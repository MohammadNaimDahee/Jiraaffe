import { useState, useMemo } from 'react';
import { getCredentials, categorizeIssue } from '../services/jiraApi';
import { timeAgo, priorityClass, statusBadgeClass } from '../services/utils';
import './TicketTable.css';

const PAGE_SIZE = 25;

const COLUMNS = [
  { key: 'key', label: 'Key' },
  { key: 'summary', label: 'Summary' },
  { key: 'project', label: 'Project' },
  { key: 'status', label: 'Status' },
  { key: 'priority', label: 'Priority' },
  { key: 'updated', label: 'Updated' },
];

export default function TicketTable({ issues, loading, loadingProgress, onSelectIssue }) {
  const [sort, setSort] = useState({ field: 'updated', dir: 'desc' });
  const [page, setPage] = useState(0);
  const { url } = getCredentials();

  // Reset page when issues change
  const issueKeys = issues.map((i) => i.key).join(',');
  const [prevKeys, setPrevKeys] = useState(issueKeys);
  if (issueKeys !== prevKeys) {
    setPrevKeys(issueKeys);
    if (page !== 0) setPage(0);
  }

  const sorted = useMemo(() => {
    const { field, dir } = sort;
    return [...issues].sort((a, b) => {
      let va = a[field] || '';
      let vb = b[field] || '';
      if (field === 'updated' || field === 'created') {
        va = new Date(va).getTime();
        vb = new Date(vb).getTime();
      } else {
        va = String(va).toLowerCase();
        vb = String(vb).toLowerCase();
      }
      if (va < vb) return dir === 'asc' ? -1 : 1;
      if (va > vb) return dir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [issues, sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageIssues = sorted.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const handleSort = (field) => {
    setSort((prev) => ({
      field,
      dir: prev.field === field && prev.dir === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortIndicator = (field) => {
    if (sort.field !== field) return '';
    return sort.dir === 'asc' ? ' \u25B2' : ' \u25BC';
  };

  if (loading) {
    const progressText = loadingProgress
      ? `Loading tickets... ${loadingProgress.loaded} / ${loadingProgress.total}`
      : 'Loading tickets...';
    const progressPct = loadingProgress
      ? Math.round((loadingProgress.loaded / loadingProgress.total) * 100)
      : null;

    return (
      <div className="table-container">
        <div className="loading">
          <span className="spinner" /> {progressText}
          {progressPct !== null && (
            <div className="progress-bar-container">
              <div className="progress-bar" style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="table-container">
        <table>
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th key={col.key} onClick={() => handleSort(col.key)}>
                  {col.label}
                  <span className="sort-indicator">{sortIndicator(col.key)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageIssues.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty-state">
                  No tickets match your filters.
                </td>
              </tr>
            ) : (
              pageIssues.map((issue) => {
                const cat = categorizeIssue(issue);
                return (
                  <tr
                    key={issue.key}
                    className="clickable-row"
                    onClick={() => onSelectIssue && onSelectIssue(issue.key)}
                  >
                    <td>
                      <a
                        className="issue-key"
                        href={`${url}/browse/${issue.key}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {issue.key}
                      </a>
                    </td>
                    <td>{issue.summary}</td>
                    <td><span className="project-tag">{issue.project}</span></td>
                    <td>
                      <span className={`badge ${statusBadgeClass(cat)}`}>
                        {issue.status}
                      </span>
                    </td>
                    <td>
                      <span className={`priority-dot ${priorityClass(issue.priority)}`} />
                      {issue.priority}
                    </td>
                    <td>{timeAgo(issue.updated)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <button onClick={() => setPage((p) => p - 1)} disabled={page === 0}>
          &larr; Previous
        </button>
        <span className="page-info">
          Page {page + 1} of {totalPages} ({sorted.length} tickets)
        </span>
        <button onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages - 1}>
          Next &rarr;
        </button>
      </div>
    </>
  );
}
