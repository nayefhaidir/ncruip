"use client";

import { useEffect, useState } from "react";
import styles from "./project.module.css";

type Project = { id: string; name: string };
type Me = { username: string; name: string; role: string; project: Project | null; projects: Project[] };

export default function ProjectPicker() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then(async (r) => {
      if (r.status === 401) { window.location.replace("/login"); return; }
      if (!r.ok) throw new Error("Informasi project gagal dimuat.");
      setMe(await r.json());
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Terjadi kesalahan."));
  }, []);
  async function choose(id: string) {
    setBusy(id); setError("");
    try {
      const r = await fetch("/api/project", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Project gagal dibuka.");
      window.location.replace("/");
    } catch (e) { setError(e instanceof Error ? e.message : "Terjadi kesalahan."); setBusy(""); }
  }
  const role = me?.role === "admin" ? "Admin" : me?.role === "epc" ? "EPC Contractor" : "Owner/Engineer";
  return <main className={styles.layout}>
    <figure className={styles.visual}><img src="/login-assets/pembangkit.webp" alt="" /></figure>
    <section className={styles.side}><div className={styles.inner}>
      <div className={styles.brand}><img src="/login-assets/logo.png" alt="PLN Indonesia Power" /><span>Sistem Monitoring<br />Evaluasi Konstruksi</span></div>
      <div className={styles.content}>
        <p className={styles.who}>{me ? <>{me.name || me.username} · {role}</> : "Memuat akun…"}</p>
        <h1>Pilih Project</h1>
        {me?.projects.length ? <><p className={styles.lead}>{me.role === "admin" ? "Sebagai Admin, Anda bisa membuka semua project." : `Akun Anda punya akses ke ${me.projects.length} project.`} Pilih project yang akan dikelola.</p>
          <ul className={styles.list}>{me.projects.map((p) => <li key={p.id}><button className={`${styles.project} ${me.project?.id === p.id ? styles.current : ""}`} onClick={() => choose(p.id)} disabled={!!busy} aria-current={me.project?.id === p.id ? "true" : undefined}><span>{p.name}</span><small>{busy === p.id ? "Membuka…" : me.project?.id === p.id ? "Sedang dibuka" : "Buka project"}</small></button></li>)}</ul>
          {me.project && <a className={styles.back} href="/">Kembali ke dashboard {me.project.name}</a>}
        </> : me && <p className={styles.none}>Akun Anda belum diberi akses ke project mana pun.<br />Hubungi admin untuk mendapatkan akses project, lalu masuk lagi.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
      <button className={styles.logout} onClick={async () => { await fetch("/api/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }); window.location.replace("/login"); }}>Keluar</button>
    </div></section>
  </main>;
}
