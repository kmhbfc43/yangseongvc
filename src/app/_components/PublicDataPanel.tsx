"use client";
/**
 * 현장조사 전 단계: 공공자료 일괄 불러오기 (건축물 · 토지 · 토지이용규제 · 공간정보 · 과세).
 * 버튼 하나로 대장·토지·지적·공시가격을 불러와 스냅샷으로 남기고, 다섯 묶음으로 보여 줍니다.
 * 소유자 이름·주소는 불러오지 않습니다 (토지대장은 소유 구분과 공유인수만).
 */
import "./public-data.css";
import { useEffect, useState, type ReactNode } from "react";
import type { BundleSection, Prefill, RegistryBundle, SourceStatus } from "@/domain";
import { api, fmtDateTime } from "./api";

export interface RegistryResult {
  snapshotId?: string;
  fetchedAt?: string;
  prefill: Prefill;
  sources: Record<string, SourceStatus>;
  bundle?: RegistryBundle;
}

const STATUS: Record<BundleSection["status"], [string, string]> = {
  ok: ["받음", "ok"],
  partial: ["일부만", "warn"],
  empty: ["자료 없음", ""],
  error: ["못 받음", "bad"],
  skipped: ["조회 안 함", ""],
};
const SRC_STATUS: Record<string, string> = { ok: "받음", empty: "자료 없음", error: "실패", skipped: "조회 안 함", missing: "조회 안 함" };

export default function PublicDataPanel({ caseId, canLoad, onLoaded, children }: {
  caseId: string;
  /** 불러온 자료 아래에 붙는 내용 (변경 후 양성화 내역) */
  children?: ReactNode;
  /** 담당 사무소이고 잠기지 않았을 때만 새로 불러옴 (나머지는 지난 결과만 봄) */
  canLoad: boolean;
  onLoaded?: (r: RegistryResult) => void;
}) {
  const [data, setData] = useState<RegistryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>("building");

  useEffect(() => {
    let live = true;
    api<RegistryResult | null>(`/api/cases/${caseId}/registry`)
      .then((r) => { if (live && r) { setData(r); onLoaded?.(r); } })
      .catch(() => { /* 지난 결과가 없거나 읽을 수 없으면 버튼만 보임 */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  async function load() {
    setBusy(true); setError("");
    try {
      const r = await api<RegistryResult>(`/api/cases/${caseId}/registry`, { body: {} });
      setData(r); onLoaded?.(r);
      const first = r.bundle?.sections.find((s) => s.hints.length || s.rows.some((x) => x.warn));
      setOpen(first?.key ?? "building");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const b = data?.bundle;
  return (
    <section className="card pubdata">
      <div className="pd-head">
        <div>
          <h2 style={{ margin: 0 }}>공공자료 불러오기 · 양성화 내역</h2>
          <p className="sub" style={{ margin: "4px 0 0" }}>현장조사 전에 건축물대장·토지대장·토지이용계획·지적도·공시가격을 한 번에 불러오고, 그 아래에 변경 후 양성화 내역을 적습니다. 현장조사에서 실측한 뒤 구조·면적을 고칠 수 있습니다.</p>
        </div>
        {canLoad && (
          <button className="btn" disabled={busy} onClick={load}>
            {busy ? "불러오는 중…" : b ? "다시 불러오기" : "공공자료 일괄 불러오기"}
          </button>
        )}
      </div>
      {error && <div className="note bad">{error}</div>}
      {!b && !busy && <p className="small muted" style={{ marginBottom: 0 }}>{canLoad ? "아직 불러온 자료가 없습니다. 소유자 이름·주소는 불러오지 않습니다." : "아직 불러온 자료가 없습니다. 담당 사무소가 불러올 수 있습니다."}</p>}
      {b && (
        <>
          <div className="pd-chips" role="tablist">
            {b.sections.map((s) => {
              const [label, tone] = STATUS[s.status];
              const warn = s.hints.length > 0 || s.rows.some((r) => r.warn);
              return (
                <button key={s.key} role="tab" aria-selected={open === s.key} className={`pd-chip ${tone} ${open === s.key ? "on" : ""}`} onClick={() => setOpen(open === s.key ? null : s.key)}>
                  <strong>{s.title}</strong><small>{label}{warn ? " · 확인할 점" : ""}</small>
                </button>
              );
            })}
          </div>
          {data?.fetchedAt && <p className="small muted" style={{ margin: "6px 0 0" }}>불러온 때 {fmtDateTime(data.fetchedAt)} · 필지 {b.pnu}</p>}
          {b.sections.filter((s) => s.key === open).map((s) => <Section key={s.key} s={s} />)}
        </>
      )}
      {children}
    </section>
  );
}

function Section({ s }: { s: BundleSection }) {
  return (
    <div className="pd-sec">
      {s.rows.length > 0 ? (
        <table className="t pd-rows"><tbody>
          {s.rows.map((r, i) => (
            <tr key={i} className={r.warn ? "warn" : ""}>
              <th>{r.label}</th>
              <td><span className="pd-val">{r.value}</span>{r.note && <div className="small muted">{r.note}</div>}</td>
              <td className="small muted pd-src">{r.source}</td>
            </tr>
          ))}
        </tbody></table>
      ) : <p className="small muted">{s.status === "skipped" ? "이번에는 조회하지 않았습니다." : "불러온 값이 없습니다."}</p>}
      {s.notes.map((n) => <p key={n} className="small muted" style={{ margin: "8px 0 0" }}>{n}</p>)}
      {s.hints.length > 0 && <div className="note warn"><strong>확인할 점</strong><ul>{s.hints.map((h) => <li key={h}>{h}</li>)}</ul></div>}
      <div className="pd-foot small muted">
        <span>출처: {s.sources.map((x) => `${x.label} ${SRC_STATUS[x.status] ?? x.status}${x.status === "ok" && x.count && x.count > 1 ? ` ${x.count}건` : ""}`).join(" · ")}</span>
        {s.links.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noreferrer">{l.label} ↗</a>)}
      </div>
    </div>
  );
}
