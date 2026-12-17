import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getApiError } from "../../../lib/axios";
import { authService } from "../../../services/auth.service";
import { AuthContext } from "./auth-context";

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState(null);

  const bootstrapPromiseRef = useRef(null);

  const loadCurrentUser = useCallback(async () => {
    const response = await authService.getCurrentUser();
    return response.data.user;
  }, []);

  const bootstrap = useCallback(async () => {
    try {
      const currentUser = await loadCurrentUser();

      setUser(currentUser);
      setStatus("authenticated");
      setError(null);
      return;
    } catch (initialError) {
      const initialApiError = getApiError(initialError);

      if (initialApiError.status !== 401) {
        setStatus("error");
        setError(initialApiError.message);
        return;
      }
    }

    try {
      await authService.refresh();

      const currentUser = await loadCurrentUser();

      setUser(currentUser);
      setStatus("authenticated");
      setError(null);
    } catch (refreshError) {
      const apiError = getApiError(refreshError);

      if (apiError.status === 401) {
        setUser(null);
        setStatus("unauthenticated");
        setError(null);
        return;
      }

      setStatus("error");
      setError(apiError.message);
    }
  }, [loadCurrentUser]);

  useEffect(() => {
    if (!bootstrapPromiseRef.current) {
      bootstrapPromiseRef.current = bootstrap();
    }
  }, [bootstrap]);

  const deactivateAccount = useCallback(async (currentPassword) => {
    const response = await authService.deactivateAccount(currentPassword);

    // The backend has committed deactivation and cleared both cookies.
    setUser(null);
    setStatus("unauthenticated");
    setError(null);

    return response;
  }, []);

  const login = useCallback(
    async (credentials) => {
      await authService.login(credentials);

      try {
        const currentUser = await loadCurrentUser();

        setUser(currentUser);
        setStatus("authenticated");
        setError(null);

        return currentUser;
      } catch (loginError) {
        const apiError = getApiError(loginError);

        setStatus("error");
        setError(apiError.message);

        throw loginError;
      }
    },
    [loadCurrentUser],
  );

  const logout = useCallback(async () => {
    try {
      await authService.logout();

      setUser(null);
      setStatus("unauthenticated");
      setError(null);
    } catch (logoutError) {
      const apiError = getApiError(logoutError);

      if (apiError.status === 401) {
        setUser(null);
        setStatus("unauthenticated");
        setError(null);
        return;
      }

      throw logoutError;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      error,
      isLoading: status === "loading",
      isAuthenticated: status === "authenticated",
      login,
      logout,
      deactivateAccount,
    }),
    [user, status, error, login, logout, deactivateAccount],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
