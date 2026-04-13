export function timeAgo(dateStr) {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

export function priorityClass(priority) {
  const p = (priority || '').toLowerCase();
  if (p.includes('critical') || p.includes('blocker')) return 'priority-critical';
  if (p.includes('major')) return 'priority-major';
  if (p.includes('minor')) return 'priority-minor';
  if (p.includes('trivial')) return 'priority-trivial';
  return 'priority-major';
}

export function statusBadgeClass(category) {
  switch (category) {
    case 'active': return 'badge-inprogress';
    case 'todo':   return 'badge-todo';
    case 'done':   return 'badge-done';
    default:       return 'badge-default';
  }
}
