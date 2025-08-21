import React, { useState } from "react";
import "./GuestRequestForm.css"; // mevcut stilleri kullanıyoruz
import { auth, db, storage } from "../firebase";
import { addDoc, collection, serverTimestamp, updateDoc, doc } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

const KATEGORILER = [
  "Şikâyet", "Talep", "Arıza", "Destek", "Bilgi İsteme",
  "İhbar", "Görüş/Öneri", "Acil Müdahale", "Diğer"
];
const ONCELIKLER = ["düşük", "orta", "yüksek"];

// Basit, okunabilir takip/sicil kodu
function generateTicketCode() {
  const d = new Date();
  const y = String(d.getFullYear()).slice(2);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase(); // 4 karakter
  return `SIC-${y}${m}${day}-${rand}`; // ör: SIC-250821-ABCD
}

export default function StaffRequestForm() {
  const user = auth.currentUser;

  const [tur, setTur] = useState("Şikâyet");
  const [baslik, setBaslik] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [mahalle, setMahalle] = useState("");
  const [oncelik, setOncelik] = useState("orta");
  const [banaAta, setBanaAta] = useState(true);

  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState("");

  const handleFiles = (e) => setFiles(Array.from(e.target.files || []));

  const handleSubmit = async (e) => {
    e.preventDefault(); setOk(""); setBusy(true);
    try {
      // Otomatik sicil/takip kodu üret
      const ticketCode = generateTicketCode();

      // temel kayıt
      const refDoc = await addDoc(collection(db, "basvurular"), {
        tur,
        baslik,
        aciklama,
        mahalle: mahalle || null,
        userId: user?.uid || null,
        createdByEmail: user?.email || null,
        durum: "beklemede",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: user?.uid || null,
        kanal: "personel",
        priority: oncelik,
        // otomatik sicil etiketi:
        ticketCode,
        tags: [ticketCode],
        assigneeUid: banaAta ? (user?.uid || null) : null,
        ekler: [],
      });

      // dosyalar
      const uploads = [];
      for (const f of files) {
        if (f.size > 10 * 1024 * 1024) { // 10MB sınırı (istersen arttır)
          alert(`'${f.name}' 10MB üzeri olduğu için atlandı.`);
          continue;
        }
        const path = `basvurular/${refDoc.id}/ekler/${Date.now()}-${f.name}`;
        const r = ref(storage, path);
        await uploadBytes(r, f);
        const url = await getDownloadURL(r);
        uploads.push({ name: f.name, url, type: f.type || "application/octet-stream", size: f.size || 0, path });
      }
      if (uploads.length) await updateDoc(doc(db, "basvurular", refDoc.id), { ekler: uploads });

      setOk(`Başvuru oluşturuldu. Takip Kodunuz: ${ticketCode}`);
      // form reset
      setTur("Şikâyet"); setBaslik(""); setAciklama(""); setMahalle("");
      setOncelik("orta"); setBanaAta(true); setFiles([]);
      // istersen listeye dön:
      // window.location.href = "/memur";
    } catch (err) {
      alert("Kaydedilirken hata: " + err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="guest-wrap" style={{ backgroundImage: 'url(/images/belediye-bg.jpg)' }}>
      <div className="guest-card">
        <h2>Personel Başvurusu Oluştur</h2>
        <p className="subtitle">Etiket alanı otomatik oluşturulur (sicil/takip kodu).</p>

        <form onSubmit={handleSubmit}>
          <label>Kategori</label>
          <select value={tur} onChange={(e) => setTur(e.target.value)}>
            {KATEGORILER.map(k => <option key={k} value={k}>{k}</option>)}
          </select>

          <label>Başlık</label>
          <input value={baslik} onChange={(e) => setBaslik(e.target.value)} required />

          <label>Açıklama</label>
          <textarea rows={5} value={aciklama} onChange={(e) => setAciklama(e.target.value)} required />

          <div className="row">
            <div className="col">
              <label>Mahalle (opsiyonel)</label>
              <input value={mahalle} onChange={(e) => setMahalle(e.target.value)} />
            </div>
            <div className="col">
              <label>Öncelik</label>
              <select value={oncelik} onChange={(e)=>setOncelik(e.target.value)}>
                {ONCELIKLER.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>

          <label style={{ display:"flex", gap:8, alignItems:"center", marginTop:6 }}>
            <input type="checkbox" checked={banaAta} onChange={(e)=>setBanaAta(e.target.checked)} />
            Bu işi bana ata
          </label>

          <label>Ek dosya / fotoğraf (opsiyonel)</label>
          <input type="file" multiple onChange={handleFiles} />

          <button type="submit" disabled={busy}>{busy ? "Oluşturuluyor..." : "Başvuruyu Oluştur"}</button>
          {ok && <p className="ok">{ok}</p>}
        </form>

        <button className="back" onClick={() => (window.location.href = "/memur")}>← Memur Paneline Dön</button>
      </div>
    </div>
  );
}
