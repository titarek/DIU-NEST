import React, { createContext, useContext, useEffect, useState } from 'react';
import { ROLES, mockUsers } from '../data/mockUsers';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentRole, setCurrentRole] = useState(ROLES.STUDENT);
  const [users, setUsers] = useState(mockUsers);
  const [currentUserOverride, setCurrentUserOverride] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(Boolean(getStoredToken()));

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    apiRequest('/auth/me')
      .then(({ user }) => {
        if (user) {
          setCurrentRole(user.role);
          setCurrentUserOverride(user);
          setIsAuthenticated(true);
        }
      })
      .catch(() => {
        setStoredToken(null);
        setIsAuthenticated(false);
      });
  }, []);

  const currentUser = currentUserOverride || users[currentRole] || mockUsers[ROLES.STUDENT];

  const switchRole = async (role) => {
    if (!Object.values(ROLES).includes(role)) return;
    setCurrentRole(role);
    setCurrentUserOverride(null);
    setIsAuthenticated(true);
    try {
      const { token, user } = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ role })
      });
      setStoredToken(token);
      setCurrentUserOverride(user);
    } catch {
      // Fallback to local mock user if server is unreachable
    }
  };

  const login = async (identifier, password) => {
    const { token, user } = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password })
    });
    setStoredToken(token);
    setCurrentRole(user.role);
    setCurrentUserOverride(user);
    setIsAuthenticated(true);
    return user;
  };

  const register = async (formData) => {
    const { token, user } = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(formData)
    });
    setStoredToken(token);
    setCurrentRole(user.role);
    setCurrentUserOverride(user);
    setIsAuthenticated(true);
    return user;
  };

  const loginAs = (role) => {
    if (Object.values(ROLES).includes(role)) {
      switchRole(role);
      return true;
    }
    return false;
  };

  const logout = () => {
    setStoredToken(null);
    setCurrentUserOverride(null);
    setIsAuthenticated(false);
  };

  const updateProfile = async (updatedData) => {
    setUsers((prev) => ({
      ...prev,
      [currentRole]: {
        ...prev[currentRole],
        ...updatedData
      }
    }));
    setCurrentUserOverride((prev) => (prev ? { ...prev, ...updatedData } : prev));

    if (getStoredToken()) {
      try {
        const { user } = await apiRequest('/auth/profile', {
          method: 'PUT',
          body: JSON.stringify(updatedData)
        });
        setCurrentUserOverride(user);
      } catch {
        // Keep optimistic update
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentRole,
        currentUser,
        isAuthenticated,
        switchRole,
        login,
        register,
        loginAs,
        logout,
        updateProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
