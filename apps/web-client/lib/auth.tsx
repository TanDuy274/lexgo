"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
} from "react";
import { apiFetch } from "./api";

export type User = {
  id: string;
  username: string;
  fullName: string;
  email: string;
  roles: string[];
  avatarUrl?: string | null;
};

type AuthContextType = {
  user: User | null;
  session: boolean;
  isLoading: boolean;
  signOut: () => Promise<void>;
  refreshAuth: () => Promise<void>;
  /** Sau khi sửa hồ sơ: xin access token mới (mang họ tên / ảnh mới) rồi đọc lại phiên */
  reloadSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchUser = useCallback(async () => {
    try {
      // The browser automatically sends the access_token and refresh_token cookies
      const res = await apiFetch("/api/auth/me", {
        headers: {
          "Content-Type": "application/json",
        },
      });
      if (res.ok) {
        const data = await res.json();
        if (data && (data.sub || data.id)) {
          setUser({
            id: data.sub || data.id,
            username: data.username,
            fullName: data.fullName,
            email: data.email,
            roles: data.roles || [],
            avatarUrl: data.avatarUrl ?? null,
          });
        } else {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch (err) {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();

    // Listen for logout events from the API wrapper
    const handleLogout = () => setUser(null);
    window.addEventListener("auth:logout", handleLogout);

    return () => {
      window.removeEventListener("auth:logout", handleLogout);
    };
  }, [fetchUser]);

  const signOut = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (err) {
      console.error("Logout error", err);
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session: !!user,
        isLoading,
        signOut,
        refreshAuth: fetchUser,
        reloadSession: async () => {
          await fetch("/api/auth/refresh", { method: "POST" }).catch(() => undefined);
          await fetchUser();
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
