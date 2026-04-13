import { useAuth } from '../context/AuthContext';
import './Header.css';

export default function Header() {
  const { user, logout } = useAuth();

  return (
    <header className="app-header">
      <div className="header-brand">
        <img src="/favicon.svg" alt="Jiraaffe" className="header-logo" />
        <h1>Jiraaffe</h1>
      </div>
      <div className="header-right">
        {user && (
          <span className="user-info">
            {user.displayName || user.name}
          </span>
        )}
        <button className="btn-logout" onClick={logout}>
          Disconnect
        </button>
      </div>
    </header>
  );
}
