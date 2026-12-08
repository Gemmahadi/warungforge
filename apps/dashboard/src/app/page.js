import { loadDashboardData } from "@/lib/data";
import BuildForm from "@/components/BuildForm";

export const dynamic = "force-dynamic";

function fmtDate(iso) {
  try { return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }); } catch { return iso || "-"; }
}

export default async function Home() {
  const data = await loadDashboardData();
  const hijau = data.sites.filter((s) => s.status === "HIJAU").length;

  return (
    <main>
      <header className="hero">
        <p className="eyebrow">☕ WarungForge — AI Agents Assemble</p>
        <h1>1 prompt Bahasa Indonesia → web warung LIVE</h1>
        <p className="subtitle">
          Cline CLI membangun, Kestra AI Agent memutuskan, Vercel mendeploy.
          4 agen otonom, 0 baris kode diketik pemilik warung.
        </p>
        <div className="stats">
          <div className="stat"><strong>{data.sites.length}</strong><span>warung dibuat</span></div>
          <div className="stat"><strong>{hijau}</strong><span>build HIJAU</span></div>
          <div className="stat"><strong>{data.decisions.length}</strong><span>keputusan agen</span></div>
          <div className="stat"><strong>{Object.keys(data.logs).length}</strong><span>sesi Cline tercatat</span></div>
        </div>
        <p className="source-note">Sumber data: {data.source} • diperbarui {fmtDate(data.generated_at)} WIB</p>
      </header>

      <section>
        <h2>Buat Warung Baru</h2>
        <p className="hint">Tulis kebutuhan warung dalam Bahasa Indonesia. Contoh: “Warung Kopi Senja — kopi tubruk, pisang goreng, wifi gratis, buka 07:00–22:00, pesan via WhatsApp”.</p>
        <BuildForm />
      </section>

      <section>
        <h2>Warung yang Sudah Dibuat</h2>
        {data.sites.length === 0 && <p className="empty">Belum ada warung. Buat yang pertama lewat form di atas.</p>}
        <div className="grid">
          {data.sites.map((s) => (
            <article className="card" key={s.slug}>
              <div className="card-top">
                <h3>{s.name}</h3>
                <span className={`badge ${s.status === "HIJAU" ? "ok" : s.status === "GAGAL" ? "bad" : ""}`}>{s.status}</span>
              </div>
              <p className="meta">🕖 {s.hours || "-"} • 🍽️ {s.menuCount} menu • 💬 +{s.whatsapp || "-"}</p>
              <div className="card-actions">
                <a className="btn" href={`/api/site/${s.slug}/`} target="_blank" rel="noopener">Lihat Situs ↗</a>
                <a className="btn ghost" href={`https://github.com/Gemmahadi/warungforge/tree/main/sites/${s.slug}`} target="_blank" rel="noopener">Kode ↗</a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2>Keputusan Agen</h2>
        <p className="hint">Keputusan yang dibuat agen (Kestra AI Agent + orkestrator Cline) — ringkasan + aksi. Detail lengkap: <code>data/decisions/</code>.</p>
        {data.decisions.length === 0 && <p className="empty">Belum ada keputusan tercatat.</p>}
        {data.decisions.map((d) => (
          <article className="decision" key={`${d.slug}-${d.created_at}`}>
            <div className="decision-head">
              <strong>{d.name}</strong>
              <span className={`badge ${d.status === "HIJAU" ? "ok" : "bad"}`}>{d.status}</span>
              <span className="meta">mode {d.mode} • {d.iterations} iterasi • {fmtDate(d.created_at)} WIB</span>
            </div>
            <p className="prompt">“{d.prompt}”</p>
            <ul>
              {(d.decisions || []).map((x) => (
                <li key={x.id}><strong>{x.id}:</strong> {x.alasan} <em>→ {x.aksi}</em></li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section>
        <h2>Log Cline CLI per Build</h2>
        <p className="hint">Jejak sesi build dari <code>logs/cline/*.jsonl</code> — apa yang dikerjakan agen, langkah demi langkah.</p>
        {Object.keys(data.logs).length === 0 && <p className="empty">Belum ada log sesi.</p>}
        {Object.entries(data.logs).map(([slug, lines]) => (
          <details className="log" key={slug}>
            <summary>{slug} — {lines.length} entri log</summary>
            <pre>{lines.map((l) => `${l.ts || ""} [${l.event || "?"}] ${l.message || ""}`).join("\n")}</pre>
          </details>
        ))}
      </section>

      <footer>
        <p><strong>WarungForge</strong> • AI Agents Assemble (WeMakeDevs, 8–14 Des 2026) • Repo: <a href="https://github.com/Gemmahadi/warungforge">github.com/Gemmahadi/warungforge</a></p>
        <p className="hint">Loop: sense (Kestra) → decide (Kestra agent) → build (Cline CLI) → deploy (Vercel) → review (CodeRabbit). Detail arsitektur: README.md repo.</p>
      </footer>
    </main>
  );
}
