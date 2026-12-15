import { CheckCircle2, Eye, EyeOff, XCircle } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { getApiError } from "../../../lib/axios";
import { authService } from "../../../services/auth.service";
import AuthPageLayout from "../components/AuthPageLayout.jsx";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);

  const validToken = Boolean(token && TOKEN_PATTERN.test(token));

  function validate() {
    const nextErrors = {};

    if (password.length < 12 || password.length > 128) {
      nextErrors.password = "Password must contain 12–128 characters.";
    }

    if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    return nextErrors;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const validationErrors = validate();

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setLoading(true);
    setErrors({});
    setMessage("");

    try {
      await authService.resetPassword(token, password);
      setResetComplete(true);
    } catch (requestError) {
      const apiError = getApiError(requestError);
      const fieldErrors = {};

      for (const item of apiError.errors) {
        if (item.field) {
          fieldErrors[item.field] = item.message;
        }
      }

      setErrors(fieldErrors);
      setMessage(apiError.message);
    } finally {
      setLoading(false);
    }
  }

  if (!validToken) {
    return (
      <AuthPageLayout>
        <div className="text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <XCircle size={32} />
          </div>

          <h1 className="text-2xl font-bold text-slate-900">
            Invalid reset link
          </h1>

          <p className="mt-3 text-sm leading-6 text-slate-600">
            This password reset link is invalid or incomplete. Please request a
            new one.
          </p>

          <Link
            to="/forgot-password"
            className="mt-7 inline-flex w-full justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Request a new reset link
          </Link>
        </div>
      </AuthPageLayout>
    );
  }

  if (resetComplete) {
    return (
      <AuthPageLayout>
        <div className="text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={32} />
          </div>

          <h1 className="text-2xl font-bold text-slate-900">
            Password reset successful
          </h1>

          <p role="status" className="mt-3 text-sm leading-6 text-slate-600">
            Your password has been updated. Please sign in using your new
            password.
          </p>

          <Link
            to="/login"
            className="mt-7 inline-flex w-full justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Continue to sign in
          </Link>
        </div>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout>
      <div>
        <div className="mb-8">
          <p className="text-sm font-semibold text-indigo-600">
            ACCOUNT RECOVERY
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Set a new password
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Choose a strong password that you don't use for another account.
          </p>
        </div>

        {message && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <PasswordField
            label="New password"
            name="password"
            value={password}
            onChange={(value) => {
              setPassword(value);
              setErrors((previous) => ({
                ...previous,
                password: "",
                confirmPassword: "",
              }));
              setMessage("");
            }}
            error={errors.password}
            visible={showPassword}
            onToggle={() => setShowPassword((value) => !value)}
          />

          <PasswordField
            label="Confirm new password"
            name="confirmPassword"
            value={confirmPassword}
            onChange={(value) => {
              setConfirmPassword(value);
              setErrors((previous) => ({
                ...previous,
                confirmPassword: "",
              }));
              setMessage("");
            }}
            error={errors.confirmPassword}
            visible={showConfirmPassword}
            onToggle={() => setShowConfirmPassword((value) => !value)}
          />

          <p className="text-xs leading-5 text-slate-500">
            Your password must contain between 12 and 128 characters.
          </p>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Updating password..." : "Reset password"}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-slate-500">
          Remember your password?{" "}
          <Link
            to="/login"
            className="font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Sign in
          </Link>
        </p>
      </div>
    </AuthPageLayout>
  );
}

function PasswordField({
  label,
  name,
  value,
  onChange,
  error,
  visible,
  onToggle,
}) {
  return (
    <div>
      <label
        htmlFor={name}
        className="mb-2 block text-sm font-medium text-slate-700"
      >
        {label}
      </label>

      <div className="relative">
        <input
          id={name}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="new-password"
          maxLength={128}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${name}-error` : undefined}
          placeholder="At least 12 characters"
          className={`w-full rounded-xl border px-3.5 py-3 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 ${
            error
              ? "border-red-300 focus:border-red-500 focus:ring-red-100"
              : "border-slate-200 focus:border-indigo-500 focus:ring-indigo-100"
          }`}
        />

        <button
          type="button"
          onClick={onToggle}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>

      {error && (
        <p id={`${name}-error`} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
