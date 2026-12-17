import Link from "next/link";
import type { ReactNode } from "react";

/**
 * 양성화 전체 여정 그림: 진단 → 상담 신청 → 배정 → 계약 → 현장조사 → 시·군·구청 신고 → 심의 → 과태료 → 사용승인.
 * "지금 여기"는 노란 도장으로 표시 (사이트의 도장 모티프와 같음).
 * - <JourneyMap>: 세로 목록 (설명 포함) — 첫 화면, 접수 직후, 내 접수
 * - <JourneyStrip>: 가로 아이콘 줄 — 사건 카드
 */
export type JourneyKey = "check" | "apply" | "assign" | "contract" | "survey" | "file" | "review" | "fine" | "approved";
interface Step { key: JourneyKey; title: string; short: string; who: string; text: string }
export const JOURNEY: Step[] = [
  { key: "check", short: "진단", title: "자가진단", who: "나", text: "1분 자가진단이나 정밀진단으로 대상인지, 비용이 얼마인지 봅니다." },
  { key: "apply", short: "신청", title: "상담 신청", who: "나", text: "이름과 연락처만 남기면 됩니다. 로그인은 필요 없습니다." },
  { key: "assign", short: "배정", title: "건축사 배정", who: "건축사가 연락", text: "담당 건축사사무소가 정해지면 전화로 연락드립니다." },
  { key: "contract", short: "계약", title: "계약 서명", who: "나 · 건축사", text: "건축사가 보낸 용역계약을 「내 접수」에서 확인하고 휴대폰으로 서명합니다." },
  { key: "survey", short: "조사", title: "현장조사·도면", who: "건축사", text: "건축사가 위반 부분을 실측하고 현황도면과 현장조사서를 만듭니다." },
  { key: "file", short: "신고", title: "시·군·구청 신고", who: "건축사", text: "건축사가 관할 시·군·구청에 특정건축물 신고를 합니다." },
  { key: "review", short: "심의", title: "건축위원회 심의", who: "시·군·구청 · 약 30일", text: "보완 요청이 오면 건축사가 대응합니다." },
  { key: "fine", short: "납부", title: "과태료 납부", who: "나", text: "시·군·구청 고지서대로 냅니다. 1년 안에 나눠 내는 것도 가능합니다." },
  { key: "approved", short: "승인", title: "사용승인", who: "완료", text: "건축물대장의 위반 표시가 지워집니다." },
];

/** 사건 단계 → 진행 중인 여정 칸 (그 칸 앞까지는 끝남) */
export function journeyIndex(stage: string | null | undefined): { current: number; stopped: "rejected" | "withdrawn" | null } {
  switch (stage) {
    case null: case undefined: case "check": return { current: 0, stopped: null };
    case "submitted": return { current: 2, stopped: null };
    case "claimed": return { current: 3, stopped: null };
    case "contracted": case "surveying": return { current: 4, stopped: null };
    case "filed": case "under_review": return { current: 6, stopped: null };
    case "fine_issued": return { current: 7, stopped: null };
    case "approved": return { current: 9, stopped: null };
    case "rejected": return { current: 6, stopped: "rejected" };
    case "withdrawn": return { current: 2, stopped: "withdrawn" };
    default: return { current: 0, stopped: null };
  }
}

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export function JourneyIcon({ k }: { k: JourneyKey }) {
  const body: Record<JourneyKey, ReactNode> = {
    check: <><rect x="5" y="4" width="14" height="17" rx="2" {...P} /><path d="M9 4.5V3h6v1.5" {...P} /><path d="M8.5 12.5l2.3 2.3 4.7-4.8" {...P} /></>,
    apply: <><rect x="3" y="6" width="18" height="13" rx="2" {...P} /><path d="M3.5 7l8.5 6.5L20.5 7" {...P} /></>,
    assign: <><circle cx="12" cy="8" r="3.4" {...P} /><path d="M5 20c.8-3.7 3.6-5.6 7-5.6s6.2 1.9 7 5.6" {...P} /><path d="M8.3 6.6c.6-2 2-3 3.7-3s3.1 1 3.7 3" {...P} /></>,
    contract: <><path d="M6 3h8l4 4v14H6z" {...P} /><path d="M14 3v4h4" {...P} /><path d="M9 16.5c1.2-1.6 2.2-1.6 2.6 0s1.6 1.4 3.4-.6" {...P} /></>,
    survey: <><path d="M4 20L20 20 4 4z" {...P} /><path d="M8 16h4.2L8 11.8z" {...P} /><path d="M7 20v-2M10 20v-2M13 20v-2M16 20v-2" {...P} /></>,
    file: <><path d="M3 9l9-5 9 5" {...P} /><path d="M4 20h16M5 9v9M9 9v9M15 9v9M19 9v9" {...P} /></>,
    review: <><rect x="4" y="3" width="12" height="16" rx="2" {...P} /><path d="M7 8h6M7 11h4" {...P} /><circle cx="16" cy="16" r="3.2" {...P} /><path d="M18.4 18.4L21 21" {...P} /></>,
    fine: <><circle cx="12" cy="12" r="8.2" {...P} /><path d="M8 9l1.6 6 2.4-5 2.4 5L16 9M7.5 12h9" {...P} /></>,
    approved: <><circle cx="12" cy="11" r="7" {...P} /><circle cx="12" cy="11" r="4.4" {...P} /><path d="M9.8 11l1.5 1.5 3-3" {...P} /><path d="M8.5 17.5L7.5 21h9l-1-3.5" {...P} /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden width="24" height="24">{body[k]}</svg>;
}

/** 세로 여정. stage가 없으면 안내용(모두 앞으로 할 일) */
export function JourneyMap({ stage, highlight, compact = false }: { stage?: string | null; highlight?: boolean; compact?: boolean }) {
  const { current, stopped } = stage === undefined ? { current: -1, stopped: null } : journeyIndex(stage);
  return (
    <ol className={`journey ${compact ? "compact" : ""}`} aria-label="양성화 진행 순서">
      {JOURNEY.map((s, i) => {
        const st = i < current ? "done" : i === current ? (stopped ? "stopped" : "now") : "next";
        return (
          <li key={s.key} className={`j-${st}`} aria-current={st === "now" ? "step" : undefined}>
            <span className="j-ico"><JourneyIcon k={s.key} />{st === "done" && <span className="j-tick" aria-hidden>✓</span>}</span>
            <div className="j-body">
              <div className="j-head"><strong>{s.title}</strong><span className="j-who">{s.who}</span>
                {st === "now" && highlight !== false && <span className="j-stamp">지금 여기</span>}
                {st === "stopped" && <span className="j-stamp bad">{stopped === "rejected" ? "반려" : "철회"}</span>}
              </div>
              {(!compact || st === "now") && <p>{s.text}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** 소유자에게 보여 주는 단계별 안내 (내 접수 · 건축주 알림 문구) */
export const OWNER_NEXT: Record<string, string> = {
  submitted: "건축사사무소 배정을 기다리고 있습니다. 배정되면 전화로 연락드립니다.",
  claimed: "건축사가 배정되었습니다. 용역계약 내용을 확인해 주세요.",
  contracted: "계약이 체결되었습니다. 건축사가 현장조사 일정을 잡습니다.",
  surveying: "현장조사와 도면 작성이 진행 중입니다.",
  filed: "시·군·구청에 신고가 접수되었습니다.",
  under_review: "건축위원회 심의 중입니다 (약 30일).",
  fine_issued: "과태료가 부과되었습니다. 고지서에 따라 납부해 주세요.",
  approved: "사용승인이 완료되었습니다.",
  rejected: "신고가 반려되었습니다. 담당 건축사에게 사유를 확인하세요.",
  withdrawn: "철회한 신청입니다.",
};

/** 소유자 화면 배지: 진행 표시줄과 같은 말로 (예: 「계약 서명 단계」) */
export function journeyStageLabel(stage: string): string {
  const { current, stopped } = journeyIndex(stage);
  if (stopped) return stopped === "rejected" ? "반려" : "철회";
  if (current >= JOURNEY.length - 1) return stage === "approved" ? "사용승인 완료" : JOURNEY[JOURNEY.length - 1]!.title;
  return `${JOURNEY[current]!.title} 단계`;
}

/** 가로 아이콘 줄 + 현재 칸 이름 */
export function JourneyStrip({ stage }: { stage: string }) {
  const { current, stopped } = journeyIndex(stage);
  const label = current >= JOURNEY.length ? "모두 끝났습니다" : `${current + 1}/${JOURNEY.length} ${JOURNEY[current]!.title}${stopped ? (stopped === "rejected" ? " · 반려" : " · 철회") : ""}`;
  return (
    <div className="jstrip" aria-label={`진행: ${label}`}>
      <div className="jstrip-row">
        {JOURNEY.map((s, i) => (
          <span key={s.key} title={s.title} className={i < current ? "done" : i === current ? (stopped ? "stopped" : "now") : "next"}>
            <i><JourneyIcon k={s.key} /></i><small>{s.short}</small>
          </span>
        ))}
      </div>
      <div className="jstrip-label">{label}</div>
    </div>
  );
}

/** 막다른 화면 대신: 무엇이 일어났는지 + 할 수 있는 일 버튼 (최소 하나) */
export interface NextAction { label: string; href?: string; onClick?: () => void; primary?: boolean }
export function NextSteps({ icon, title, text, actions, tone }: { icon?: JourneyKey; title: string; text?: ReactNode; actions: NextAction[]; tone?: "bad" | "ok" }) {
  return (
    <section className={`nextsteps ${tone ?? ""}`}>
      {icon && <span className="ns-ico"><JourneyIcon k={icon} /></span>}
      <div className="ns-body">
        <h2>{title}</h2>
        {text && <div className="ns-text">{text}</div>}
        <div className="ns-actions">
          {actions.map((a) => a.href
            ? (a.href.startsWith("/") ? <Link key={a.label} className={`btn ${a.primary ? "" : "line"}`} href={a.href}>{a.label}</Link>
              : <a key={a.label} className={`btn ${a.primary ? "" : "line"}`} href={a.href}>{a.label}</a>)
            : <button key={a.label} type="button" className={`btn ${a.primary ? "" : "line"}`} onClick={a.onClick}>{a.label}</button>)}
        </div>
      </div>
    </section>
  );
}

/** 건축사 화면: 단계별로 지금 할 일 */
export const ARCHITECT_NEXT: Record<string, string> = {
  submitted: "수임 신청을 하면 운영자가 배정합니다.",
  claimed: "소유자에게 전화하고, 이 화면에서 용역계약(금액·범위)을 보내세요. 소유자가 서명하면 계약이 체결됩니다.",
  contracted: "현장조사 일정을 잡고, 조사를 시작하면 단계를 「현장조사·도면 작성」으로 바꾸세요.",
  surveying: "현장조사 값을 입력해 금액을 확정하고 도면·사진을 올린 뒤, 시·군·구청에 신고하면 「시·군·구청 신고」로 바꾸세요.",
  filed: "건축위원회 심의가 시작되면 「건축위원회 심의」로 바꾸세요.",
  under_review: "심의 결과에 따라 「과태료 납부」 또는 반려로 바꾸세요.",
  fine_issued: "소유자가 과태료를 내고 사용승인을 받으면 「사용승인」로 바꾸세요.",
  approved: "끝난 사건입니다. 도면·사진은 기록으로 남습니다.",
  rejected: "반려된 사건입니다. 소유자에게 사유와 다른 방법을 안내해 주세요.",
  withdrawn: "소유자가 철회한 사건입니다.",
};

/* ───────── 목록: 단계별 칩 · 작은 진행 표시 ───────── */
const LIST_STAGES = ["submitted", "claimed", "contracted", "surveying", "filed", "under_review", "fine_issued", "approved"] as const;
const LIST_LABEL: Record<string, string> = {
  submitted: "상담 접수", claimed: "배정·계약 전", contracted: "계약 체결", surveying: "현장조사", filed: "시·군·구청 신고",
  under_review: "심의", fine_issued: "과태료 납부", approved: "사용승인",
};
export type StageFilterValue = "open" | "all" | "stopped" | (typeof LIST_STAGES)[number];

export function stageFilterMatch(stage: string, f: StageFilterValue): boolean {
  if (f === "all") return true;
  if (f === "open") return !["approved", "rejected", "withdrawn"].includes(stage);
  if (f === "stopped") return stage === "rejected" || stage === "withdrawn";
  return stage === f;
}

/** 단계별로 몇 건인지 보여 주고 눌러서 거르는 칩 줄 */
export function StageFilter({ stages, value, onChange, hide = [] }: { stages: string[]; value: StageFilterValue; onChange: (v: StageFilterValue) => void; hide?: string[] }) {
  const n = (f: StageFilterValue) => stages.filter((s) => stageFilterMatch(s, f)).length;
  const items: [StageFilterValue, string][] = [
    ["open", "진행 중"],
    ...LIST_STAGES.filter((s) => !hide.includes(s)).map((s) => [s, LIST_LABEL[s]!] as [StageFilterValue, string]),
    ["stopped", "반려·철회"],
    ["all", "전체"],
  ];
  return (
    <div className="stagefilter" role="tablist" aria-label="단계별 보기">
      {items.map(([v, label]) => {
        const c = n(v);
        return (
          <button key={v} type="button" role="tab" aria-selected={value === v} className={`${value === v ? "on" : ""}${c === 0 ? " zero" : ""}`} onClick={() => onChange(v)}>
            {label}<span className="n">{c}</span>
          </button>
        );
      })}
    </div>
  );
}

/** 표 안에 넣는 작은 진행 표시 (9칸) */
export function JourneyMini({ stage }: { stage: string }) {
  const { current, stopped } = journeyIndex(stage);
  return (
    <span className="jmini" title={current >= JOURNEY.length ? "모두 끝남" : `${current + 1}/${JOURNEY.length} ${JOURNEY[current]!.title}`}>
      {JOURNEY.map((s, i) => <i key={s.key} className={i < current ? "done" : i === current ? (stopped ? "stopped" : "now") : ""} />)}
      <small>{current >= JOURNEY.length ? "완료" : `${current + 1}/${JOURNEY.length}`}</small>
    </span>
  );
}
