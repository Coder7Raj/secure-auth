import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { getApiError } from "../../../lib/axios.js";
import { authService } from "../../../services/auth.service.js";
import AuthPageLayout from "../components/AuthPageLayout.jsx";

export default function ResendVerificationPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();

    if (
      !normalizedEmail ||
      normalizedEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      setError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      await authService.resendVerification(normalizedEmail);
      setSubmitted(true);
    } catch (requestError) {
      const apiError = getApiError(requestError);
      setError(
        apiError.message || "Unable to process your request. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <AuthPageLayout>
        <div className="text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={32} />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Check your email
          </h1>

          <p role="status" className="mt-3 text-sm leading-6 text-slate-600">
            If this address belongs to an account that needs verification, a new
            verification link will be sent.
          </p>

          <p className="mt-5 break-all rounded-xl bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
            {email.trim().toLowerCase()}
          </p>

          <Link
            to="/login"
            className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <ArrowLeft size={17} />
            Back to sign in
          </Link>
        </div>
      </AuthPageLayout>
    );
  }

  return (
    <AuthPageLayout>
      <div>
        <div className="mb-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Mail size={24} />
          </div>

          <p className="text-sm font-semibold text-indigo-600">
            EMAIL VERIFICATION
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Resend verification email
          </h1>

          <p className="mt-2 text-sm leading-6 text-slate-500">
            Enter your registered email address to request a new verification
            link.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label
              htmlFor="verification-email"
              className="mb-2 block text-sm font-medium text-slate-700"
            >
              Email address
            </label>

            <input
              id="verification-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError("");
              }}
              placeholder="you@example.com"
              aria-invalid={Boolean(error)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Sending request..." : "Resend verification email"}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-slate-500">
          Already verified?{" "}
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
