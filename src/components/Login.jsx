import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import './Login.css';

export default function Login() {
  const { login, error } = useAuth();
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!url.trim() || !token.trim()) {
      setLocalError('Both fields are required.');
      return;
    }
    setLocalError('');
    setConnecting(true);
    const ok = await login(url.trim(), token.trim());
    setConnecting(false);
    if (!ok) {
      setLocalError('Connection failed. Check your URL and token.');
    }
  };

  return (
    <div className="login-overlay">
      <form className="login-card" onSubmit={handleSubmit}>
        <img src="/favicon.svg" alt="Jiraaffe" className="login-logo" />
        <h1>Jiraaffe</h1>
        <p>
          Enter your Jira Server URL and Personal Access Token.
          Credentials are stored only in your browser session.
        </p>

        <label htmlFor="jiraUrl">Jira Base URL</label>
        <input
          id="jiraUrl"
          type="url"
          placeholder="https://jira.yourcompany.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          autoFocus
        />

        <label htmlFor="jiraToken">Personal Access Token</label>
        <input
          id="jiraToken"
          type="password"
          placeholder="Your PAT"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />

        <button type="submit" disabled={connecting}>
          {connecting ? 'Connecting...' : 'Connect'}
        </button>

        {(localError || error) && (
          <div className="login-error">{localError || error}</div>
        )}

        <div className="login-note">
          Your token is stored in sessionStorage (cleared when you close this tab).
          It is sent only to your Jira server via HTTPS through a local proxy.
        </div>
      </form>
    </div>
  );
}
