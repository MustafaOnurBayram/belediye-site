import { useEffect, useMemo, useState } from "react";
import { db, storage } from "../firebase";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  doc,
  serverTimestamp,
  addDoc,
} from "firebase/firestore";
import { getAuth, sendPasswordResetEmail } from "firebase/auth";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

const DURUMLAR = ["beklemede", "inceleniyor", "tamamlandı", "reddedildi"];
const ONCELIKLER = ["hepsi", "düşük", "orta", "yüksek"];
const KANALLAR = ["hepsi", "web", "personel"];

export default function AdminPanel() {
  // ---- Kullanıcı Yönetimi ----
  const [users, setUsers] = useState([]);
  const [qText, setQText] = useState("");
  const [qRole, setQRole] = useState("hepsi");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) => setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
    return () => unsub();
  }, []);

  const filteredUsers = useMemo(() => {
    const s = qText.trim().toLowerCase();
    return users.filter(u => {
      const name = (u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "").toLowerCase();
      const rOK = qRole === "hepsi" ? true : (u.role || "") === qRole;
      const tOK = !s || (u.email || "").toLowerCase().includes(s) || (u.role || "").toLowerCase().includes(s) || name.includes(s);
      return rOK && tOK;
    });
  }, [users, qText, qRole]);

  const setRole = async (uid, role) => {
    setBusy(uid+role); try { await updateDoc(doc(db, "users", uid), { role }); } finally { setBusy(""); }
  };

  const toggleDisabled = async (uid, curr) => {
    setBusy(uid+"toggle"); try { await updateDoc(doc(db, "users", uid), { disabled: !curr }); } finally { setBusy(""); }
  };

  const resetPassword = async (email) => {
    if (!email) return alert("Kullanıcının e-postası yok.");
    try { await sendPasswordResetEmail(getAuth(), email); alert("Şifre sıfırlama e-postası gönderildi: " + email); }
    catch(e){ alert("Gönderilemedi: " + e.message); }
  };

  const formatDate = (v) => { try { const d = v?.toDate ? v.toDate() : (v instanceof Date ? v : null); return d ? d.toLocaleString() : "-"; } catch { return "-"; } };

  const exportCSVUsers = () => {
    const headers = ["uid","email","adSoyad","role","disabled","createdAt"];
    const lines = [headers.join(",")];
    filteredUsers.forEach(u=>{
      const created = u.createdAt?.toDate ? u.createdAt.toDate().toISOString() : (u.createdAt instanceof Date ? u.createdAt.toISOString() : "");
      const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ");
      const esc = v => `"${(v ?? "").toString().replace(/"/g,'""')}"`;
      lines.push([esc(u.id),esc(u.email),esc(name),esc(u.role),esc(!!u.disabled),esc(created)].join(","));
    });
    const blob = new Blob([lines.join("\n")], { type:"text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,"-");
    a.href = url; a.download = `kullanicilar-${stamp}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  // ---- Başvurular ----
  const [tickets, setTickets] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [tqStatus, setTqStatus] = useState("hepsi");
  const [tqText, setTqText] = useState("");

  // İleri filtreler
  const [tqCategory, setTqCategory] = useState("hepsi"); // tur
  const [tqPriority, setTqPriority] = useState("hepsi"); // priority
  const [tqChannel, setTqChannel] = useState("hepsi");   // kanal
  const [tqTagsText, setTqTagsText] = useState("");      // virgüllü

  // Detay modal
  const [selected, setSelected] = useState(null);
  const [show, setShow] = useState(false);
  const openDetail = (row) => { setSelected(row); setShow(true); };
  const closeDetail = () => { setSelected(null); setShow(false); };

  useEffect(() => {
    const unsubU = onSnapshot(collection(db, "users"), (snap) => {
      const m = {};
      snap.forEach(d => { const v = d.data() || {};
        m[d.id] = {
          email: v.email || "-",
          role: v.role || "memur",
          disabled: !!v.disabled,
          firstName: v.firstName || null,
          lastName: v.lastName || null,
          fullName: v.fullName || null,
        };
      });
      setUsersMap(m);
    });
    const q = query(collection(db, "basvurular"), orderBy("createdAt", "desc"));
    const unsubT = onSnapshot(q, (snap) => setTickets(snap.docs.map(d => ({ id: d.id, ...d.data() }))));

    return () => { unsubU(); unsubT(); };
  }, []);

  const userLabel = (uid) => {
    if (!uid) return "—";
    const u = usersMap[uid];
    if (!u) return uid;
    const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ");
    return name || u.email || uid;
  };

  const filteredTickets = useMemo(() => {
    let rows = tickets;

    // Durum
    if (tqStatus !== "hepsi") rows = rows.filter(t => (t.durum || "") === tqStatus);

    // Arama
    const s = tqText.trim().toLowerCase();
    if (s) rows = rows.filter(t =>
      (t.baslik || "").toLowerCase().includes(s) ||
      (t.aciklama || "").toLowerCase().includes(s) ||
      (t.tur || "").toLowerCase().includes(s) ||
      (t.mahalle || "").toLowerCase().includes(s) ||
      (userLabel(t.assigneeUid) || "").toLowerCase().includes(s) ||
      (t.ticketCode || "").toLowerCase().includes(s)
    );

    // Kategori
    if (tqCategory !== "hepsi") rows = rows.filter(t => (t.tur || "").toLowerCase() === tqCategory.toLowerCase());
    // Öncelik
    if (tqPriority !== "hepsi") rows = rows.filter(t => (t.priority || "").toLowerCase() === tqPriority.toLowerCase());
    // Kanal
    if (tqChannel !== "hepsi") rows = rows.filter(t => (t.kanal || "").toLowerCase() === tqChannel.toLowerCase());
    // Etiketler (AND)
    const tagTokens = tqTagsText.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
    if (tagTokens.length) {
      rows = rows.filter(t => {
        const tags = Array.isArray(t.tags) ? t.tags.map(x => (x || "").toString().toLowerCase()) : [];
        return tagTokens.every(x => tags.includes(x));
      });
    }

    return rows;
  }, [tickets, tqStatus, tqText, tqCategory, tqPriority, tqChannel, tqTagsText]);

  const reassign = async (ticketId, assigneeUid) => {
    const u = usersMap[assigneeUid] || {};
    const assigneeName = assigneeUid ? (u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || null) : null;

    await updateDoc(doc(db, "basvurular", ticketId), {
      assigneeUid: assigneeUid || null,
      assigneeName,
      updatedAt: serverTimestamp(),
      updatedBy: getAuth().currentUser?.uid || null,
    });
    alert("Atama güncellendi.");
  };

  const changeStatus = async (row, yeniDurum) => {
    const reason = prompt("Durum değişikliği sebebi (opsiyonel):") || null;
    await updateDoc(doc(db, "basvurular", row.id), {
      durum: yeniDurum,
      updatedAt: serverTimestamp(),
      updatedBy: getAuth().currentUser?.uid || null,
      lastReason: reason,
    });
    await addDoc(collection(db, "basvurular", row.id, "logs"), {
      from: row.durum || null,
      to: yeniDurum,
      by: getAuth().currentUser?.uid || null,
      at: serverTimestamp(),
      reason,
    });
  };

  const exportCSVTickets = () => {
    const headers = ["id","ticketCode","tur","baslik","durum","assignee","priority","kanal","tags","createdAt"];
    const lines = [headers.join(",")];
    filteredTickets.forEach(t=>{
      const created = t.createdAt?.toDate ? t.createdAt.toDate().toISOString() : "";
      const esc = v => `"${(v ?? "").toString().replace(/"/g,'""')}"`;
      lines.push([
        esc(t.id),
        esc(t.ticketCode || ""),
        esc(t.tur),
        esc(t.baslik),
        esc(t.durum),
        esc(userLabel(t.assigneeUid)),
        esc(t.priority || ""),
        esc(t.kanal || ""),
        esc(Array.isArray(t.tags) ? t.tags.join(" | ") : ""),
        esc(created),
      ].join(","));
    });
    const blob = new Blob([lines.join("\n")], { type:"text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,"-");
    a.href = url; a.download = `basvurular-${stamp}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div style={{ padding: 24 }}>
      <h2>Müdür (Admin) Paneli</h2>
      <p style={{ color:"#64748b" }}>Kullanıcı yönetimi + başvuru atamaları ve durum güncellemeleri (satıra tıklayınca detay açılır).</p>

      {/* USERS */}
      <div style={{ display:"flex", gap:12, flexWrap:"wrap", margin:"12px 0" }}>
        <select value={qRole} onChange={(e)=>setQRole(e.target.value)}>
          <option value="hepsi">Tüm Roller</option>
          <option value="memur">Memur</option>
          <option value="admin">Admin</option>
        </select>
        <input placeholder="Ad soyad / email / rol ara…" value={qText} onChange={(e)=>setQText(e.target.value)} style={{ flex:1, minWidth:220, padding:8 }} />
        <button onClick={exportCSVUsers} style={btnPrimary}>Kullanıcıları CSV İndir</button>
      </div>

      <div style={{ overflowX:"auto", marginBottom:30 }}>
        <table style={{ width:"100%", borderCollapse:"collapse" }}>
          <thead>
            <tr style={{ background:"#f3f4f6" }}>
              <th style={th}>Ad Soyad</th>
              <th style={th}>Email</th>
              <th style={th}>Rol</th>
              <th style={th}>Durum</th>
              <th style={th}>Oluşturulma</th>
              <th style={th}>İşlemler</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map(u=>{
              const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || "-";
              return (
                <tr key={u.id}>
                  <td style={td}>{name}</td>
                  <td style={td}>{u.email||"-"}</td>
                  <td style={td}><b style={{textTransform:"capitalize"}}>{u.role||"-"}</b></td>
                  <td style={td}>{u.disabled ? "Pasif" : "Aktif"}</td>
                  <td style={td}>{formatDate(u.createdAt)}</td>
                  <td style={td}>
                    <button style={btn} onClick={()=>setRole(u.id,"memur")} disabled={busy===u.id+"memur"}>{busy===u.id+"memur"?"Kaydediliyor…":"Memur yap"}</button>
                    <button style={{...btn, background:"#1e40af"}} onClick={()=>setRole(u.id,"admin")} disabled={busy===u.id+"admin"}>{busy===u.id+"admin"?"Kaydediliyor…":"Admin yap"}</button>
                    <button style={{...btn, background:u.disabled?"#16a34a":"#ef4444"}} onClick={()=>toggleDisabled(u.id,!!u.disabled)} disabled={busy===u.id+"toggle"}>{busy===u.id+"toggle"?"Kaydediliyor…":(u.disabled?"Aktifleştir":"Pasifleştir")}</button>
                    <button style={{...btn, background:"#6b21a8"}} onClick={()=>resetPassword(u.email)}>Şifre sıfırla e-postası</button>
                  </td>
                </tr>
              );
            })}
            {filteredUsers.length===0 && (<tr><td colSpan={6} style={{padding:16, textAlign:"center", color:"#6b7280"}}>Kayıt bulunamadı</td></tr>)}
          </tbody>
        </table>
      </div>

      {/* TICKETS */}
      <h3>Başvurular — Kim hangi işe bakıyor?</h3>

      {/* FİLTRE ÇUBUĞU */}
      <div style={{ display:"flex", gap:12, flexWrap:"wrap", margin:"12px 0" }}>
        <select value={tqStatus} onChange={(e)=>setTqStatus(e.target.value)}>
          <option value="hepsi">Tüm Durumlar</option>
          {DURUMLAR.map(d => <option key={d} value={d}>{d}</option>)}
        </select>

        <input placeholder="Başlık/açıklama/mahalle/sorumlu/kod ara…" value={tqText} onChange={(e)=>setTqText(e.target.value)} style={{ flex:1, minWidth:260, padding:8 }} />
        <button onClick={exportCSVTickets} style={btnPrimary}>Başvuruları CSV İndir</button>
      </div>

      {/* İLERİ FİLTRELER */}
      <div style={{ display:"flex", gap:12, flexWrap:"wrap", margin:"8px 0 16px" }}>
        <select value={tqCategory} onChange={(e)=>setTqCategory(e.target.value)}>
          <option value="hepsi">Tüm Kategoriler</option>
          <option>Şikâyet</option>
          <option>Talep</option>
          <option>Öneri</option>
          <option>Arıza Bildirimi</option>
          <option>Destek Talebi</option>
          <option>Bilgi İsteme</option>
          <option>Etkinlik Başvurusu</option>
          <option>Çevre/Temizlik Talebi</option>
          <option>İmar/İnşaat Bildirimi</option>
          <option>Ulaşım/Trafik Talebi</option>
          <option>Hayvan Hakları/Veterinerlik</option>
          <option>Acil Durum Bildirimi</option>
          <option>Diğer</option>
        </select>

        <select value={tqPriority} onChange={(e)=>setTqPriority(e.target.value)}>
          {ONCELIKLER.map(o => <option key={o} value={o}>{o === "hepsi" ? "Tüm Öncelikler" : o}</option>)}
        </select>

        <select value={tqChannel} onChange={(e)=>setTqChannel(e.target.value)}>
          {KANALLAR.map(k => <option key={k} value={k}>{k === "hepsi" ? "Tüm Kanallar" : k}</option>)}
        </select>

        <input
          placeholder="Etiket filtre (virgülle: yol, aydınlatma)"
          value={tqTagsText}
          onChange={(e)=>setTqTagsText(e.target.value)}
          style={{ minWidth: 260, padding: 8 }}
        />
      </div>

      <div style={{ overflowX:"auto" }}>
        <table style={{ width:"100%", borderCollapse:"collapse" }}>
          <thead>
            <tr style={{ background:"#f3f4f6" }}>
              <th style={th}>Tür</th>
              <th style={th}>Başlık</th>
              <th style={th}>Durum</th>
              <th style={th}>Sorumlu</th>
              <th style={th}>Öncelik</th>
              <th style={th}>Kanal</th>
              <th style={th}>Etiketler</th>
              <th style={th}>Oluşturulma</th>
              <th style={th}>Yeniden Ata</th>
              <th style={th}>Durum Değiştir</th>
            </tr>
          </thead>
          <tbody>
            {filteredTickets.map(t => (
              <tr key={t.id} style={{ cursor:"pointer" }} onClick={()=>openDetail(t)}>
                <td style={td}>{t.tur || "-"}</td>
                <td style={td} title={t.aciklama}>{(t.baslik || "-")}</td>
                <td style={td}><Badge text={t.durum} /></td>
                <td style={td}>{userLabel(t.assigneeUid)}</td>
                <td style={td}>{t.priority || "-"}</td>
                <td style={td}>{t.kanal || "-"}</td>
                <td style={td}>{Array.isArray(t.tags) && t.tags.length ? t.tags.join(", ") : "-"}</td>
                <td style={td}>{t.createdAt?.toDate ? t.createdAt.toDate().toLocaleString() : "-"}</td>
                <td style={td} onClick={(e)=>e.stopPropagation()}>
                  <AssigneePicker usersMap={usersMap} current={t.assigneeUid || ""} onSave={(uid)=>reassign(t.id, uid)} />
                </td>
                <td style={td} onClick={(e)=>e.stopPropagation()}>
                  <select value={t.durum || "beklemede"} onChange={(e)=>changeStatus(t, e.target.value)} style={{ padding:6 }}>
                    {DURUMLAR.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {filteredTickets.length===0 && (<tr><td colSpan={10} style={{padding:16, textAlign:"center", color:"#6b7280"}}>Kayıt bulunamadı</td></tr>)}
          </tbody>
        </table>
      </div>

      {show && selected && (
        <DetailModalAdmin
          row={selected}
          onClose={closeDetail}
          usersMap={usersMap}
          onChangeStatus={changeStatus}
          onReassign={reassign}
        />
      )}
    </div>
  );
}

function AssigneePicker({ usersMap, current, onSave }) {
  const [val, setVal] = useState(current);
  return (
    <div style={{ display:"flex", gap:6 }}>
      <select value={val} onChange={e=>setVal(e.target.value)} style={{ padding:6 }}>
        <option value="">— Seçilmemiş —</option>
        {Object.entries(usersMap || {})
          .filter(([uid, u]) => !u.disabled && (u.role === "memur" || u.role === "admin"))
          .map(([uid, u]) => {
            const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email;
            return <option key={uid} value={uid}>{name} ({u.role})</option>;
          })}
      </select>
      <button onClick={()=>onSave(val)} style={btnMini}>Kaydet</button>
    </div>
  );
}

function DetailModalAdmin({ row, onClose, usersMap, onChangeStatus, onReassign }) {
  const [assignee, setAssignee] = useState(row.assigneeUid || "");
  const [newFiles, setNewFiles] = useState([]);
  const [loading, setLoading] = useState(false);

  const userLabel = (uid) => {
    if (!uid) return "—";
    const u = usersMap?.[uid];
    if (!u) return uid;
    const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ");
    return name || u.email || uid;
  };

  const handleFiles = (e) => setNewFiles(Array.from(e.target.files || []));

  const isImage = (type, name) => {
    if ((type || "").startsWith("image/")) return true;
    const lower = (name || "").toLowerCase();
    return /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lower);
  };

  const uploadNewFiles = async () => {
    if (!newFiles.length) return;
    setLoading(true);
    try {
      const added = [];
      for (const f of newFiles) {
        const path = `basvurular/${row.id}/ekler/${Date.now()}-${f.name}`;
        const r = ref(storage, path);
        await uploadBytes(r, f);
        const url = await getDownloadURL(r);
        added.push({ name: f.name, url, type: f.type || "application/octet-stream", size: f.size || 0, path });
      }
      const curr = Array.isArray(row.ekler) ? row.ekler : [];
      await updateDoc(doc(db, "basvurular", row.id), { ekler: [...curr, ...added] });
      alert("Ek(ler) yüklendi.");
      setNewFiles([]);
    } catch (e) { alert("Yükleme hatası: " + e.message); }
    finally { setLoading(false); }
  };

  return (
    <div style={modalWrap} onClick={onClose}>
      <div style={modalCard} onClick={(e) => e.stopPropagation()}>
        <div style={{ display:"flex", justifyContent:"space-between", gap:12, marginBottom:8 }}>
          <h3 style={{ margin:0 }}>{row.baslik || "(Başlık yok)"}</h3>
          <button onClick={onClose} style={closeBtn}>✕</button>
        </div>

        <div style={{ color:"#475569", display:"grid", gap:6, marginBottom:12 }}>
          <div><b>Takip Kodu:</b> {row.ticketCode || "-"}</div>
          <div><b>Tür:</b> {row.tur || "-"}</div>
          <div><b>Öncelik:</b> {row.priority || "-"}</div>
          <div><b>Kanal:</b> {row.kanal || "-"}</div>
          <div><b>Etiketler:</b> {Array.isArray(row.tags) && row.tags.length ? row.tags.join(", ") : "-"}</div>
          <div><b>Mahalle:</b> {row.mahalle || "-"}</div>
          <div><b>İletişim:</b> {row.iletisim || "-"}</div>
          <div><b>Ad Soyad:</b> {row.adSoyad || "-"}</div>
          <div><b>Açıklama:</b> {row.aciklama || "-"}</div>
          <div><b>Durum:</b> <Badge text={row.durum} /></div>
          <div><b>Sorumlu:</b> {userLabel(row.assigneeUid)}</div>
          <div><b>Oluşturulma:</b> {row.createdAt?.toDate ? row.createdAt.toDate().toLocaleString() : "-"}</div>
        </div>

        {/* Durum & Atama */}
        <div style={{ display:"flex", gap:12, flexWrap:"wrap", alignItems:"center", marginBottom:12 }}>
          <div style={{ display:"flex", gap:8, alignItems:"center" }}>
            <b>Durumu değiştir:</b>
            <select value={row.durum || "beklemede"} onChange={(e)=>onChangeStatus(row, e.target.value)} style={{ padding:6 }}>
              {DURUMLAR.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div style={{ display:"flex", gap:8, alignItems:"center" }}>
            <b>Yeniden ata:</b>
            <select value={assignee} onChange={(e)=>setAssignee(e.target.value)} style={{ padding:6 }}>
              <option value="">— Seçilmemiş —</option>
              {Object.entries(usersMap || {})
                .filter(([uid, u]) => !u.disabled && (u.role === "memur" || u.role === "admin"))
                .map(([uid, u]) => {
                  const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email;
                  return <option key={uid} value={uid}>{name} ({u.role})</option>;
                })}
            </select>
            <button onClick={()=>onReassign(row.id, assignee)} style={btnPrimary}>Kaydet</button>
          </div>
        </div>

        <div style={{ marginBottom:14 }}>
          <b>Ekler:</b>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap", marginTop:8 }}>
            {(row.ekler || []).length === 0 && <span style={{ color:"#64748b" }}>Ek yok</span>}
            {(row.ekler || []).map((e, i) => (
              <a key={i} href={e.url} target="_blank" rel="noreferrer" style={fileChip}>
                {isImage(e.type, e.name)
                  ? <img src={e.url} alt={e.name} style={{ width:56, height:56, objectFit:"cover", borderRadius:8 }} />
                  : <span style={{ fontSize:12, fontWeight:700 }}>{e.name}</span>}
              </a>
            ))}
          </div>
        </div>

        <div style={{ display:"flex", gap:8, alignItems:"center" }}>
          <input type="file" multiple onChange={handleFiles} />
          <button onClick={uploadNewFiles} disabled={loading || !newFiles.length} style={btnPrimary}>
            {loading ? "Yükleniyor..." : "Ek Yükle"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Badge({ text }) {
  const map = { beklemede:"#eab308", inceleniyor:"#3b82f6", tamamlandı:"#16a34a", reddedildi:"#ef4444" };
  return (
    <span style={{ background:`${map[text] || "#94a3b8"}22`, color:map[text] || "#475569", padding:"4px 8px", borderRadius:999, fontSize:12, fontWeight:700, textTransform:"capitalize" }}>
      {text || "-"}
    </span>
  );
}

const th = { textAlign:"left", padding:10, borderBottom:"1px solid #e5e7eb" };
const td = { padding:10, borderBottom:"1px solid #f1f5f9" };
const btn = { padding:"6px 10px", marginRight:8, background:"#0f766e", color:"#fff", border:0, borderRadius:8, cursor:"pointer", fontWeight:700 };
const btnPrimary = { padding:"8px 12px", background:"#1e8449", color:"#fff", border:0, borderRadius:8, cursor:"pointer", fontWeight:700 };
const btnMini = { padding:"6px 10px", background:"#1e40af", color:"#fff", border:0, borderRadius:8, cursor:"pointer", fontWeight:700 };

const modalWrap = { position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", display:"grid", placeItems:"center", padding:16, zIndex:50 };
const modalCard = { width:800, maxWidth:"95vw", background:"#fff", borderRadius:12, padding:16, boxShadow:"0 10px 30px rgba(0,0,0,0.3)" };
const closeBtn = { background:"transparent", border:0, fontSize:20, cursor:"pointer" };
const fileChip = { display:"inline-flex", alignItems:"center", justifyContent:"center", width:64, height:64, background:"#f1f5f9", borderRadius:10, textDecoration:"none", color:"#111827", padding:4, overflow:"hidden", border:"1px solid #e5e7eb" };
