import { useEffect, useMemo, useState } from "react";
import { auth, db, storage } from "../firebase";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  updateDoc,
  doc,
  where,
  serverTimestamp,
  Timestamp,
  addDoc,
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

const DURUMLAR = ["beklemede", "inceleniyor", "tamamlandı", "reddedildi"];
const ONCELIKLER = ["hepsi", "düşük", "orta", "yüksek"];
const KANALLAR = ["hepsi", "web", "personel"];

export default function MemurPanel() {
  const [kayitlar, setKayitlar] = useState([]);
  const [durumFiltre, setDurumFiltre] = useState("hepsi");
  const [arama, setArama] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);

  // Yeni filtreler
  const [kategoriFiltre, setKategoriFiltre] = useState("hepsi"); // tur
  const [oncelikFiltre, setOncelikFiltre] = useState("hepsi");   // priority
  const [kanalFiltre, setKanalFiltre] = useState("hepsi");       // kanal
  const [tagsFiltreText, setTagsFiltreText] = useState("");      // virgüllü

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [usersMap, setUsersMap] = useState({});
  const [selected, setSelected] = useState(null);
  const [show, setShow] = useState(false);

  const openDetail = (row) => { setSelected(row); setShow(true); };
  const closeDetail = () => { setShow(false); setSelected(null); };

  // Kullanıcı haritası (uid -> kimlik bilgileri)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      const m = {};
      snap.forEach(d => {
        const v = d.data() || {};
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
    return () => unsub();
  }, []);

  // Başvurular (durum + tarih aralığı server-side; diğerleri client-side)
  useEffect(() => {
    const baseRef = collection(db, "basvurular");
    const startTs = startDate ? Timestamp.fromDate(new Date(startDate + "T00:00:00")) : null;
    const endTs   = endDate   ? Timestamp.fromDate(new Date(endDate   + "T23:59:59")) : null;

    let qRef;
    if (durumFiltre === "hepsi") {
      if (startTs && endTs) qRef = query(baseRef, where("createdAt", ">=", startTs), where("createdAt", "<=", endTs), orderBy("createdAt", "desc"));
      else if (startTs && !endTs) qRef = query(baseRef, where("createdAt", ">=", startTs), orderBy("createdAt", "desc"));
      else if (!startTs && endTs) qRef = query(baseRef, where("createdAt", "<=", endTs), orderBy("createdAt", "desc"));
      else qRef = query(baseRef, orderBy("createdAt", "desc"));
    } else {
      if (startTs && endTs) qRef = query(baseRef, where("durum", "==", durumFiltre), where("createdAt", ">=", startTs), where("createdAt", "<=", endTs), orderBy("createdAt", "desc"));
      else if (startTs && !endTs) qRef = query(baseRef, where("durum", "==", durumFiltre), where("createdAt", ">=", startTs), orderBy("createdAt", "desc"));
      else if (!startTs && endTs) qRef = query(baseRef, where("durum", "==", durumFiltre), where("createdAt", "<=", endTs), orderBy("createdAt", "desc"));
      else qRef = query(baseRef, where("durum", "==", durumFiltre), orderBy("createdAt", "desc"));
    }

    const unsub = onSnapshot(qRef, (snap) => {
      setKayitlar(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [durumFiltre, startDate, endDate]);

  const userLabel = (uid) => {
    if (!uid) return "—";
    const u = usersMap[uid];
    if (!u) return uid;
    const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ");
    return name || u.email || uid;
  };

  // İleri filtreler (client-side)
  const filtered = useMemo(() => {
    let rows = kayitlar;

    // Arama
    const s = arama.trim().toLowerCase();
    if (s) rows = rows.filter(k =>
      (k.baslik || "").toLowerCase().includes(s) ||
      (k.aciklama || "").toLowerCase().includes(s) ||
      (k.tur || "").toLowerCase().includes(s) ||
      (k.mahalle || "").toLowerCase().includes(s) ||
      (userLabel(k.assigneeUid) || "").toLowerCase().includes(s) ||
      (k.ticketCode || "").toLowerCase().includes(s)
    );

    // Bana atananlar
    if (onlyMine && auth.currentUser?.uid) {
      rows = rows.filter(k => (k.assigneeUid || "") === auth.currentUser.uid);
    }

    // Kategori
    if (kategoriFiltre !== "hepsi") rows = rows.filter(k => (k.tur || "").toLowerCase() === kategoriFiltre.toLowerCase());
    // Öncelik
    if (oncelikFiltre !== "hepsi") rows = rows.filter(k => (k.priority || "").toLowerCase() === oncelikFiltre.toLowerCase());
    // Kanal
    if (kanalFiltre !== "hepsi") rows = rows.filter(k => (k.kanal || "").toLowerCase() === kanalFiltre.toLowerCase());

    // Etiketler (virgülle; AND)
    const tagTokens = tagsFiltreText.split(",").map(t => t.trim().toLowerCase()).filter(Boolean);
    if (tagTokens.length) {
      rows = rows.filter(k => {
        const tags = Array.isArray(k.tags) ? k.tags.map(x => (x || "").toString().toLowerCase()) : [];
        return tagTokens.every(t => tags.includes(t));
      });
    }

    return rows;
  }, [kayitlar, arama, onlyMine, kategoriFiltre, oncelikFiltre, kanalFiltre, tagsFiltreText]);

  const durumGuncelle = async (row, yeniDurum) => {
    const reason = prompt("Durum değişikliği sebebi (opsiyonel):") || null;
    await updateDoc(doc(db, "basvurular", row.id), {
      durum: yeniDurum,
      updatedAt: serverTimestamp(),
      updatedBy: auth.currentUser?.uid || null,
      lastReason: reason,
    });
    await addDoc(collection(db, "basvurular", row.id, "logs"), {
      from: row.durum || null,
      to: yeniDurum,
      by: auth.currentUser?.uid || null,
      at: serverTimestamp(),
      reason,
    });
  };

  const exportCSV = () => {
    const headers = ["id","ticketCode","tur","baslik","aciklama","mahalle","durum","assignee","priority","kanal","tags","createdAt"];
    const lines = [headers.join(",")];
    filtered.forEach(k=>{
      const created = k.createdAt?.toDate ? k.createdAt.toDate().toISOString() : "";
      const esc = v => `"${(v ?? "").toString().replace(/"/g,'""')}"`;
      lines.push([
        esc(k.id),
        esc(k.ticketCode || ""),
        esc(k.tur),
        esc(k.baslik),
        esc(k.aciklama),
        esc(k.mahalle),
        esc(k.durum),
        esc(userLabel(k.assigneeUid)),
        esc(k.priority || ""),
        esc(k.kanal || ""),
        esc(Array.isArray(k.tags) ? k.tags.join(" | ") : ""),
        esc(created),
      ].join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,"-");
    a.href = url; a.download = `basvurular-${stamp}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div style={{ padding: 24 }}>
      <h2>Memur Paneli</h2>

      {/* FİLTRE ÇUBUĞU */}
      <div style={{ display: "flex", gap: 12, margin: "12px 0", flexWrap: "wrap", alignItems:"center" }}>
        <select value={durumFiltre} onChange={(e) => setDurumFiltre(e.target.value)}>
          <option value="hepsi">Tüm Durumlar</option>
          {DURUMLAR.map(d => <option key={d} value={d}>{d}</option>)}
        </select>

        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} title="Başlangıç tarihi" />
        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} title="Bitiş tarihi" />

        <input placeholder="Başlık/açıklama/mahalle/sorumlu/kod ara…" value={arama} onChange={(e) => setArama(e.target.value)} style={{ flex: 1, minWidth: 220, padding: 8 }} />

        <label style={{ display:"inline-flex", gap:6, alignItems:"center", fontSize:14, color:"#374151" }}>
          <input type="checkbox" checked={onlyMine} onChange={(e)=>setOnlyMine(e.target.checked)} />
          Sadece bana atananlar
        </label>

        <button onClick={()=> (window.location.href="/memur/yeni")} style={btnPrimary}>+ Yeni Başvuru</button>
        <button onClick={exportCSV} style={btnPrimary}>CSV İndir</button>
      </div>

      {/* İLERİ FİLTRELER */}
      <div style={{ display:"flex", gap:12, flexWrap:"wrap", margin:"8px 0 16px" }}>
        <select value={kategoriFiltre} onChange={(e)=>setKategoriFiltre(e.target.value)}>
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

        <select value={oncelikFiltre} onChange={(e)=>setOncelikFiltre(e.target.value)}>
          {ONCELIKLER.map(o => <option key={o} value={o}>{o === "hepsi" ? "Tüm Öncelikler" : o}</option>)}
        </select>

        <select value={kanalFiltre} onChange={(e)=>setKanalFiltre(e.target.value)}>
          {KANALLAR.map(k => <option key={k} value={k}>{k === "hepsi" ? "Tüm Kanallar" : k}</option>)}
        </select>

        <input
          placeholder="Etiket filtre (virgülle: yol, aydınlatma)"
          value={tagsFiltreText}
          onChange={(e)=>setTagsFiltreText(e.target.value)}
          style={{ minWidth: 260, padding: 8 }}
        />
      </div>

      {/* TABLO */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "#f3f4f6" }}>
              <th style={th}>Tür</th>
              <th style={th}>Başlık</th>
              <th style={th}>Açıklama</th>
              <th style={th}>Mahalle</th>
              <th style={th}>Durum</th>
              <th style={th}>Sorumlu</th>
              <th style={th}>Öncelik</th>
              <th style={th}>Kanal</th>
              <th style={th}>Etiketler</th>
              <th style={th}>Oluşturulma</th>
              <th style={th}>İşlem</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((k) => (
              <tr key={k.id} style={{ cursor: "pointer" }} onClick={() => openDetail(k)}>
                <td style={td}>{k.tur || "-"}</td>
                <td style={td}>{k.baslik || "-"}</td>
                <td style={td} title={k.aciklama}>{(k.aciklama || "").slice(0,80)}{(k.aciklama || "").length>80?"…":""}</td>
                <td style={td}>{k.mahalle || "-"}</td>
                <td style={td}><Badge text={k.durum} /></td>
                <td style={td}>{userLabel(k.assigneeUid)}</td>
                <td style={td} title={k.priority || ""}>{k.priority || "-"}</td>
                <td style={td}>{k.kanal || "-"}</td>
                <td style={td}>{Array.isArray(k.tags) && k.tags.length ? k.tags.join(", ") : "-"}</td>
                <td style={td}>{k.createdAt?.toDate ? k.createdAt.toDate().toLocaleString() : "-"}</td>
                <td style={td} onClick={(e)=>e.stopPropagation()}>
                  <select
                    value={k.durum}
                    onChange={(e) => durumGuncelle(k, e.target.value)}
                  >
                    {DURUMLAR.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (<tr><td colSpan={11} style={{ padding:16, textAlign:"center", color:"#6b7280" }}>Kayıt bulunamadı</td></tr>)}
          </tbody>
        </table>
      </div>

      {show && selected && (<DetailModal row={selected} onClose={closeDetail} usersMap={usersMap} />)}
    </div>
  );
}

function DetailModal({ row, onClose, usersMap }) {
  const [loading, setLoading] = useState(false);
  const [newFiles, setNewFiles] = useState([]);
  const [notes, setNotes] = useState([]);
  const [logs, setLogs] = useState([]);
  const [assignee, setAssignee] = useState(row.assigneeUid || "");
  const [noteText, setNoteText] = useState("");

  const handleFiles = (e) => setNewFiles(Array.from(e.target.files || []));

  const userLabel = (uid) => {
    if (!uid) return "—";
    const u = usersMap?.[uid];
    if (!u) return uid;
    const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ");
    return name || u.email || uid;
  };

  // İç notlar
  useEffect(() => {
    const notesRef = collection(db, "basvurular", row.id, "notes");
    const qNotes = query(notesRef, orderBy("createdAt", "desc"));
    const unsub = onSnapshot(qNotes, (snap) => {
      setNotes(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [row.id]);

  // Loglar
  useEffect(() => {
    const logsRef = collection(db, "basvurular", row.id, "logs");
    const qLogs = query(logsRef, orderBy("at", "desc"));
    const unsub = onSnapshot(qLogs, (snap) => {
      setLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [row.id]);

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

  const addNote = async () => {
    const t = (noteText || "").trim();
    if (!t) return;
    await addDoc(collection(db, "basvurular", row.id, "notes"), {
      text: t,
      createdAt: serverTimestamp(),
      createdBy: auth.currentUser?.uid || null,
    });
    setNoteText("");
  };

  const saveAssignee = async () => {
    const prev = row.assigneeUid || null;
    const u = usersMap[assignee] || {};
    const assigneeName = assignee ? (u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || null) : null;

    await updateDoc(doc(db, "basvurular", row.id), {
      assigneeUid: assignee || null,
      assigneeName: assigneeName,
      updatedAt: serverTimestamp(),
      updatedBy: auth.currentUser?.uid || null,
    });
    await addDoc(collection(db, "basvurular", row.id, "logs"), {
      from: row.durum || null,
      to: row.durum || null,
      by: auth.currentUser?.uid || null,
      at: serverTimestamp(),
      reason: `Assignee changed: ${userLabel(prev)} → ${assigneeName || "—"}`,
    });
    alert("Sorumlu güncellendi.");
  };

  const isImage = (type, name) => {
    if ((type || "").startsWith("image/")) return true;
    const lower = (name || "").toLowerCase();
    return /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lower);
  };

  return (
    <div style={modalWrap} onClick={onClose}>
      <div style={modalCard} onClick={(e) => e.stopPropagation()}>
        <div style={{ display:"flex", justifyContent:"space-between", gap:12, marginBottom:8 }}>
          <h3 style={{ margin:0 }}>{row.baslik || "(Başlık yok)"}</h3>
          <button onClick={onClose} style={closeBtn}>✕</button>
        </div>

        <div style={{ color:"#475569", marginBottom:12, display:"grid", gap:4 }}>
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

        {/* Atama Alanı */}
        <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:12, flexWrap:"wrap" }}>
          <b>Sorumlu:</b>
          <select value={assignee} onChange={(e)=>setAssignee(e.target.value)} style={{ padding:8 }}>
            <option value="">— Seçilmemiş —</option>
            {Object.entries(usersMap || {})
              .filter(([uid, u]) => !u.disabled && (u.role === "memur" || u.role === "admin"))
              .map(([uid, u]) => {
                const name = u.fullName || [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email;
                return <option key={uid} value={uid}>{name} ({u.role})</option>;
              })}
          </select>
          <button onClick={saveAssignee} style={btnPrimary}>Kaydet</button>
          <span style={{ color:"#64748b" }}>Şu an: <b>{userLabel(row.assigneeUid)}</b></span>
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

        <div style={{ marginTop:16 }}>
          <b>Durum Logu</b>
          <div style={{ marginTop:8, display:"grid", gap:8 }}>
            {logs.length === 0 && <span style={{ color:"#64748b" }}>Henüz log yok.</span>}
            {logs.map(l => (
              <div key={l.id} style={{ background:"#f9fafb", border:"1px solid #e5e7eb", borderRadius:8, padding:8 }}>
                <div style={{ fontSize:13, color:"#475569", marginBottom:4 }}>
                  {l.at?.toDate ? l.at.toDate().toLocaleString() : "-"}
                </div>
                <div style={{ fontSize:14 }}>
                  <b>{(l.from || "—")} → {(l.to || "—")}</b>
                  <span style={{ color:"#475569" }}> — {userLabel(l.by)}</span>
                  {l.reason ? <div style={{ color:"#334155", marginTop:4 }}>Sebep: {l.reason}</div> : null}
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop:16 }}>
            <b>İç Notlar (Personel)</b>
            <div style={{ marginTop:8, display:"grid", gap:8 }}>
              {notes.length === 0 && <span style={{ color:"#64748b" }}>Henüz iç not yok.</span>}
              {notes.map(n => (
                <div key={n.id} style={{ background:"#f8fafc", border:"1px solid #e5e7eb", borderRadius:8, padding:8 }}>
                  <div style={{ fontSize:13, color:"#475569", marginBottom:4, display:"flex", gap:8, flexWrap:"wrap" }}>
                    <span>{n.createdAt?.toDate ? n.createdAt.toDate().toLocaleString() : "-"}</span>
                    <span style={{ color:"#334155" }}>•</span>
                    <span>{userLabel(n.createdBy)}</span>
                  </div>
                  <div>{n.text}</div>
                </div>
              ))}
            </div>

            <div style={{ display:"flex", gap:8, marginTop:8 }}>
              <input placeholder="İç not ekle…" value={noteText} onChange={(e)=>setNoteText(e.target.value)} style={{ flex:1, padding:8 }} />
              <button onClick={addNote} style={btnPrimary}>Ekle</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const th = { textAlign:"left", padding:10, borderBottom:"1px solid #e5e7eb" };
const td = { padding:10, borderBottom:"1px solid #f1f5f9", verticalAlign:"top" };
const btnPrimary = { padding:"8px 12px", background:"#1e8449", color:"#fff", border:0, borderRadius:8, cursor:"pointer", fontWeight:700 };

function Badge({ text }) {
  const map = { beklemede:"#eab308", inceleniyor:"#3b82f6", tamamlandı:"#16a34a", reddedildi:"#ef4444" };
  return (
    <span style={{ background:`${map[text] || "#94a3b8"}22`, color:map[text] || "#475569", padding:"4px 8px", borderRadius:999, fontSize:12, fontWeight:700, textTransform:"capitalize" }}>
      {text || "-"}
    </span>
  );
}

const modalWrap = { position:"fixed", inset:0, background:"rgba(0,0,0,0.4)", display:"grid", placeItems:"center", padding:16, zIndex:50 };
const modalCard = { width:800, maxWidth:"95vw", background:"#fff", borderRadius:12, padding:16, boxShadow:"0 10px 30px rgba(0,0,0,0.3)" };
const closeBtn = { background:"transparent", border:0, fontSize:20, cursor:"pointer" };
const fileChip = { display:"inline-flex", alignItems:"center", justifyContent:"center", width:64, height:64, background:"#f1f5f9", borderRadius:10, textDecoration:"none", color:"#111827", padding:4, overflow:"hidden", border:"1px solid #e5e7eb" };
