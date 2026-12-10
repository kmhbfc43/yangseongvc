import { z } from "zod";
import { previewEstimate } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { enforce } from "@/server/rateLimit";
import { EligibilitySchema, EstimateSchema } from "@/server/schemas";

const Schema = z.object({ eligibility: EligibilitySchema.optional(), estimate: EstimateSchema.optional() });

/** 저장 없이 계산만 (로그인 불필요). 개인정보를 받지 않음. IP별 호출 제한 */
export async function POST(req: Request) {
  try {
    enforce(req, "estimate", 120);
    return ok(previewEstimate(await body(req, Schema)));
  } catch (e) { return fail(e); }
}
