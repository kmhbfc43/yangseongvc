import { z } from "zod";
import { previewEstimate } from "@/server/cases";
import { body, fail, ok } from "@/server/http";
import { EligibilitySchema, EstimateSchema } from "@/server/schemas";

const Schema = z.object({ eligibility: EligibilitySchema.optional(), estimate: EstimateSchema.optional() });

/** 저장 없이 계산만 (로그인 불필요). 개인정보를 받지 않음. TODO: 운영 전 rate limit */
export async function POST(req: Request) {
  try { return ok(previewEstimate(await body(req, Schema))); } catch (e) { return fail(e); }
}
