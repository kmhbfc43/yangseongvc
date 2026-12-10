"use client";
import { useState } from "react";

type Row = {
  candidate: { roadAddr: string; jibunAddr: string; zipNo: string | null; buildingName: string | null; isMultiFamily: boolean };
  parcel: { pnu: string; sigunguCd: string; bjdongCd: string };
};

export default function AddressSearch() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    setState("loading");
    setError("");
    try {
      const res = await fetch(`/api/address?q=${encodeURIComponent(q.trim())}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.message ?? json.error ?? "검색 실패");
      setRows(json.data);
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("error");
    }
  }

  return (
    <section>
      <form onSubmit={search} style={{ display: "flex", gap: 8 }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="도로명 또는 지번 주소 (예: 연남로5길 24)"
          aria-label="주소"
          style={{ flex: 1, padding: "10px 12px", fontSize: 16, border: "1px solid #c8c8c8", borderRadius: 6 }}
        />
        <button type="submit" disabled={state === "loading"} style={{ padding: "10px 18px", fontSize: 16, borderRadius: 6, border: 0, background: "#1f3a5f", color: "#fff" }}>
          {state === "loading" ? "검색 중…" : "검색"}
        </button>
      </form>

      {state === "error" && <p style={{ color: "#b00020" }}>오류: {error}</p>}
      {state === "done" && rows.length === 0 && <p>검색 결과가 없습니다.</p>}
      {rows.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, marginTop: 16 }}>
          {rows.map((r) => (
            <li key={r.parcel.pnu + r.candidate.roadAddr} style={{ padding: "12px 0", borderBottom: "1px solid #eee" }}>
              <div style={{ fontWeight: 600 }}>
                {r.candidate.roadAddr} {r.candidate.buildingName ? `(${r.candidate.buildingName})` : ""}
              </div>
              <div style={{ color: "#555", fontSize: 14 }}>
                지번 {r.candidate.jibunAddr} · 우편번호 {r.candidate.zipNo ?? "-"} {r.candidate.isMultiFamily ? "· 공동주택" : ""}
              </div>
              <div style={{ color: "#888", fontSize: 12, fontFamily: "monospace" }}>PNU {r.parcel.pnu}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
