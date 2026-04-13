import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  hasCredentials,
  saveCredentials,
  clearCredentials,
  fetchCurrentUser,
  fetchAllMyIssues,
} from '../services/jiraApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(hasCredentials());
  const [user, setUser] = useState(null);
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(null); // { loaded, total }
  const [error, setError] = useState(null);

  const refreshIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLoadingProgress(null);
    try {
      const data = await fetchAllMyIssues((loaded, total) => {
        setLoadingProgress({ loaded, total });
      });
      setIssues(data);
    } catch (err) {
      setError('Failed to load issues: ' + err.message);
    } finally {
      setLoading(false);
      setLoadingProgress(null);
    }
  }, []);

  const login = useCallback(async (url, token) => {
    saveCredentials(url, token);
    try {
      const userData = await fetchCurrentUser();
      setUser(userData);
      setIsAuthenticated(true);
      setError(null);
      // Immediately start loading issues after successful login
      refreshIssues();
      return true;
    } catch (err) {
      clearCredentials();
      setError('Connection failed. Check your URL and token.');
      return false;
    }
  }, [refreshIssues]);

  const logout = useCallback(() => {
    clearCredentials();
    setIsAuthenticated(false);
    setUser(null);
    setIssues([]);
    setLoadingProgress(null);
  }, []);

  // On mount, if already authenticated, validate and load
  useEffect(() => {
    if (hasCredentials()) {
      (async () => {
        try {
          const userData = await fetchCurrentUser();
          setUser(userData);
          setIsAuthenticated(true);
          refreshIssues();
        } catch {
          clearCredentials();
          setIsAuthenticated(false);
        }
      })();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        user,
        issues,
        loading,
        loadingProgress,
        error,
        login,
        logout,
        refreshIssues,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
