"use client";
/**
 * 건축사 날인용 도장·서명 등록. 사무소 비공개 저장소(office-docs)에 'seal-{uuid}.png'로 저장 —
 * 그 사무소 소속과 운영 관리자만 볼 수 있음. 서류를 인쇄할 때 「도장·서명 넣기」를 켠 경우에만 찍힘.
 * 사진은 흰 바탕을 투명하게 바꾸고 여백을 잘라 PNG로 저장. 데모에서는 이 브라우저에만 저장.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { isDemoClient } from "@/demo/flag";
import { supabaseBrowser } from "@/lib/supabase/browser";

const BUCKET = "office-docs";
const demoKey = (officeId: string) => `demo-seal-${officeId}`;

/** 가장 최근에 등록한 도장·서명 이미지 주소 (없으면 null) */
export async function loadSeal(officeId: string): Promise<string | null> {
  if (isDemoClient()) { try { return localStorage.getItem(demoKey(officeId)); } catch { return null; } }
  const sb = supabaseBrowser();
  const r = await sb.storage.from(BUCKET).list(officeId, { sortBy: { column: "created_at", order: "desc" } });
  const f = r.data?.find((x) => x.name.startsWith("seal-"));
  if (!f) return null;
  const u = await sb.storage.from(BUCKET).createSignedUrl(`${officeId}/${f.name}`, 3600);
  return u.data?.signedUrl ?? null;
}

export function useOfficeSeal(officeId: string | null | undefined) {
  const [seal, setSeal] = useState<string | null>(null);
  useEffect(() => { if (officeId) loadSeal(officeId).then(setSeal).catch(() => setSeal(null)); }, [officeId]);
  return seal;
}

/** 이미지 → 흰 바탕 투명 + 여백 자르기 + 최대 400px PNG */
async function cleanImage(src: CanvasImageSource & { width: number; height: number }): Promise<HTMLCanvasElement> {
  const scale = Math.min(1, 1200 / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale)), h = Math.max(1, Math.round(src.height * scale));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h); const d = img.data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    // 밝은 바탕은 투명하게, 경계는 부드럽게
    const a = lum >= 215 ? 0 : lum <= 150 ? 255 : Math.round(((215 - lum) / 65) * 255);
    d[i + 3] = Math.min(d[i + 3]!, a);
    if (d[i + 3]! > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error("도장·서명을 찾지 못했습니다. 흰 종이에 찍은 사진을 올려 주세요.");
  ctx.putImageData(img, 0, 0);
  const pad = 4, cw = x1 - x0 + 1 + pad * 2, ch = y1 - y0 + 1 + pad * 2;
  const s2 = Math.min(1, 400 / Math.max(cw, ch));
  const out = document.createElement("canvas"); out.width = Math.round(cw * s2); out.height = Math.round(ch * s2);
  out.getContext("2d")!.drawImage(c, x0 - pad, y0 - pad, cw, ch, 0, 0, out.width, out.height);
  return out;
}

export default function OfficeSeal({ officeId }: { officeId: string }) {
  const [seal, setSeal] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [pad, setPad] = useState(false);
  const reload = useCallback(() => loadSeal(officeId).then(setSeal).catch(() => setSeal(null)), [officeId]);
  useEffect(() => { reload(); }, [reload]);

  async function save(canvas: HTMLCanvasElement) {
    setError(""); setBusy("저장 중…");
    try {
      if (isDemoClient()) { localStorage.setItem(demoKey(officeId), canvas.toDataURL("image/png")); await reload(); return; }
      const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("이미지를 만들지 못했습니다."))), "image/png"));
      const sb = supabaseBrowser();
      const old = (await sb.storage.from(BUCKET).list(officeId)).data?.filter((x) => x.name.startsWith("seal-")).map((x) => `${officeId}/${x.name}`) ?? [];
      const up = await sb.storage.from(BUCKET).upload(`${officeId}/seal-${crypto.randomUUID()}.png`, blob, { contentType: "image/png", upsert: false });
      if (up.error) throw new Error(`저장 실패 (${up.error.message})`);
      if (old.length) await sb.storage.from(BUCKET).remove(old); // 다른 사람이 올린 예전 것은 남을 수 있음 — 가장 최근 것을 씀
      await reload();
    } catch (e) { setError((e as Error).message); } finally { setBusy(""); }
  }

  async function fromFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { setError("10MB를 넘는 사진은 올릴 수 없습니다."); return; }
    setBusy("사진 정리 중…"); setError("");
    try {
      const bmp = await createImageBitmap(f);
      await save(await cleanImage(bmp));
    } catch (e) { setError((e as Error).message); setBusy(""); }
  }

  async function remove() {
    if (!window.confirm("등록한 도장·서명을 지웁니다.")) return;
    if (isDemoClient()) { localStorage.removeItem(demoKey(officeId)); setSeal(null); return; }
    const sb = supabaseBrowser();
    const names = (await sb.storage.from(BUCKET).list(officeId)).data?.filter((x) => x.name.startsWith("seal-")).map((x) => `${officeId}/${x.name}`) ?? [];
    const r = await sb.storage.from(BUCKET).remove(names);
    if (r.error) setError("지우지 못했습니다 (직접 올린 것만 지울 수 있습니다)."); else setSeal(null);
  }

  return (
    <div className="seal-box">
      {error && <div className="note bad">{error}</div>}
      <div className="seal-row">
        <div className="seal-preview" aria-label="등록한 도장·서명">
          {seal ? <img src={seal} alt="등록한 도장·서명" /> : <span className="small muted">등록 안 함</span>}
        </div>
        <div className="actions" style={{ justifyContent: "flex-start", margin: 0 }}>
          <label className="btn small" style={{ cursor: busy ? "default" : "pointer" }}>
            {busy || "도장·서명 사진 올리기"}
            <input type="file" accept="image/*" hidden disabled={!!busy} onChange={(e) => { fromFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <button type="button" className="btn small ghost" onClick={() => setPad((x) => !x)}>{pad ? "서명판 닫기" : "화면에 서명하기"}</button>
          {seal && <button type="button" className="btn small ghost" onClick={remove}>지우기</button>}
        </div>
      </div>
      {pad && <SignPad onDone={async (c) => { setPad(false); await save(await cleanImage(c)); }} />}
      <p className="small muted" style={{ margin: "8px 0 0" }}>흰 종이에 도장을 찍거나 서명한 사진을 올리면 바탕을 지우고 잘라 저장합니다. 이 사무소 소속과 운영 관리자만 볼 수 있고, 서류를 인쇄할 때 「도장·서명 넣기」를 켠 경우에만 찍힙니다.</p>
    </div>
  );
}

function SignPad({ onDone }: { onDone: (c: HTMLCanvasElement) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);
  useEffect(() => {
    const c = ref.current!; const r = c.getBoundingClientRect();
    c.width = Math.round(r.width * 2); c.height = Math.round(r.height * 2);
    const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#111";
  }, []);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2] as const; };
  return (
    <div className="signpad">
      <canvas ref={ref} aria-label="서명판"
        onPointerDown={(e) => { drawing.current = true; ref.current!.setPointerCapture(e.pointerId); const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.beginPath(); ctx.moveTo(x, y); }}
        onPointerMove={(e) => { if (!drawing.current) return; const [x, y] = pos(e); const ctx = ref.current!.getContext("2d")!; ctx.lineTo(x, y); ctx.stroke(); setEmpty(false); }}
        onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
      <div className="actions" style={{ justifyContent: "flex-start", margin: "8px 0 0" }}>
        <button type="button" className="btn small" disabled={empty} onClick={() => onDone(ref.current!)}>이 서명 저장</button>
        <button type="button" className="btn small ghost" onClick={() => { const c = ref.current!; const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); setEmpty(true); }}>다시 쓰기</button>
      </div>
    </div>
  );
}

/** 서류의 서명란: 등록한 도장·서명이 있으면 「(서명 또는 인)」 위에 찍음 */
export function SignLine({ label, seal, name, extra }: { label: string; seal?: string | null; name?: string; extra?: React.ReactNode }) {
  return (
    <p className="sheet-sign">
      {label} <span className="sign-name">{name ?? "____________________"}</span>
      <span className="sign-slot">(서명 또는 인){seal && <img src={seal} alt="" className="sign-img" />}</span>
      {extra}
    </p>
  );
}
