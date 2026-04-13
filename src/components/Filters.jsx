import './Filters.css';

export default function Filters({
  search,
  onSearchChange,
  project,
  onProjectChange,
  priority,
  onPriorityChange,
  projects,
  priorities,
  onRefresh,
  loading,
}) {
  return (
    <div className="filters">
      <input
        type="text"
        className="search-box"
        placeholder="Search tickets..."
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
      />

      <select
        className="filter-select"
        value={project}
        onChange={(e) => onProjectChange(e.target.value)}
      >
        <option value="">All Projects</option>
        {projects.map((p) => (
          <option key={p} value={p}>{p}</option>
        ))}
      </select>

      <select
        className="filter-select"
        value={priority}
        onChange={(e) => onPriorityChange(e.target.value)}
      >
        <option value="">All Priorities</option>
        {priorities.map((p) => (
          <option key={p} value={p}>{p}</option>
        ))}
      </select>

      <button className="btn-refresh" onClick={onRefresh} disabled={loading}>
        {loading ? 'Loading...' : 'Refresh'}
      </button>
    </div>
  );
}
