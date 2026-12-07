import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { Compass } from "lucide-react";
import { AuthProvider, ToastProvider, useAuth } from "@/components/providers";
import { AppShell, BrandMark } from "@/components/shell";
import { ButtonLink, EmptyState } from "@/components/ui";
import type { Role } from "@/lib/types";
import LandingPage from "@/pages/landing";
import LoginPage from "@/pages/login";
import DashboardPage from "@/pages/dashboard";
import BriefsPage from "@/pages/briefs";
import BriefDetailPage from "@/pages/brief-detail";
import BriefEditorPage from "@/pages/brief-editor";
import ProjectsPage from "@/pages/projects";
import ProjectDetailPage from "@/pages/project-detail";
import ReviewsPage from "@/pages/reviews";
import PortfolioPage from "@/pages/portfolio";
import PublicCasePage, { ShowcasePage } from "@/pages/public-portfolio";
import OpportunitiesPage from "@/pages/opportunities";
import AdminPage from "@/pages/admin";
import SettingsPage from "@/pages/settings";
import "@/app/styles.css";

function Loading() {
  return <div className="center-screen"><div className="loader-brand"><BrandMark /><span>Loading your workspace…</span></div></div>;
}

/** Requires a session. Onboarding users finish their profile first; pending users see limited screens. */
function Protected() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.status === "onboarding") return <Navigate to="/login" replace />;
  const pendingAllowed = ["/dashboard", "/settings"];
  if (user.status !== "active" && !pendingAllowed.includes(location.pathname)) return <Navigate to="/dashboard" replace />;
  return <AppShell><Outlet /></AppShell>;
}

/** Hides screens from roles that can't use them (the API enforces the same rules). */
function RoleGate({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

function NotFound() {
  return (
    <div className="center-screen">
      <div className="card" style={{ maxWidth: 480, width: "100%" }}>
        <EmptyState icon={<Compass />} title="This page doesn't exist" description="The link may be outdated, or the record may have been removed." action={<ButtonLink to="/">Go home</ButtonLink>} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/showcase" element={<ShowcasePage />} />
            <Route path="/p/:slug" element={<PublicCasePage />} />
            <Route element={<Protected />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/briefs" element={<BriefsPage />} />
              <Route path="/briefs/:id" element={<BriefDetailPage />} />
              <Route element={<RoleGate roles={["partner", "admin"]} />}>
                <Route path="/briefs/new" element={<BriefEditorPage />} />
                <Route path="/briefs/:id/edit" element={<BriefEditorPage />} />
              </Route>
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:id" element={<ProjectDetailPage />} />
              <Route path="/opportunities" element={<OpportunitiesPage />} />
              <Route element={<RoleGate roles={["reviewer", "partner", "admin"]} />}>
                <Route path="/reviews" element={<ReviewsPage />} />
              </Route>
              <Route element={<RoleGate roles={["student"]} />}>
                <Route path="/portfolio" element={<PortfolioPage />} />
              </Route>
              <Route element={<RoleGate roles={["admin"]} />}>
                <Route path="/admin" element={<AdminPage />} />
              </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
