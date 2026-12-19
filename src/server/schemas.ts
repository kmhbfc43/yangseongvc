import { ADJUST_KEYS, STRUCTURES, USAGE_KEYS, type AdjustKey, type StructureKey, type UsageKey } from "@/domain/stdValueTables";
import { normalizePhone } from "@/phone";
import { z } from "zod";

const area = z.number().finite().nonnegative().max(10_000);
const won = z.number().int().nonnegative().max(100_000_000_000);
const yesNoUnknown = z.enum(["yes", "no", "unknown"]);
const buildingType = z.enum(["multi_unit", "detached", "multi_household"]);

/** Parcel chosen from the address search (codes are re-checked by the architect's registry pull) */
export const ParcelSchema = z.object({
  sigunguCd: z.string().regex(/^\d{5}$/),
  bjdongCd: z.string().regex(/^\d{5}$/),
  platGbCd: z.enum(["0", "1"]),
  bun: z.string().regex(/^\d{4}$/),
  ji: z.string().regex(/^\d{4}$/),
  pnu: z.string().regex(/^\d{19}$/),
  jibunAddr: z.string().max(200),
  roadAddr: z.string().max(200),
  sidoName: z.string().max(30),
  sigunguName: z.string().max(30),
  bdMgtSn: z.string().max(40).nullable(),
}).refine((p) => p.pnu.startsWith(p.sigunguCd + p.bjdongCd) && p.pnu.slice(11, 15) === p.bun && p.pnu.slice(15) === p.ji, {
  message: "parcel codes and PNU disagree",
});

export const SubmitCaseSchema = z.object({
  parcel: ParcelSchema.optional(),
  address: z.string().trim().min(5).max(200),
  sido: z.string().trim().max(30).optional(),
  sigungu: z.string().trim().max(30).optional(),
  buildingType: buildingType.optional(),
  violationSummary: z.string().trim().max(500).default(""),
  estViolationArea: area.optional(),
  completedByCutoff: yesNoUnknown.default("unknown"),
  note: z.string().trim().max(2000).optional(),
  ownerName: z.string().trim().min(1).max(50),
  ownerPhone: z.string().max(30).transform((v, ctx) => normalizePhone(v) ?? (ctx.addIssue({ code: "custom", message: "전화번호 형식" }), z.NEVER)),
  consentPrivacy: z.literal(true),
  consentThirdParty: z.literal(true),
  /** 자가진단 입력값 (선택). 서버가 다시 계산해 사건 접수 기록(intake)에 함께 저장 — 건축사 상담용 */
  selfCheck: z.lazy(() => SelfCheckSchema).optional(),
});

export const EligibilitySchema = z.object({
  buildingType,
  completedByCutoff: yesNoUnknown,
  residentialFloorArea: area,
  totalFloorArea: area,
  unitExclusiveAreas: z.array(z.object({ unit: z.string().max(20), area })).max(200).optional(),
  localDetachedMax: z.number().min(165).max(330).nullable().optional(),
  neighborhoodFacilityUsedAsHousing: z.boolean().optional(),
  usedAsHousingSinceCutoff: yesNoUnknown.optional(),
  zones: z
    .array(
      z.object({
        zone: z.enum([
          "planning_facility_site", "greenbelt", "military_protection", "road_side_zone",
          "urban_development_zone", "redevelopment_zone", "protected_forest", "disaster_or_env_zone",
        ]),
        exceptionApplies: z.boolean().optional(),
      }),
    )
    .optional(),
  approvedUnderPriorActWithoutOwnershipChange: z.boolean().optional(),
  roadWidthM: z.number().min(0).max(100).nullable().optional(),
  landRight: z.enum(["owned", "consent", "public_land_ok", "none", "unknown"]).optional(),
  hasUnpaidPenalties: z.boolean().optional(),
});

const index = z.number().positive().max(5);

const structureKey = z.enum(Object.keys(STRUCTURES) as [StructureKey, ...StructureKey[]]);
const usageKey = z.enum(USAGE_KEYS as [UsageKey, ...UsageKey[]]);
const adjustKey = z.enum(ADJUST_KEYS as [AdjustKey, ...AdjustKey[]]);
const builtYear = z.number().int().min(1900).max(2100);

export const EstimateSchema = z.object({
  /** 기준일 (보통 신고일). 없으면 서버가 오늘 날짜(한국 시간)를 사용 */
  asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  stdValue: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("official"), perSqm: won, valueYear: z.number().int().min(2000).max(2100).optional() }),
    z.object({
      mode: z.literal("estimated"),
      basePrice: won.optional(),
      structureIndex: index,
      usageIndex: index,
      locationIndex: index,
      residualRate: z.number().positive().max(1),
      adjustment: index.optional(),
    }),
    z.object({
      mode: z.literal("computed"),
      basePrice: won.optional(),
      structure: structureKey,
      usage: usageKey,
      adjustKeys: z.array(adjustKey).max(8).optional(),
      landPricePerSqm: won.nullable().optional(),
      landPriceYear: z.number().int().min(1990).max(2100).nullable().optional(),
      builtYear: builtYear.nullable().optional(),
      adjustment: index.optional(),
      overrides: z.object({ structure: index.optional(), usage: index.optional(), location: index.optional(), residual: z.number().positive().max(1).optional() }).optional(),
    }),
  ]),
  items: z
    .array(
      z.object({
        id: z.string().max(40),
        label: z.string().max(100),
        kind: z.enum(["bcr_excess", "far_excess", "unpermitted", "unreported", "other"]),
        areaSqm: area,
        otherShare: z.number().min(0).max(0.1).optional(),
        ordinanceRate: z.number().min(0).max(1).optional(),
        previouslyPenalized: z.boolean(),
        createsFloorArea: z.boolean(),
        smallTestArea: area.nullable().optional(),
        structure: structureKey.optional(),
        builtYear: builtYear.nullable().optional(),
        usage: usageKey.optional(),
        overrides: z.object({ structure: index.optional(), residual: z.number().positive().max(1).optional() }).optional(),
      }),
    )
    .min(1)
    .max(50),
  penalty: z.object({
    isResidential: z.boolean(),
    areaForSmallTest: area.nullable(),
    smallResidentialReduction: z.number().min(0).max(0.5).optional(),
    otherItemsQualifyForReduction: z.boolean().optional(),
    aggravation: z.number().min(0).max(1).optional(),
  }),
  fine: z.object({
    priorPenaltyCount: z.number().int().min(0).max(100),
    priorPenaltyPaid: won,
    jeonseVictimPurchase: z.boolean().optional(),
  }),
  tax: z.object({ actualCost: won.nullable().optional(), ruralTaxExempt: z.boolean().optional() }),
  parking: z.object({
    unitIncreasingMajorRepair: z.boolean(),
    neighborhoodFacilityHousing: z.boolean(),
    jeonseVictimPurchase: z.boolean().optional(),
    requiredSlots: z.number().int().min(0).max(100).optional(),
    costPerSlot: won.nullable().optional(),
    ordinanceWaiver: z.boolean().optional(),
  }),
  unpaidPenalties: won.optional(),
});

export const SurveySchema = z.object({
  eligibility: EligibilitySchema,
  estimate: EstimateSchema.optional(),
  /** free-form survey details kept on the case (현장조사서 항목 등) */
  building: z.record(z.string(), z.unknown()).refine((b) => JSON.stringify(b).length <= 100_000, "building too large").optional(),
});

/** 변경 후 양성화 내역 (현장조사 전 예비 입력) */
export const PlanSchema = z.object({
  items: z.array(z.object({
    floor: z.string().trim().max(20),
    label: z.string().trim().max(100),
    kind: z.enum(["unpermitted", "bcr_excess", "far_excess", "unreported", "other"]),
    area,
    structure: z.union([structureKey, z.literal("")]),
    usage: z.union([z.enum(USAGE_KEYS as unknown as [UsageKey, ...UsageKey[]]), z.literal("")]),
    createsFloorArea: z.boolean(),
    addsFootprint: z.boolean(),
    addsStorey: z.boolean(),
  })).max(50),
});

export const StageSchema = z.object({
  to: z.enum(["contracted", "surveying", "filed", "under_review", "fine_issued", "approved", "rejected", "withdrawn"]),
  note: z.string().max(1000).optional(),
  filedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const ContractSchema = z.object({
  feeKrw: won,
  scope: z.string().trim().min(5).max(2000),
  termsVersion: z.string().max(40),
});

export const SignSchema = z.object({ feeSeen: won });

/** 소유자: 계약 전 보수 조정 요청 (희망 금액이나 사유 중 하나는 필요) */
export const FeeRequestSchema = z.object({
  feeKrw: won.nullable().optional(),
  reason: z.string().trim().max(1000).optional(),
}).refine((x) => x.feeKrw != null || (x.reason ?? "").length > 0, "희망 금액이나 사유를 적어 주세요.");
/** 건축사: 조정 요청에 답 (금액을 비우면 현재 금액 유지) */
export const FeeAnswerSchema = z.object({ newFeeKrw: won.nullable().optional(), note: z.string().trim().max(1000).optional() });
/** 관리자: 배정 요청 */
export const OfferSchema = z.object({ officeId: z.string().uuid(), note: z.string().trim().max(500).optional() });
/** 사무소: 배정 요청 수락·거절 */
export const OfferResponseSchema = z.object({ accept: z.boolean(), reason: z.string().trim().max(500).optional() });
export const ClaimSchema = z.object({ officeId: z.string().uuid() });

/** The calculator's raw form (selfCheckForm.ts) — kept only to reopen the form; capped at 60 KB */
const RawForm = z.record(z.string(), z.unknown()).refine((f) => JSON.stringify(f).length <= 60_000, "form too large");

export const SelfCheckSchema = z.object({
  eligibility: EligibilitySchema.optional(),
  estimate: EstimateSchema.optional(),
  form: RawForm.optional(),
});
