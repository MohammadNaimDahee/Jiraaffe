import { useState, useMemo, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { categorizeIssue } from '../services/jiraApi';
import Header from './Header';
import StatsBar from './StatsBar';
import Tabs from './Tabs';
import Filters from './Filters';
import TicketTable from './TicketTable';
import TicketDetail from './TicketDetail';
import './Dashboard.css';

export default function Dashboard() {
  const { issues, loading, loadingProgress, error, refreshIssues } = useAuth();

  const [activeTab, setActiveTab] = useState('active');
  const [search, setSearch] = useState('');
  const [project, setProject] = useState('');
  const [priority, setPriority] = useState('');
  const [selectedIssue, setSelectedIssue] = useState(null);

  // Derive unique project/priority lists
  const projects = useMemo(
    () => [...new Set(issues.map((i) => i.project))].sort(),
    [issues]
  );
  const priorities = useMemo(
    () => [...new Set(issues.map((i) => i.priority))].sort(),
    [issues]
  );

  // Filter issues
  const filtered = useMemo(() => {
    return issues.filter((issue) => {
      // Tab
      if (activeTab !== 'all') {
        const cat = categorizeIssue(issue);
        if (cat !== activeTab) return false;
      }
      // Search
      if (search) {
        const q = search.toLowerCase();
        if (
          !issue.key.toLowerCase().includes(q) &&
          !issue.summary.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      // Project
      if (project && issue.project !== project) return false;
      // Priority
      if (priority && issue.priority !== priority) return false;

      return true;
    });
  }, [issues, activeTab, search, project, priority]);

  const handleCloseDetail = useCallback(() => setSelectedIssue(null), []);

  const handleIssueUpdated = useCallback(() => {
    // Refresh the issue list after a status change or comment
    refreshIssues();
  }, [refreshIssues]);

  const lastRefreshed = issues.length > 0 ? new Date().toLocaleString() : null;

  return (
    <div className="dashboard">
      <Header />
      <StatsBar issues={issues} />
      <Tabs issues={issues} activeTab={activeTab} onTabChange={setActiveTab} />

      <Filters
        search={search}
        onSearchChange={setSearch}
        project={project}
        onProjectChange={setProject}
        priority={priority}
        onPriorityChange={setPriority}
        projects={projects}
        priorities={priorities}
        onRefresh={refreshIssues}
        loading={loading}
      />

      {error && <div className="dashboard-error">{error}</div>}

      <TicketTable
        issues={filtered}
        loading={loading}
        loadingProgress={loadingProgress}
        onSelectIssue={setSelectedIssue}
      />

      {lastRefreshed && (
        <div className="timestamp">Last refreshed: {lastRefreshed}</div>
      )}

      {/* Slide-out detail panel */}
      {selectedIssue && (
        <TicketDetail
          issueKey={selectedIssue}
          onClose={handleCloseDetail}
          onIssueUpdated={handleIssueUpdated}
        />
      )}
    </div>
  );
}
