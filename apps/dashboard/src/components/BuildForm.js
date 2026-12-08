"use client";
import { useState } from "react";

function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export default function BuildForm() {
  const [prompt, setPrompt] = useState("Warung Kopi Senja — kopi tubruk, pisang goreng, wifi gratis, buka 07:00–22:00, pesan via WhatsApp");
  const [slug, setSlug] = useState("warung-kopi-senja");
  const [mode, setMode] = useState("dry-run");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  function onPromptChange(v) {
    setPrompt(v);
    const m = v.match(/warung\s+([a-zA-ZÀ-ÿ][\wÀ-ÿ'’-]*(?:\s+[a-zA-ZÀ-ÿ][\wÀ-ÿ'’-]*)*)/i);
    if (m) setSlug(slugify("warung " + m[1]));
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setStatus({ kind: "info", text: `Memulai build ${slug} (mode ${mode})…` });
    try {
      const res = await fetch("/api/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, slug, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setStatus({ kind: "info", text: data.message + " — muat ulang halaman sebentar lagi untuk melihat hasilnya." });
      setTimeout(() => window.location.reload(), 4000);
    } catch (err) {
      setStatus({ kind: "error", text: "Gagal memulai build: " + err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="build" onSubmit={submit}>
      <label htmlFor="prompt">Prompt warung (Bahasa Indonesia)</label>
      <textarea id="prompt" rows={3} value={prompt} onChange={(e) => onPromptChange(e.target.value)} required />

      <div className="form-row">
        <div>
          <label htmlFor="slug">Slug (nama folder di sites/)</label>
          <input id="slug" value={slug} onChange={(e) => setSlug(slugify(e.target.value))} required pattern="[a-z0-9-]+" />
        </div>
        <div>
          <label htmlFor="mode">Mode build</label>
          <select id="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="dry-run">dry-run (cepat, template)</option>
            <option value="auto">auto (Cline live, fallback template)</option>
            <option value="live">live (Cline + Ollama lokal)</option>
          </select>
        </div>
      </div>

      <div>
        <button className="btn" type="submit" disabled={busy}>{busy ? "Membangun…" : "Bangun Warung →"}</button>
      </div>
      {status && <p className={`form-status ${status.kind === "error" ? "error" : ""}`}>{status.text}</p>}
      <p className="hint">Mode live memanggil Cline CLI headless + Ollama lokal (qwen2.5-coder:3b) — butuh beberapa menit di CPU. Di deploy Vercel, build hanya jalan lokal; halaman ini tetap menampilkan data snapshot.</p>
    </form>
  );
}
