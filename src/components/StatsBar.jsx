import { categorizeIssue } from '../services/jiraApi';
import './StatsBar.css';

export default function StatsBar({ issues }) {
  const active = issues.filter((i) => categorizeIssue(i) === 'active').length;
  const todo = issues.filter((i) => categorizeIssue(i) === 'todo').length;
  const done = issues.filter((i) => categorizeIssue(i) === 'done').length;

  return (
    <div className="stats-bar">
      <div className="stat-card active">
        <div className="stat-value">{active}</div>
        <div className="stat-label">In Progress</div>
      </div>
      <div className="stat-card todo">
        <div className="stat-value">{todo}</div>
        <div className="stat-label">To Do / Reopened</div>
      </div>
      <div className="stat-card done">
        <div className="stat-value">{done}</div>
        <div className="stat-label">Done / Closed</div>
      </div>
      <div className="stat-card total">
        <div className="stat-value">{issues.length}</div>
        <div className="stat-label">Total</div>
      </div>
    </div>
  );
}
