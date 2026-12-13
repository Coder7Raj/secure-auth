import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import LoginPage from "./features/auth/pages/LoginPage";
import RegisterPage from "./features/auth/pages/RegisterPage";
import VerifyEmailPage from "./features/auth/pages/VerifyEmailPage";

// function LoginPlaceholder() {
//   return (
//     <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
//         <h1 className="text-2xl font-bold text-slate-900">Login page</h1>
//         <p className="mt-2 text-sm text-slate-500">
//           Coming in the next milestone.
//         </p>
//       </div>
//     </main>
//   );
// }

function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50">
      <h1 className="text-3xl font-bold text-slate-900">404</h1>
      <p className="mt-2 text-slate-500">Page not found.</p>
      <a href="/register" className="mt-4 text-indigo-600 hover:underline">
        Go to registration
      </a>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/register" replace />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
