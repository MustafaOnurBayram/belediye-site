import { Routes, Route, Navigate } from "react-router-dom";
import AuthForm from "./components/AuthForm";
import GuestRequestForm from "./components/GuestRequestForm";
import MemurPanel from "./pages/MemurPanel";
import AdminPanel from "./pages/AdminPanel";
import ProtectedRoute from "./components/ProtectedRoute";
import StaffRequestForm from "./components/StaffRequestForm";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<AuthForm />} />
      <Route path="/misafir-talep" element={<GuestRequestForm />} />

      <Route
        path="/memur"
        element={
          <ProtectedRoute allow={["memur", "admin"]}>
            <MemurPanel />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute allow={["admin"]}>
            <AdminPanel />
          </ProtectedRoute>
        }
      />
      <Route
        path="/memur/yeni"
        element={
          <ProtectedRoute allow={["memur","admin"]}>
            <StaffRequestForm />
          </ProtectedRoute>
        }
        />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
