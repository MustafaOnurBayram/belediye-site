import React, { useState } from "react";
import "./GuestRequestForm.css";
import { db, storage } from "../firebase";
import { addDoc, collection, serverTimestamp, updateDoc, doc } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

// Vatandaş için geniş kategori listesi
const KATEGORILER = [
  "Şikâyet",
  "Talep",
  "Öneri",
  "Arıza Bildirimi",
  "Destek Talebi",
  "Bilgi İsteme",
  "Etkinlik Başvurusu",
  "Çevre/Temizlik Talebi",
  "İmar/İnşaat Bildirimi",
  "Ulaşım/Trafik Talebi",
  "Hayvan Hakları/Veterinerlik",
  "Acil Durum Bildirimi",
  "Diğer"
];

// Öncelik seçenekleri (memurlar ile aynı mantık)
const ONCELIKLER = ["düşük", "orta", "yüksek"];

// Basit, okunabilir bir takip/sicil kodu üretici
function generateTicketCode() {
  const d = new Date();
  const y = String(d.getFullYear()).slice(2);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase(); // 4 karakter
  return `SIC-${y}${m}${day}-${rand}`; // ör: SIC-2508XX-ABCD
}

export default function GuestRequestForm() {
  const [tur, setTur] = useState("Şikâyet");
  const [baslik, setBaslik] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [adSoyad, setAdSoyad] = useState("");
  const [iletisim, setIletisim] = useState("");
  const [mahalle, setMahalle] = useState("");

  // yeni: öncelik
  const [oncelik, setOncelik] = useState("orta");

  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState("");

  const handleFiles = (e) => setFiles(Array.from(e.target.files || []));

  const handleSubmit = async (e) => {
    e.preventDefault(); setOk(""); setBusy(true);
    try {
      // Sicil/takip kodu üret
      const ticketCode = generateTicketCode();

      // temel kayıt
      const refDoc = await addDoc(collection(db, "basvurular"), {
        tur,
        baslik,
        aciklama,
        adSoyad: adSoyad || null,
        iletisim: iletisim || null,
        mahalle: mahalle || null,
        userId: null,
        durum: "beklemede",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        kanal: "web",
        priority: oncelik,          // ✅ öncelik kaydı
        ticketCode,                 // ✅ sicil/takip kodu alanı
        tags: [ticketCode],         // ✅ tag listesine de ekliyoruz
        ekler: []
      });

      // dosya yüklemeleri
      const uploads = [];
      for (const f of files) {
        if (f.size > 10 * 1024 * 1024) { // 10 MB sınır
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

      setOk(`Başvurunuz alındı. Takip Kodunuz: ${ticketCode}`);
      // form reset
      setTur("Şikâyet");
      setBaslik(""); setAciklama(""); setAdSoyad(""); setIletisim(""); setMahalle("");
      setOncelik("orta");
      setFiles([]);
    } catch (err) {
      alert("Kaydedilirken hata: " + err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="guest-wrap" style={{ backgroundImage: 'url(/images/belediye-bg.jpg)' }}>
      <div className="guest-card">
        <h2>Vatandaş Başvuru</h2>
        <p className="subtitle">Şikâyet, talep, öneri ve diğer başvuru türlerini iletebilirsiniz. Lütfen takip kodunuzu saklayın.</p>
        <form onSubmit={handleSubmit}>
          <label>Tür</label>
          <select value={tur} onChange={(e) => setTur(e.target.value)}>
            {KATEGORILER.map(k => <option key={k} value={k}>{k}</option>)}
          </select>

          <label>Başlık</label>
          <input value={baslik} onChange={(e) => setBaslik(e.target.value)} required />

          <label>Açıklama</label>
          <textarea rows={5} value={aciklama} onChange={(e) => setAciklama(e.target.value)} required />

          <div className="row">
            <div className="col">
              <label>Ad Soyad (opsiyonel)</label>
              <input value={adSoyad} onChange={(e) => setAdSoyad(e.target.value)} />
            </div>
            <div className="col">
              <label>İletişim (opsiyonel)</label>
              <input placeholder="E-posta veya Telefon" value={iletisim} onChange={(e) => setIletisim(e.target.value)} />
            </div>
          </div>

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

          <label>Ek dosya / fotoğraf (opsiyonel)</label>
          <input type="file" multiple onChange={handleFiles} />

          <button type="submit" disabled={busy}>{busy ? "Gönderiliyor..." : "Başvuruyu Gönder"}</button>
          {ok && <p className="ok">{ok}</p>}
        </form>

        <button className="back" onClick={() => (window.location.href = "/")}>← Geri</button>
      </div>
    </div>
  );
}
