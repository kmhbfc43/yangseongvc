"use client";
import { josa } from "@/josa";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CitizenCase } from "@/server/cases";
import { api, fmtDateTime, won } from "../_components/api";
import { StagePill } from "../_components/StageBar";
import { FeeHistory, FeeRequestForm } from "../_components/FeeTalk";
import { JourneyStrip, NextSteps, journeyStageLabel, OWNER_NEXT as NEXT_STEP } from "../_components/Journey";

type Data = { signedIn: boolean; cookieCases: CitizenCase[]; accountCases: CitizenCase[]; canLinkCookieCases: boolean };


function CaseCard({ c, onChanged }: { c: CitizenCase; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canWithdraw = (c.stage === "submitted" || c.stage === "claimed") && !c.locked && !c.citizenSigned;
  const canSign = c.stage === "claimed" && c.architectSigned && !c.citizenSigned && c.contractFee != null && !c.locked;

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); onChanged(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="case">
      <div className="top">
        <span className="no">{c.caseNo}</span>
        <span className={`pill ${c.stage === "approved" ? "ok" : c.stage === "rejected" || c.stage === "withdrawn" ? "bad" : ""}`} style={{ marginLeft: 0 }}>{journeyStageLabel(c.stage)}</span>
      </div>
      <div className="addr">{c.address}</div>
      <JourneyStrip stage={c.stage} />
      {NEXT_STEP[c.stage] && <p className="case-next"><strong>{c.stage === "approved" || c.stage === "withdrawn" || c.stage === "rejected" ? "안내" : "다음"}</strong> {NEXT_STEP[c.stage]}</p>}
      {c.officeName && (
        <p className="small muted" style={{ margin: "4px 0" }}>담당: {c.officeName}{c.officePhone ? ` · ${c.officePhone}` : ""}</p>
      )}
      {c.officeName && c.stage === "claimed" && !c.citizenSigned && (
        <p className="small muted" style={{ margin: "4px 0" }}>계약은 {josa(c.officeName, "와/과")} 직접 맺습니다. 다른 사무소를 원하시면 계약 전에 철회하거나 운영자에게 변경을 요청해 주세요.</p>
      )}
      {c.estimateTotal != null && (
        <p className="small" style={{ margin: "4px 0" }}>건축사 현장조사 기준 예상 부담금(과태료·세금 등): <strong>{won(c.estimateTotal)}</strong> <span className="muted">— 최종 금액은 시·군·구청 부과액으로 정해집니다</span></p>
      )}
      {c.contractFee != null && (
        <div className="note info">
          <strong>용역계약 {c.citizenSigned ? "(체결됨)" : c.architectSigned ? "(건축사 서명 완료 — 확인 후 서명해 주세요)" : "(작성 중)"}</strong>
          <div>용역비 {won(c.contractFee)} (부가세·과태료·세금 별도 여부는 계약 범위를 확인하세요)</div>
          {c.contractScope && <div style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{c.contractScope}</div>}
          <FeeHistory requests={c.feeRequests ?? []} />
        </div>
      )}
      {error && <div className="note bad">{error}</div>}
      <div className="actions" style={{ justifyContent: "flex-start" }}>
        {canSign && (
          <button className="btn small" disabled={busy} onClick={() => {
            if (window.confirm(`용역비 ${won(c.contractFee!)}로 계약에 서명합니다. 계속할까요?`))
              run(() => api(`/api/cases/${c.id}/contract/sign`, { body: { feeSeen: c.contractFee } }));
          }}>계약 서명</button>
        )}
        {canWithdraw && (
          <button className="btn small danger" disabled={busy} onClick={() => {
            if (window.confirm("상담 신청을 철회합니다. 철회하면 되돌릴 수 없습니다. 계속할까요?"))
              run(() => api(`/api/cases/${c.id}/withdraw`, { body: {} }));
          }}>신청 철회</button>
        )}
      </div>
      {canSign && !(c.feeRequests ?? []).some((r) => r.status === "open") && <div style={{ marginTop: 6 }}><FeeRequestForm caseId={c.id} currentFee={c.contractFee!} onDone={onChanged} /></div>}
      {canSign && (c.feeRequests ?? []).some((r) => r.status === "open") && <p className="small muted" style={{ margin: "6px 0 0" }}>금액 조정 요청을 보냈습니다. 건축사가 답하면 여기에 보입니다. 지금 금액이 괜찮으면 그대로 서명해도 됩니다.</p>}
      <p className="small muted" style={{ margin: "6px 0 0" }}>접수 {fmtDateTime(c.createdAt)}{c.filedAt ? ` · 시·군·구청 신고 ${c.filedAt}` : ""}</p>
    </div>
  );
}

export default function MyCases() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = () => api<Data>("/api/my-cases").then(setData).catch((e) => setError((e as Error).message));
  useEffect(() => { load(); }, []);

  if (error) return (
    <NextSteps tone="bad" title="접수 목록을 불러오지 못했습니다" text={<p>{error} 잠시 후 다시 시도해 주세요. 접수한 상담은 그대로 진행되고, 담당 건축사가 전화로 연락드립니다.</p>}
      actions={[{ label: "다시 불러오기", onClick: () => { setError(""); load(); }, primary: true }, { label: "처음 화면", href: "/" }]} />
  );
  if (!data) return <p className="muted">불러오는 중…</p>;
  const all = [...data.cookieCases, ...data.accountCases];

  return (
    <>
      {msg && <div className="note info">{msg}</div>}
      {data.canLinkCookieCases && (
        <div className="note info">
          이 브라우저로 접수한 사건을 로그인한 계정으로 옮길 수 있습니다. 옮기면 다른 기기에서도 조회됩니다.{" "}
          <button className="btn small" onClick={async () => {
            try { const r = await api<{ linked: number }>("/api/me/link-cases", { body: {} }); setMsg(`${r.linked}건을 계정에 연결했습니다.`); load(); }
            catch (e) { setError((e as Error).message); }
          }}>계정으로 옮기기</button>
        </div>
      )}
      {all.length === 0 ? (
        <NextSteps icon="check" title="아직 이 브라우저로 접수한 상담이 없습니다"
          text={<>
            <p>자가진단을 하고 결과 화면에서 바로 상담을 신청할 수 있습니다. 간단히는 1분, 자세히는 정밀진단으로 하세요.</p>
            <p>다른 기기나 브라우저로 신청하셨다면 그 기기에서 보이거나, {data.signedIn ? "담당 건축사가 전화로 연락드립니다." : "로그인해서 계정으로 접수한 사건을 볼 수 있습니다."}</p>
          </>}
          actions={[
            { label: "1분 자가진단", href: "/check", primary: true },
            { label: "정밀진단", href: "/diagnosis" },
            ...(data.signedIn ? [] : [{ label: "로그인", href: "/login?next=/my" }]),
          ]} />
      ) : (
        all.map((c) => <CaseCard key={c.id} c={c} onChanged={load} />)
      )}
      {!data.signedIn && all.length > 0 && (
        <p className="small muted">로그인 없이 접수한 사건은 이 브라우저에서만 보입니다. 쿠키를 지우면 목록에서 사라지지만, 신청 자체는 유지되고 담당자가 전화로 연락드립니다.</p>
      )}
    </>
  );
}
