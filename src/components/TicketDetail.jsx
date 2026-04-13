import { useState, useEffect, useCallback } from 'react';
import {
  fetchIssueDetail,
  fetchTransitions,
  fetchComments,
  doTransition,
  addComment,
  getCredentials,
  categorizeIssue,
} from '../services/jiraApi';
import { timeAgo, statusBadgeClass, priorityClass } from '../services/utils';
import './TicketDetail.css';

export default function TicketDetail({ issueKey, onClose, onIssueUpdated }) {
  const [issue, setIssue] = useState(null);
  const [transitions, setTransitions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Transition state
  const [transitioning, setTransitioning] = useState(null); // holds the transition id being executed
  const [transitionSuccess, setTransitionSuccess] = useState('');

  // Transition fields dialog
  const [pendingTransition, setPendingTransition] = useState(null);
  const [transitionFieldValues, setTransitionFieldValues] = useState({});

  // Comment state
  const [newComment, setNewComment] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentSuccess, setCommentSuccess] = useState('');

  const { url } = getCredentials();

  const loadIssue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, trans] = await Promise.all([
        fetchIssueDetail(issueKey),
        fetchTransitions(issueKey),
      ]);
      setIssue(detail);
      setTransitions(trans);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    loadIssue();
  }, [loadIssue]);

  // Close on Escape (only if no dialog is open)
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') {
        if (pendingTransition) {
          setPendingTransition(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, pendingTransition]);

  const handleTransitionClick = (transition) => {
    // For the "Resolve" transition, Jira requires the Solution field (customfield_10414)
    // but doesn't mark it as required in the metadata. Check by field key or name.
    const requiredFields = Object.fromEntries(
      Object.entries(transition.fields).filter(
        ([key, def]) =>
          def.required ||
          key === 'customfield_10414' ||
          (def.name || '').toLowerCase() === 'solution'
      )
    );
    if (Object.keys(requiredFields).length > 0) {
      setPendingTransition({ ...transition, fields: requiredFields });
      // Pre-fill with existing values from the issue's raw fields
      const prefilled = {};
      for (const [key, def] of Object.entries(requiredFields)) {
        const existing = issue?.rawFields?.[key];
        if (existing) {
          if (def.allowedValues && def.allowedValues.length > 0) {
            // Select field — pre-select the current value
            prefilled[key] = existing.id ? { id: existing.id } : existing;
          } else {
            // Text field — pre-fill with existing text
            prefilled[key] = typeof existing === 'string' ? existing : '';
          }
        }
      }
      setTransitionFieldValues(prefilled);
      return;
    }
    executeTransition(transition.id, transition.name);
  };

  const executeTransition = async (transitionId, transitionName, fields = null) => {
    setTransitioning(transitionId);
    setTransitionSuccess('');
    setError(null);
    try {
      await doTransition(issueKey, transitionId, fields);
      setTransitionSuccess(`Status changed to "${transitionName}"`);
      setPendingTransition(null);
      // Reload issue to reflect new status + updated transitions
      await loadIssue();
      // Notify parent to refresh the table
      if (onIssueUpdated) onIssueUpdated();
      // Auto-clear success message
      setTimeout(() => setTransitionSuccess(''), 4000);
    } catch (err) {
      // If 400 with field errors, auto-open the field form with ONLY the missing fields
      if (err.status === 400 && err.jiraErrors?.errors) {
        const missingFields = err.jiraErrors.errors;
        const fieldNames = Object.keys(missingFields);
        const errorMsg = Object.values(missingFields).join(', ');

        // Find the transition object to build a form for just the missing fields
        const transition = transitions.find((t) => String(t.id) === String(transitionId));
        if (transition) {
          const onlyMissing = {};
          for (const fieldKey of fieldNames) {
            if (transition.fields[fieldKey]) {
              onlyMissing[fieldKey] = { ...transition.fields[fieldKey], required: true };
            } else {
              // Field wasn't in metadata at all — create a text input for it
              onlyMissing[fieldKey] = {
                name: missingFields[fieldKey] || fieldKey,
                required: true,
                allowedValues: null,
                schema: { type: 'string' },
              };
            }
          }
          setPendingTransition({ ...transition, fields: onlyMissing });
          setTransitionFieldValues(fields || {});
          setError(`Required: ${errorMsg}`);
        } else {
          setError('Failed to change status: ' + errorMsg);
        }
      } else {
        setError('Failed to change status: ' + err.message);
      }
    } finally {
      setTransitioning(null);
    }
  };

  const handleTransitionFieldSubmit = (e) => {
    e.preventDefault();
    if (!pendingTransition) return;
    executeTransition(
      pendingTransition.id,
      pendingTransition.name,
      transitionFieldValues
    );
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    setSubmittingComment(true);
    setCommentSuccess('');
    setError(null);
    try {
      await addComment(issueKey, newComment.trim());
      setNewComment('');
      setCommentSuccess('Comment added successfully');
      // Reload comments from Jira to get rendered HTML
      const freshComments = await fetchComments(issueKey);
      setIssue((prev) => ({ ...prev, comments: freshComments }));
      setTimeout(() => setCommentSuccess(''), 3000);
      if (onIssueUpdated) onIssueUpdated();
    } catch (err) {
      setError('Failed to add comment: ' + err.message);
    } finally {
      setSubmittingComment(false);
    }
  };

  // Render transition field input based on Jira field schema
  const renderTransitionField = (fieldKey, fieldDef) => {
    const { required, allowedValues, schema } = fieldDef;
    // Clean up field name: strip trailing " is required." if from error message
    const name = (fieldDef.name || fieldKey).replace(/\s+is required\.?$/i, '');

    if (allowedValues && allowedValues.length > 0) {
      return (
        <div key={fieldKey} className="transition-field">
          <label>
            {name} {required && <span className="required">*</span>}
          </label>
          <select
            value={transitionFieldValues[fieldKey]?.id || ''}
            onChange={(e) => {
              const val = allowedValues.find((v) => String(v.id) === e.target.value);
              setTransitionFieldValues((prev) => ({
                ...prev,
                [fieldKey]: val ? { id: val.id } : undefined,
              }));
            }}
          >
            <option value="">Select...</option>
            {allowedValues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name || v.value || v.id}
              </option>
            ))}
          </select>
        </div>
      );
    }

    // Text field — modern editor-style textarea with wiki markup toolbar
    const currentVal = transitionFieldValues[fieldKey] || '';

    const insertMarkup = (before, after = '') => {
      const el = document.getElementById(`field-${fieldKey}`);
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = currentVal.substring(start, end);
      const newVal =
        currentVal.substring(0, start) +
        before + (selected || 'text') + after +
        currentVal.substring(end);
      setTransitionFieldValues((prev) => ({ ...prev, [fieldKey]: newVal }));
      // Restore cursor position after React re-render
      setTimeout(() => {
        el.focus();
        const cursorPos = start + before.length + (selected || 'text').length + after.length;
        el.setSelectionRange(cursorPos, cursorPos);
      }, 0);
    };

    return (
      <div key={fieldKey} className="transition-field">
        <label>
          {name} {required && <span className="required">*</span>}
        </label>
        <div className="modern-editor">
          <div className="editor-toolbar">
            <button type="button" title="Bold" onClick={() => insertMarkup('*', '*')}>
              <strong>B</strong>
            </button>
            <button type="button" title="Italic" onClick={() => insertMarkup('_', '_')}>
              <em>I</em>
            </button>
            <button type="button" title="Code" onClick={() => insertMarkup('{{', '}}')}>
              {'</>'}
            </button>
            <button type="button" title="Bullet list" onClick={() => insertMarkup('\n* ', '')}>
              &bull;
            </button>
            <button type="button" title="Numbered list" onClick={() => insertMarkup('\n# ', '')}>
              1.
            </button>
            <button type="button" title="Link" onClick={() => insertMarkup('[', '|http://]')}>
              <span style={{ textDecoration: 'underline' }}>Lk</span>
            </button>
            <span className="editor-separator" />
            <span className="editor-hint">Jira wiki markup</span>
          </div>
          <textarea
            id={`field-${fieldKey}`}
            value={currentVal}
            onChange={(e) =>
              setTransitionFieldValues((prev) => ({
                ...prev,
                [fieldKey]: e.target.value,
              }))
            }
            placeholder={`Enter ${name.toLowerCase()}...`}
            rows={6}
            className="editor-textarea"
          />
          <div className="editor-footer">
            <span className="editor-charcount">{currentVal.length} chars</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Backdrop */}
      <div className="detail-backdrop" onClick={onClose} />

      {/* Slide-out panel */}
      <div className="detail-panel">
        <div className="detail-header">
          <div className="detail-header-left">
            {issue && (
              <a
                className="detail-key"
                href={`${url}/browse/${issueKey}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {issueKey}
              </a>
            )}
            <span className="detail-type">{issue?.type}</span>
          </div>
          <button className="detail-close" onClick={onClose} title="Close (Esc)">
            &times;
          </button>
        </div>

        {loading && (
          <div className="detail-loading">
            <span className="spinner" /> Loading...
          </div>
        )}

        {error && <div className="detail-error">{error}</div>}

        {issue && !loading && (
          <div className="detail-body">
            {/* Summary */}
            <h2 className="detail-summary">{issue.summary}</h2>

            {/* Meta grid */}
            <div className="detail-meta">
              <div className="meta-item">
                <span className="meta-label">Status</span>
                <span className={`badge ${statusBadgeClass(categorizeIssue(issue))}`}>
                  {issue.status}
                </span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Priority</span>
                <span>
                  <span className={`priority-dot ${priorityClass(issue.priority)}`} />
                  {issue.priority}
                </span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Project</span>
                <span className="project-tag">{issue.project}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Assignee</span>
                <span>{issue.assignee}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Reporter</span>
                <span>{issue.reporter}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Created</span>
                <span>{timeAgo(issue.created)}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Updated</span>
                <span>{timeAgo(issue.updated)}</span>
              </div>
              {issue.labels.length > 0 && (
                <div className="meta-item meta-full">
                  <span className="meta-label">Labels</span>
                  <div className="label-list">
                    {issue.labels.map((l) => (
                      <span key={l} className="label-tag">{l}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Description */}
            {(issue.descriptionHtml || issue.description) && (
              <div className="detail-section">
                <h3>Description</h3>
                {issue.descriptionHtml ? (
                  <div
                    className="detail-description rendered-content"
                    dangerouslySetInnerHTML={{ __html: issue.descriptionHtml }}
                  />
                ) : (
                  <div className="detail-description">{issue.description}</div>
                )}
              </div>
            )}

            {/* ── Status Transitions ─────────────────────────── */}
            <div className="detail-section">
              <h3>Change Status</h3>
              {transitionSuccess && (
                <div className="detail-success">{transitionSuccess}</div>
              )}
              {transitions.length === 0 ? (
                <p className="detail-muted">No transitions available.</p>
              ) : (
                <div className="transition-list">
                  {transitions.map((t) => (
                    <button
                      key={t.id}
                      className={`transition-btn transition-${t.to.category || 'default'}`}
                      disabled={transitioning !== null}
                      onClick={() => handleTransitionClick(t)}
                      title={`Move to "${t.to.name}"`}
                    >
                      {transitioning === t.id ? (
                        <><span className="spinner-small" /> Changing...</>
                      ) : (
                        t.name
                      )}
                    </button>
                  ))}
                </div>
              )}

              {/* Transition fields dialog */}
              {pendingTransition && (
                <form className="transition-fields-form" onSubmit={handleTransitionFieldSubmit}>
                  <div className="transition-fields-header">
                    <strong>{pendingTransition.name}</strong> requires additional information:
                  </div>
                  {Object.entries(pendingTransition.fields).map(([key, def]) =>
                    renderTransitionField(key, def)
                  )}
                  <div className="transition-fields-actions">
                    <button type="submit" className="comment-submit" disabled={transitioning !== null}>
                      {transitioning ? 'Changing...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      className="transition-btn"
                      onClick={() => setPendingTransition(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* ── Comments ───────────────────────────────────── */}
            <div className="detail-section">
              <h3>
                Comments
                <span className="comment-count">{issue.comments.length}</span>
              </h3>

              {commentSuccess && (
                <div className="detail-success">{commentSuccess}</div>
              )}

              {/* Add comment form — supports Jira wiki markup */}
              <form className="comment-form" onSubmit={handleAddComment}>
                <textarea
                  className="comment-input"
                  placeholder="Write a comment... (Jira wiki markup supported)"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  rows={3}
                />
                <div className="comment-form-footer">
                  <span className="comment-hint">
                    {'*bold* _italic_ {{code}} [link|url]'}
                  </span>
                  <button
                    type="submit"
                    className="comment-submit"
                    disabled={submittingComment || !newComment.trim()}
                  >
                    {submittingComment ? 'Posting...' : 'Add Comment'}
                  </button>
                </div>
              </form>

              {/* Existing comments (newest first) */}
              <div className="comment-list">
                {issue.comments.length === 0 && (
                  <p className="detail-muted">No comments yet.</p>
                )}
                {[...issue.comments].reverse().map((c) => (
                  <div key={c.id} className="comment-item">
                    <div className="comment-header">
                      <span className="comment-author">{c.author}</span>
                      <span className="comment-date">{timeAgo(c.created)}</span>
                    </div>
                    {c.bodyHtml ? (
                      <div
                        className="comment-body rendered-content"
                        dangerouslySetInnerHTML={{ __html: c.bodyHtml }}
                      />
                    ) : (
                      <div className="comment-body">{c.body}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
