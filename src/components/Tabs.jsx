import { categorizeIssue } from '../services/jiraApi';
import './Tabs.css';

const TAB_CONFIG = [
  { key: 'active', label: 'Active' },
  { key: 'todo', label: 'To Do' },
  { key: 'done', label: 'Done' },
  { key: 'all', label: 'All' },
];

export default function Tabs({ issues, activeTab, onTabChange }) {
  const counts = {
    active: issues.filter((i) => categorizeIssue(i) === 'active').length,
    todo: issues.filter((i) => categorizeIssue(i) === 'todo').length,
    done: issues.filter((i) => categorizeIssue(i) === 'done').length,
    all: issues.length,
  };

  return (
    <div className="tabs">
      {TAB_CONFIG.map(({ key, label }) => (
        <button
          key={key}
          className={`tab ${activeTab === key ? 'active' : ''}`}
          onClick={() => onTabChange(key)}
        >
          {label}
          <span className="count">{counts[key]}</span>
        </button>
      ))}
    </div>
  );
}
