import React, { useState } from "react";
import "./AuthForm.css";
import { useNavigate } from "react-router-dom";
import { auth, db } from "../firebase";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { doc, setDoc, getDoc } from "firebase/firestore";

export default function AuthForm() {
  const navigate = useNavigate();

  const [mode, setMode] = useState("login"); // login | register
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("memur");

  // yeni: ad/soyad
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName]   = useState("");

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const goByRole = (r) => { r === "admin" ? navigate("/admin") : navigate("/memur"); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      if (mode === "login") {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const snap = await getDoc(doc(db, "users", cred.user.uid));
        const data = snap.exists() ? snap.data() : {};
        if (data.disabled) { alert("Hesabınız pasifleştirilmiş."); return; }
        goByRole(data.role || "memur");
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        const fullName = `${firstName || ""} ${lastName || ""}`.trim() || null;

        // Auth profil adı (opsiyonel ama faydalı)
        if (fullName) {
          try { await updateProfile(cred.user, { displayName: fullName }); } catch {}
        }

        await setDoc(doc(db, "users", cred.user.uid), {
          email,
          role,
          disabled: false,
          createdAt: new Date(),
          firstName: firstName || null,
          lastName: lastName || null,
          fullName, // kolay kullanım
        });
        goByRole(role);
      }
    } catch (error) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-container" style={{ backgroundImage: 'url(/images/belediye-bg.jpg)' }}>
      <div className="auth-box">
        <img src="/images/akhisar-logo.png" alt="Akhisar Belediyesi" className="logo" />
        <h2>Akhisar Belediyesi</h2>

        <div className="tabs">
          <button className={`tab ${mode === "login" ? "active" : ""}`} onClick={() => setMode("login")}>Giriş</button>
          <button className={`tab ${mode === "register" ? "active" : ""}`} onClick={() => setMode("register")}>Kayıt Ol</button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === "register" && (
            <>
              <input className="auth-input" placeholder="Ad" value={firstName} onChange={(e)=>setFirstName(e.target.value)} />
              <input className="auth-input" placeholder="Soyad" value={lastName} onChange={(e)=>setLastName(e.target.value)} />
            </>
          )}

          <input type="email" placeholder="E-posta" value={email} onChange={(e) => setEmail(e.target.value)} className="auth-input" required />
          <input type="password" placeholder="Şifre" value={password} onChange={(e) => setPassword(e.target.value)} className="auth-input" required />

          {mode === "register" && (
            <select value={role} onChange={(e) => setRole(e.target.value)} className="auth-input">
              <option value="memur">Memur</option>
              <option value="admin">Müdür (Admin)</option>
            </select>
          )}

          <button type="submit" className="auth-button" disabled={busy}>
            {busy ? "Lütfen bekleyin..." : (mode === "login" ? "Giriş Yap" : "Kayıt Ol")}
          </button>
          {err && <p className="error-text">{err}</p>}
        </form>

        <div className="guest-line">
          <span>Hesabın yok mu?</span>
          <button className="guest-button" onClick={() => window.location.href="/misafir-talep"}>
            Misafir olarak talep oluştur
          </button>
        </div>
      </div>
    </div>
  );
}
