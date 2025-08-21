import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { auth, db } from "../firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

export default function ProtectedRoute({ allow = [], children }) {
  const [checking, setChecking] = useState(true);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { setOk(false); setChecking(false); return; }
      const snap = await getDoc(doc(db, "users", user.uid));
      const data = snap.exists() ? snap.data() : {};
      if (data.disabled) { setOk(false); setChecking(false); return; }
      const role = data.role || "memur";
      setOk(allow.length === 0 || allow.includes(role));
      setChecking(false);
    });
    return () => unsub();
  }, [allow]);

  if (checking) return <div style={{ padding: 24 }}>Yükleniyor...</div>;
  if (!ok) return <Navigate to="/" replace />;
  return children;
}
