import React, { useState } from "react";

type Props = {
  onLogin: (email: string, password: string) => Promise<void>;
  busy?: boolean;
};

const LoginPage: React.FC<Props> = ({ onLogin, busy }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const canSubmit = !!email.trim() && !!password && !busy;

  return (
    <div className="h-screen w-screen flex items-center justify-center">
      <div className="p-6 rounded-xl border w-[420px] bg-white">
        <div className="text-xl font-semibold mb-1">Sign in</div>
        <div className="text-sm text-gray-600 mb-4">
          Enter your credentials to continue.
        </div>

        <label className="block text-sm font-medium mb-1">Email</label>
        <input
          className="w-full border rounded-lg px-3 py-2 mb-3"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          autoComplete="username"
        />

        <label className="block text-sm font-medium mb-1">Password</label>
        <input
          className="w-full border rounded-lg px-3 py-2 mb-4"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          type="password"
          autoComplete="current-password"
          onKeyDown={(e) => {
            if (e.key === "Enter" && canSubmit) onLogin(email.trim(), password);
          }}
        />

        <button
          className="w-full rounded-lg px-3 py-2 bg-black text-white disabled:opacity-60"
          disabled={!canSubmit}
          onClick={() => onLogin(email.trim(), password)}
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>

        <div className="text-xs text-gray-500 mt-3">
          Backend must support <code>/auth/login</code> and <code>/auth/me</code>.
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
