import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Nav } from "./components/Nav";
import { Loading, ToastProvider } from "./components/ui";
import { BillUploadPage } from "./pages/BillUpload";
import { CapturePage } from "./pages/Capture";
import { LoginPage, PendingPage, RolePage } from "./pages/Auth";
import { SettingsPage } from "./pages/Settings";
import { BillEntry } from "./pages/owner/BillEntry";
import { OwnerBills } from "./pages/owner/Bills";
import { OwnerHistory } from "./pages/owner/OwnerHistory";
import { OwnerHome } from "./pages/owner/OwnerHome";
import { ReviewPage } from "./pages/owner/Review";
import { TenantBills, TenantHistory, TenantHome } from "./pages/tenant/Tenant";
import { SessionProvider, useSession } from "./session";

function Shell({ role, children }: { role: "owner" | "tenant"; children: ReactNode }) {
  return (
    <div className={`shell ${role}`}>
      <Nav role={role} />
      <main className="main">{children}</main>
    </div>
  );
}

function Gate() {
  const { me, loading } = useSession();
  if (loading) return <Loading full />;
  if (!me)
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  if (!me.role)
    return (
      <Routes>
        <Route path="*" element={<RolePage />} />
      </Routes>
    );
  if (me.status !== "active")
    return (
      <Routes>
        <Route path="/role" element={<RolePage />} />
        <Route path="*" element={<PendingPage />} />
      </Routes>
    );
  const owner = me.role === "owner";
  return (
    <Shell role={me.role}>
      <Routes>
        <Route path="/" element={owner ? <OwnerHome /> : <TenantHome />} />
        <Route path="/capture" element={<CapturePage />} />
        <Route path="/bill-upload" element={<BillUploadPage />} />
        <Route path="/history" element={owner ? <OwnerHistory /> : <TenantHistory />} />
        <Route path="/bills" element={owner ? <OwnerBills /> : <TenantBills />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/role" element={<RolePage />} />
        {owner && <Route path="/bill/:utility/:month" element={<BillEntry />} />}
        {owner && <Route path="/review" element={<ReviewPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <ToastProvider>
          <Gate />
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
  );
}
