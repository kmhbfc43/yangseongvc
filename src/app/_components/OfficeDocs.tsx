"use client";
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { isDemoClient } from "@/demo/flag";
import { fmtDateTime } from "./api";

const BUCKET = "office-docs";
const MAX = 10 * 1024 * 1024;
export const DOC_KIND: Record<string, string> = {
  license: "건축사 자격등록증",
  officereg: "건축사사무소 개설신고확인증",
  bizreg: "사업자등록증",
  other: "기타",
};
type Obj = { name: string; created_at: string | null; metadata: { size?: number } | null };

/**
 * 사무소 자격 서류. 브라우저에서 비공개 저장소로 바로 올림 (RLS: 그 사무소 소속과 관리자만).
 * 저장 이름은 '{종류}-{uuid}.{확장자}' — 저장소 키는 영문만 가능해서 종류를 이름 앞에 둠.
 */
export default function OfficeDocs({ officeId, readOnly = false }: { officeId: string; readOnly?: boolean }) {
  const [files, setFiles] = useState<Obj[] | null>(null);
  const [kind, setKind] = useState("license");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (isDemoClient()) {
      const { demoOfficeDocs } = await import("@/demo/router");
      setFiles(demoOfficeDocs(officeId).map((d) => ({ name: d.name, created_at: d.created_at, metadata: { size: d.size } }) as unknown as Obj));
      return;
    }
    const r = await supabaseBrowser().storage.from(BUCKET).list(officeId, { sortBy: { column: "created_at", order: "asc" } });
    if (r.error) { setError("서류 목록을 불러오지 못했습니다."); setFiles([]); return; }
    setFiles((r.data as Obj[]).filter((f) => f.name && !f.name.startsWith(".") && !f.name.startsWith("seal-")));
  }, [officeId]);
  useEffect(() => { load(); }, [load]);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setError("");
    if (isDemoClient()) {
      const { demoAddOfficeDoc } = await import("@/demo/router");
      for (const f of Array.from(list).slice(0, 5)) demoAddOfficeDoc(officeId, { name: `${kind}-${f.name}`, size: f.size });
      load(); return;
    }
    const sb = supabaseBrowser();
    for (const f of Array.from(list).slice(0, 5)) {
      if (f.size > MAX) { setError(`${f.name}: 10MB를 넘는 파일은 올릴 수 없습니다.`); continue; }
      setBusy(`${f.name} 올리는 중…`);
      const dot = f.name.lastIndexOf(".");
      const ext = dot > 0 ? f.name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
      const path = `${officeId}/${kind}-${crypto.randomUUID()}${ext ? `.${ext}` : ""}`;
      const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
      if (up.error) setError(`${f.name}: 업로드 실패 (${up.error.message})`);
    }
    setBusy("");
    load();
  }

  async function open(name: string) {
    if (isDemoClient()) { setError("데모에서는 파일 이름만 기록되고 실제 파일은 올라가지 않습니다."); return; }
    const r = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(`${officeId}/${name}`, 300);
    if (r.error || !r.data) { setError("파일을 열지 못했습니다."); return; }
    window.open(r.data.signedUrl, "_blank", "noopener");
  }

  async function remove(name: string) {
    if (!window.confirm("이 서류를 삭제합니다. 되돌릴 수 없습니다.")) return;
    if (isDemoClient()) { const { demoRemoveOfficeDoc } = await import("@/demo/router"); demoRemoveOfficeDoc(officeId, name); load(); return; }
    const r = await supabaseBrowser().storage.from(BUCKET).remove([`${officeId}/${name}`]);
    if (r.error || !r.data?.length) { setError("삭제할 수 없습니다 (직접 올린 파일만 삭제 가능)."); return; }
    load();
  }

  return (
    <div>
      {error && <div className="note bad">{error}</div>}
      {files === null ? <p className="small muted">불러오는 중…</p> : files.length === 0 ? (
        <p className="small muted" style={{ margin: "0 0 8px" }}>올린 서류가 없습니다.</p>
      ) : (
        <table className="t" style={{ marginBottom: 8 }}>
          <tbody>
            {files.map((f) => (
              <tr key={f.name}>
                <td><button className="btn link" onClick={() => open(f.name)}>{DOC_KIND[f.name.split("-")[0]!] ?? "서류"}</button>
                  <div className="small muted">{f.created_at ? fmtDateTime(f.created_at) : ""}{f.metadata?.size ? ` · ${(f.metadata.size / 1024 / 1024).toFixed(1)}MB` : ""}</div></td>
                {!readOnly && <td className="num"><button className="btn link small" onClick={() => remove(f.name)}>삭제</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!readOnly && (
        <div className="actions" style={{ justifyContent: "flex-start", alignItems: "center" }}>
          <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ maxWidth: 240 }} aria-label="서류 종류">
            {Object.entries(DOC_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="btn small ghost" style={{ cursor: busy ? "default" : "pointer" }}>
            {busy || "파일 선택해 올리기"}
            <input type="file" accept="image/*,.pdf" multiple hidden disabled={!!busy} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </label>
          <span className="small muted">PDF·사진, 10MB까지 · 우리 사무소와 운영 사무소 관리자만 볼 수 있습니다</span>
        </div>
      )}
    </div>
  );
}
