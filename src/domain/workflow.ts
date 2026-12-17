/**
 * Case lifecycle. The database enforces the same table (see supabase/migrations, function
 * `app.allowed_transition`); tests/db/workflow-parity.test.ts checks the two stay identical.
 */
export const STAGES = [
  "submitted", // 01 상담 접수 (배차 대기)
  "claimed", // 02 건축사 수임
  "contracted", // 03 용역계약 체결
  "surveying", // 04 현장조사·설계도서 작성
  "filed", // 05 시·군·구청 신고 접수 (특정건축물법 제4조)
  "under_review", // 06 건축위원회 심의 (제6조, 30일)
  "fine_issued", // 07 과태료 부과·납부 (제9조)
  "approved", // 08 사용승인서 발급
  "rejected", // 반려·부적합
  "withdrawn", // 신청 철회
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  submitted: "상담 접수",
  claimed: "건축사 배정",
  contracted: "계약 체결",
  surveying: "현장조사·도면 작성",
  filed: "시·군·구청 신고",
  under_review: "건축위원회 심의",
  fine_issued: "과태료 납부",
  approved: "사용승인",
  rejected: "반려",
  withdrawn: "철회",
};

export type Role = "citizen" | "architect" | "admin";

/** [from, to, roles allowed]. Admin may also perform any listed transition. */
export const TRANSITIONS: ReadonlyArray<readonly [Stage, Stage, readonly Role[]]> = [
  ["submitted", "claimed", ["architect"]], // via claim_case() only
  ["claimed", "submitted", ["architect"]], // 수임 포기 → 대기열 복귀
  ["claimed", "contracted", ["architect", "citizen"]], // via sign_contract() when both signed
  ["contracted", "surveying", ["architect"]],
  ["surveying", "filed", ["architect"]],
  ["filed", "under_review", ["architect"]],
  ["filed", "rejected", ["architect"]],
  ["under_review", "fine_issued", ["architect"]],
  ["under_review", "rejected", ["architect"]],
  ["fine_issued", "approved", ["architect"]],
  ["submitted", "withdrawn", ["citizen"]],
  ["claimed", "withdrawn", ["citizen"]],
  // 이전 단계로 (계약 체결 이후만. 계약 서명은 되돌리지 않음)
  ["surveying", "contracted", ["architect"]],
  ["filed", "surveying", ["architect"]],
  ["under_review", "filed", ["architect"]],
  ["fine_issued", "under_review", ["architect"]],
  ["approved", "fine_issued", ["architect"]],
  ["rejected", "filed", ["architect"]],
];

/** 진행 순서 (앞으로 가는 단계) */
export const FORWARD: Partial<Record<Stage, Stage>> = {
  submitted: "claimed", claimed: "contracted", contracted: "surveying", surveying: "filed",
  filed: "under_review", under_review: "fine_issued", fine_issued: "approved",
};
/** 「이전 단계로」 되돌릴 곳 (TRANSITIONS에 있는 것만) */
export const BACK: Partial<Record<Stage, Stage>> = {
  surveying: "contracted", filed: "surveying", under_review: "filed", fine_issued: "under_review", approved: "fine_issued", rejected: "filed",
};

export const TERMINAL: readonly Stage[] = ["approved", "rejected", "withdrawn"];

export function canTransition(from: Stage, to: Stage, role: Role): boolean {
  return TRANSITIONS.some(([f, t, roles]) => f === from && t === to && (role === "admin" || roles.includes(role)));
}

export function nextStages(from: Stage, role: Role): Stage[] {
  return TRANSITIONS.filter(([f, , roles]) => f === from && (role === "admin" || roles.includes(role))).map(([, t]) => t);
}
