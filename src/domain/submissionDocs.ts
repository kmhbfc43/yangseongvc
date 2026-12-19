/**
 * 「특정건축물 신고 제출서류」 (시·군·구청 안내, 2026.12): 신고 가~카, 사용승인 가~마.
 * 서류마다 이 사건에 해당하는지(필수·해당 시·해당 없음)와 「도면·사진」에 올린 파일 종류를 연결합니다.
 */

/** case_files.kind (supabase/migrations의 file_kind와 같아야 함) */
export const FILE_KINDS = {
  site_map: "배치도",
  floor_plan: "평면도",
  section_plan: "단면도·입면도",
  site_photo: "현장 사진",
  roadview_evidence: "2023.12.31 완공시점 증명서류 (항측사진·납부영수증·로드뷰 등)",
  survey_form: "현장조사서",
  report_form: "특정건축물 신고서",
  land_right: "대지 소유 권리 증명서류",
  power_of_attorney: "대리인 위임장",
  review_book: "심의도서 (PDF)",
  parking_plan: "주차계획도",
  owners_consent: "집합건물 구분소유자 동의서",
  privacy_consent: "개인정보 수집·이용 동의서",
  approval_form: "사용승인 신청서",
  fine_receipt: "과태료 납부 영수증",
  payment_pledge: "건축주 의견제출서 (1년 이내 납부 조건)",
  parking_receipt: "부설주차장 설치비용 납부 영수증",
  parking_card: "주차관리카드",
  other: "기타",
} as const;
export type FileKind = keyof typeof FILE_KINDS;

export type DocStage = "report" | "approval";
export const DOC_STAGE_TITLE: Record<DocStage, string> = { report: "특정건축물 신고", approval: "사용승인" };

export interface DocFacts {
  /** 신고인이 대지 소유자 (아니면 대지 권리 서류 필요) */
  applicantOwnsLand: boolean;
  /** 대리인(건축사)이 신고 — 플랫폼 사건은 보통 그렇다 */
  byAgent: boolean;
  /** 부설주차장 설치 또는 비용 납부 대상 */
  parkingRequired: boolean;
  /** 다세대(집합건물) — 공용면적·공용부분 변동 동의가 필요할 수 있음 */
  collective: boolean;
  /** 과태료를 아직 다 내지 못함 (의견제출서로 1년 조건부) */
  finePending: boolean;
}

/** required: 필수 · maybe: 해당하는 경우 · no: 이 사건엔 해당 없음 */
export type Need = "required" | "maybe" | "no";

export interface SubmissionDoc {
  key: string;
  stage: DocStage;
  mark: string;
  title: string;
  notes?: string[];
  /** 이 서류로 셀 파일 종류 */
  kinds: FileKind[];
  need: (f: DocFacts) => Need;
  /** 누가 준비하나 */
  by: "건축사" | "신고인" | "세움터";
}

const always = (): Need => "required";

export const SUBMISSION_DOCS: SubmissionDoc[] = [
  { key: "report_form", stage: "report", mark: "가", title: "특정건축물 신고서 (세움터 작성)", kinds: ["report_form"], need: always, by: "세움터" },
  { key: "attorney", stage: "report", mark: "나", title: "대리인 위임장", kinds: ["power_of_attorney"], need: (f) => (f.byAgent ? "required" : "no"), by: "신고인" },
  {
    key: "drawings", stage: "report", mark: "다", title: "설계도서 (배치도, 평면도, 입면도, 단면도 등)",
    notes: ["변경 후 도면에 변경사항 표기", "※ 미사용승인 건: 허가·신고 당시 설계도서와 다르게 시공한 부분만 작성"],
    kinds: ["site_map", "floor_plan", "section_plan"], need: always, by: "건축사",
  },
  { key: "survey_form", stage: "report", mark: "라", title: "현장조사서", kinds: ["survey_form"], need: always, by: "건축사" },
  {
    key: "review_book", stage: "report", mark: "마", title: "심의도서 (PDF 파일)",
    notes: ["변경 후 도면에 변경사항 작성", "목차, 심의신청내용, 위치도, 설계개요, 배치도, 평면도, 입면도, 단면도 등"],
    kinds: ["review_book"], need: always, by: "건축사",
  },
  {
    key: "land_right", stage: "report", mark: "바", title: "대지의 소유에 관한 권리를 증명하는 서류",
    notes: ["소유자가 신청하면 제외"], kinds: ["land_right"], need: (f) => (f.applicantOwnsLand ? "no" : "required"), by: "신고인",
  },
  {
    key: "completion", stage: "report", mark: "사", title: "2023. 12. 31. 완공시점 증명서류",
    notes: ["항측사진, 이행강제금 납부영수증, 재산세 납부영수증, 수도세 납부영수증, 전기세 납부영수증, 로드뷰 사진 등"],
    kinds: ["roadview_evidence"], need: always, by: "신고인",
  },
  { key: "parking_plan", stage: "report", mark: "아", title: "주차계획도 (부설주차장 설치의 경우)", kinds: ["parking_plan"], need: (f) => (f.parkingRequired ? "maybe" : "no"), by: "건축사" },
  {
    key: "unit_share_consent", stage: "report", mark: "자", title: "집합건물 세대별 공용면적의 변동이 발생할 경우 — 구분소유자 전원 동의",
    kinds: ["owners_consent"], need: (f) => (f.collective ? "maybe" : "no"), by: "신고인",
  },
  {
    key: "common_consent", stage: "report", mark: "차", title: "집합건물 공용부분의 변동이 발생할 경우 — 집건법에 따른 동의",
    kinds: ["owners_consent"], need: (f) => (f.collective ? "maybe" : "no"), by: "신고인",
  },
  { key: "privacy", stage: "report", mark: "카", title: "개인정보 수집·이용 동의서", kinds: ["privacy_consent"], need: always, by: "신고인" },

  { key: "approval_form", stage: "approval", mark: "가", title: "사용승인 신청서 (세움터 작성)", kinds: ["approval_form"], need: always, by: "세움터" },
  { key: "attorney2", stage: "approval", mark: "나", title: "대리인 위임장", kinds: ["power_of_attorney"], need: (f) => (f.byAgent ? "required" : "no"), by: "신고인" },
  {
    key: "fine_receipt", stage: "approval", mark: "다", title: "과태료 납부 영수증",
    notes: ["미제출 시 건축주 의견제출서 (1년 이내 납부 조건)"],
    kinds: ["fine_receipt", "payment_pledge"], need: always, by: "신고인",
  },
  { key: "parking_receipt", stage: "approval", mark: "라", title: "부설주차장 설치 비용 납부 영수증 (해당하는 경우)", kinds: ["parking_receipt"], need: (f) => (f.parkingRequired ? "maybe" : "no"), by: "신고인" },
  { key: "parking_card", stage: "approval", mark: "마", title: "주차관리카드 (해당하는 경우)", kinds: ["parking_card"], need: (f) => (f.parkingRequired ? "maybe" : "no"), by: "건축사" },
];

export interface DocRow { doc: SubmissionDoc; need: Need; files: { kind: string; file_name: string }[] }

/** 단계별 목록과 연결된 파일. 「다」(설계도서)는 세 종류가 모두 있어야 갖춘 것으로 봄 */
export function docRows(stage: DocStage, f: DocFacts, files: { kind: string; file_name: string }[]): DocRow[] {
  return SUBMISSION_DOCS.filter((d) => d.stage === stage).map((doc) => ({
    doc, need: doc.need(f), files: files.filter((x) => (doc.kinds as string[]).includes(x.kind)),
  }));
}

export function isComplete(r: DocRow): boolean {
  if (r.doc.key === "drawings") return r.doc.kinds.every((k) => r.files.some((x) => x.kind === k));
  return r.files.length > 0;
}

/** 필수 서류 중 갖춘 수 */
export function docProgress(stage: DocStage, f: DocFacts, files: { kind: string; file_name: string }[]) {
  const rows = docRows(stage, f, files).filter((r) => r.need === "required");
  return { required: rows.length, done: rows.filter(isComplete).length };
}
