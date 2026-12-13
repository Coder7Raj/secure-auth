import { CheckCircle2, LoaderCircle, Mail, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getApiError } from "../../../lib/axios";
import { authService } from "../../../services/auth.service";

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const requestStarted = useRef(false);

  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("We're verifying your email address.");

  useEffect(() => {
    if (requestStarted.current) return;
    requestStarted.current = true;

    async function verify() {
      if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        setStatus("error");
        setMessage("The verification link is invalid or incomplete.");
        return;
      }

      try {
        await authService.verifyEmail(token);
        setStatus("success");
        setMessage("Your email address has been verified successfully.");
      } catch (error) {
        const apiError = getApiError(error);
        setStatus("error");
        setMessage(apiError.message || "Unable to verify your email.");
      }
    }

    verify();
  }, [token]);

  const isSuccess = status === "success";
  const isLoading = status === "loading";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-50">
          {isLoading && (
            <LoaderCircle className="animate-spin text-indigo-600" size={32} />
          )}
          {isSuccess && <CheckCircle2 className="text-emerald-600" size={32} />}
          {status === "error" && <XCircle className="text-red-600" size={32} />}
        </div>

        <h1 className="text-2xl font-bold text-slate-900">
          {isLoading
            ? "Verifying your email"
            : isSuccess
              ? "Email verified!"
              : "Verification failed"}
        </h1>

        <p role="status" className="mt-3 text-sm leading-6 text-slate-600">
          {message}
        </p>

        {isSuccess ? (
          <Link
            to="/login"
            className="mt-7 inline-flex w-full justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Continue to sign in
          </Link>
        ) : status === "error" ? (
          <div className="mt-7 space-y-3">
            <Link
              to="/resend-verification"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Mail size={17} />
              Request a new verification email
            </Link>

            <Link
              to="/register"
              className="block text-sm font-medium text-slate-600 hover:text-indigo-600"
            >
              Back to registration
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}
