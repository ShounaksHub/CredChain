import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";
import { jsonError } from "@/lib/server/csrf";
import { isGovernanceWallet, requireSessionAndCsrf } from "@/lib/server/authz";
import {
  createInstitutionRecord,
  getInstitutionById,
  listInstitutions,
  updateInstitutionStatusRecord,
} from "@/lib/server/db";
import { idToBytes32 } from "@/lib/credentials/commitment";

const RegisterInstitutionSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(160),
  did: z.string().min(5).max(200),
  domain: z.string().min(3).max(120),
  initialAdminWallet: z.string().refine((v) => isAddress(v), "Invalid admin wallet address"),
  activateImmediately: z.boolean().default(true),
  txHash: z.string().optional().nullable(),
});

const UpdateStatusSchema = z.object({
  id: z.string().min(2).max(64),
  status: z.enum(["Pending", "Active", "Suspended", "Deactivated"]),
  txHash: z.string().optional().nullable(),
});

export async function GET(request: Request) {
  const auth = await requireSessionAndCsrf(request, "gov-institutions-get", "read");
  if (!auth.ok) return auth.response;

  const isGov = await isGovernanceWallet(auth.session.walletAddress);
  if (!isGov) {
    return jsonError("Forbidden: Platform governance role required", 403, auth.rlHeaders);
  }

  return NextResponse.json({ institutions: listInstitutions() }, { headers: auth.rlHeaders });
}

export async function POST(request: Request) {
  const auth = await requireSessionAndCsrf(request, "gov-institutions-post", "write");
  if (!auth.ok) return auth.response;

  const isGov = await isGovernanceWallet(auth.session.walletAddress);
  if (!isGov) {
    return jsonError("Forbidden: Platform governance role required", 403, auth.rlHeaders);
  }

  const body = await request.json().catch(() => null);
  const parsed = RegisterInstitutionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const existing = getInstitutionById(parsed.data.id);
  if (existing) {
    return jsonError("Institution ID already exists", 409, auth.rlHeaders);
  }

  const record = createInstitutionRecord({
    id: parsed.data.id,
    institutionIdBytes32: idToBytes32(`inst:${parsed.data.id}`),
    name: parsed.data.name,
    did: parsed.data.did,
    domain: parsed.data.domain,
    status: parsed.data.activateImmediately ? "Active" : "Pending",
    initialAdminWallet: parsed.data.initialAdminWallet,
    actorWallet: auth.session.walletAddress,
    txHash: parsed.data.txHash ?? null,
  });

  return NextResponse.json({ institution: record }, { status: 201, headers: auth.rlHeaders });
}

export async function PATCH(request: Request) {
  const auth = await requireSessionAndCsrf(request, "gov-institutions-patch", "write");
  if (!auth.ok) return auth.response;

  const isGov = await isGovernanceWallet(auth.session.walletAddress);
  if (!isGov) {
    return jsonError("Forbidden: Platform governance role required", 403, auth.rlHeaders);
  }

  const body = await request.json().catch(() => null);
  const parsed = UpdateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const existing = getInstitutionById(parsed.data.id);
  if (!existing) {
    return jsonError("Institution not found", 404, auth.rlHeaders);
  }
  if (existing.status === "Deactivated") {
    return jsonError("Deactivated institutions cannot transition status", 400, auth.rlHeaders);
  }

  const updated = updateInstitutionStatusRecord(
    parsed.data.id,
    parsed.data.status,
    auth.session.walletAddress,
    parsed.data.txHash ?? null
  );

  return NextResponse.json({ institution: updated }, { headers: auth.rlHeaders });
}
