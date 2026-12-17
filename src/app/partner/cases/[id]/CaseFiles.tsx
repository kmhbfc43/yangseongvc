"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { isDemoClient } from "@/demo/flag";
import { fmtDateTime } from "../../../_components/api";

export interface CaseFile { id: string; kind: string; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null; uploaded_by: string; created_at: string }

const KIND_LABEL: Record<string, string> = {
  site_map: "배치도", floor_plan: "평면도", section_plan: "단면도", site_photo: "현장 사진", roadview_evidence: "로드뷰·항공사진 (완공 시점 증빙)",
  survey_form: "현장조사서", report_form: "신고서", land_right: "대지 사용권 서류", other: "기타",
};
const BUCKET = "case-files";
const MAX = 25 * 1024 * 1024;

/** Storage keys must be ASCII; the original (Korean) name is kept in case_files.file_name. */
function storageKey(caseId: string, name: string) {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  return `${caseId}/${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
}

/** Drawings, photos and forms. Uploads go straight from the browser to private storage (RLS: case parties only). */
export default function CaseFiles({ caseId, files, myUserId, locked, onChanged }: { caseId: string; files: CaseFile[]; myUserId: string; locked: boolean; onChanged: () => void }) {
  const [kind, setKind] = useState("site_photo");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setError("");
    if (isDemoClient()) {
      const { demoAddFile } = await import("@/demo/router");
      for (const f of Array.from(list).slice(0, 20)) demoAddFile(caseId, { name: f.name, type: f.type, size: f.size }, kind);
      onChanged(); return;
    }
    const sb = supabaseBrowser();
    for (const f of Array.from(list).slice(0, 20)) {
      if (f.size > MAX) { setError(`${f.name}: 25MB를 넘는 파일은 올릴 수 없습니다.`); continue; }
      setBusy(`${f.name} 올리는 중…`);
      const path = storageKey(caseId, f.name);
      const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
      if (up.error) { setError(`${f.name}: 업로드 실패 (${up.error.message})`); continue; }
      const ins = await sb.from("case_files").insert({ case_id: caseId, kind, storage_path: path, file_name: f.name.slice(0, 200), mime_type: f.type || null, size_bytes: f.size });
      if (ins.error) {
        await sb.storage.from(BUCKET).remove([path]);
        setError(`${f.name}: 기록 저장 실패 (${ins.error.message})`);
      }
    }
    setBusy("");
    onChanged();
  }

  async function open(f: CaseFile) {
    if (isDemoClient()) { setError("데모에서는 파일 이름만 기록되고 실제 파일은 올라가지 않습니다."); return; }
    const r = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(f.storage_path, 300, { download: f.file_name });
    if (r.error || !r.data) { setError("파일을 열지 못했습니다."); return; }
    window.open(r.data.signedUrl, "_blank", "noopener");
  }

  async function remove(f: CaseFile) {
    if (!window.confirm(`${f.file_name} 파일을 삭제합니다. 되돌릴 수 없습니다.`)) return;
    if (isDemoClient()) { const { demoRemoveFile } = await import("@/demo/router"); demoRemoveFile(caseId, f.id); onChanged(); return; }
    const sb = supabaseBrowser();
    const del = await sb.from("case_files").delete().eq("id", f.id).select("id");
    if (del.error || !del.data?.length) { setError("삭제할 수 없습니다 (직접 올린 파일만 삭제 가능)."); return; }
    await sb.storage.from(BUCKET).remove([f.storage_path]);
    onChanged();
  }

  return (
    <section className="card">
      <h2>도면·사진·서류 ({files.length})</h2>
      {error && <div className="note bad">{error}</div>}
      {files.length > 0 && (
        <table className="t">
          <tbody>
            {files.map((f) => (
              <tr key={f.id}>
                <td style={{ width: 150 }}><span className="pill" style={{ marginLeft: 0 }}>{KIND_LABEL[f.kind] ?? f.kind}</span></td>
                <td><button className="btn link" onClick={() => open(f)}>{f.file_name}</button>
                  <div className="small muted">{fmtDateTime(f.created_at)}{f.size_bytes ? ` · ${(f.size_bytes / 1024 / 1024).toFixed(1)}MB` : ""}</div></td>
                <td className="num">{f.uploaded_by === myUserId && <button className="btn link small" onClick={() => remove(f)}>삭제</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {locked ? <p className="small muted">잠긴 사건에는 파일을 올릴 수 없습니다.</p> : (
        <div className="actions" style={{ justifyContent: "flex-start", alignItems: "center", marginTop: 10 }}>
          <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ maxWidth: 260 }}>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="btn small ghost" style={{ cursor: busy ? "default" : "pointer" }}>
            {busy || "파일 선택해 올리기"}
            <input type="file" multiple hidden disabled={!!busy} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="small muted">파일당 25MB까지 · 이 사건의 소유자·담당 사무소·관리자만 볼 수 있습니다</span>
        </div>
      )}
    </section>
  );
}
