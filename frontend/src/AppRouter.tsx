import React, { useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useToast } from "./components/ToastProvider";
import LoginPage from "./pages/LoginPage";
import ChatApp from "./ChatApp";
import { login, me } from "./lib/api";
import { getAuthToken, setAuthToken, clearAuthToken } from "./lib/storage";

type MeUser = { id: string; email: string; display_name?: string | null };

const AppRouter: React.FC = () => {
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<MeUser | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  useEffect(() => {
    const run = async () => {
      const token = getAuthToken();
      if (!token) {
        setAuthUser(null);
        setAuthChecked(true);
        return;
      }

      try {
        const u = await me();
        setAuthUser(u);
      } catch {
        clearAuthToken();
        setAuthUser(null);
      } finally {
        setAuthChecked(true);
      }
    };

    run();
  }, []);

  const handleLogin = async (email: string, password: string) => {
    setLoginBusy(true);
    try {
      const resp = await login(email, password);
      if (!resp?.access_token) throw new Error("No access_token returned by server");
      setAuthToken(resp.access_token);

      const u = await me();
      setAuthUser(u);

      addToast("Logged in");
      navigate("/app", { replace: true });
    } catch (e) {
      clearAuthToken();
      setAuthUser(null);
      addToast(`Login failed: ${String(e)}`);
      throw e;
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = () => {
    clearAuthToken();
    setAuthUser(null);
    addToast("Logged out");
    navigate("/login", { replace: true });
  };

  if (!authChecked) {
    return (
      <div className="h-screen w-screen flex items-center justify-center">
        <div className="p-6 rounded-xl border w-[420px] bg-white">
          <div className="text-lg font-semibold mb-2">Loading…</div>
          <div className="text-sm text-gray-600">Checking authentication.</div>
        </div>
      </div>
    );
  }

  const hasToken = !!getAuthToken() && !!authUser;

  return (
    <Routes>
      <Route path="/" element={<Navigate to={hasToken ? "/app" : "/login"} replace />} />

      <Route
        path="/login"
        element={authUser ? <Navigate to="/app" replace /> : <LoginPage onLogin={handleLogin} busy={loginBusy} />}
      />

      <Route
        path="/app"
        element={authUser ? <ChatApp authUser={authUser} onLogout={handleLogout} /> : <Navigate to="/login" replace />}
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default AppRouter;
