import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/server/csrf";
import { requireSessionAndCsrf } from "@/lib/server/authz";
import {
  createIssuanceRequest,
  getInstitutionById,
  listCredentialsByHolder,
  listInstitutions,
  listIssuanceRequestsForStudent,
  listSharesForHolder,
  setCredentialVisibility,
} from "@/lib/server/db";

const VisibilitySchema = z.object({
  credentialId: z.string().min(3),
  visible: z.boolean(),
});

const RequestIssuanceSchema = z.object({
  institutionId: z.string().min(2).max(64),
  recipientName: z.string().min(2).max(160),
  requestedDegree: z.string().min(2).max(160),
  requestedProgram: z.string().min(2).max(160),
  graduationYear: z.number().int().min(1950).max(2100),
  notes: z.string().max(400).optional(),
});

export async function GET(request: Request) {
  const auth = await requireSessionAndCsrf(request, "student-creds-get", "read");
  if (!auth.ok) return auth.response;

  const credentials = listCredentialsByHolder(auth.session.walletAddress).map((c) => {
    const inst = getInstitutionById(c.institution_id);
    return {
      ...c,
      commitment_salt: undefined,
      institution_name: inst?.name ?? c.institution_id,
      institution_did: inst?.did ?? "",
      institution_status: inst?.status ?? "Pending",
    };
  });

  const shares = listSharesForHolder(auth.session.walletAddress);
  const requests = listIssuanceRequestsForStudent(auth.session.walletAddress);
  const activeInstitutions = listInstitutions()
    .filter((i) => i.status === "Active")
    .map((i) => ({ id: i.id, name: i.name, did: i.did }));

  return NextResponse.json(
    { credentials, shares, requests, activeInstitutions },
    { headers: auth.rlHeaders }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireSessionAndCsrf(request, "student-creds-patch", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = VisibilitySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const ok = setCredentialVisibility(
    parsed.data.credentialId,
    auth.session.walletAddress,
    parsed.data.visible
  );
  if (!ok) {
    return jsonError("Credential not found for this student wallet", 404, auth.rlHeaders);
  }

  return NextResponse.json({ updated: true }, { headers: auth.rlHeaders });
}

export async function POST(request: Request) {
  const auth = await requireSessionAndCsrf(request, "student-request-post", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = RequestIssuanceSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const inst = getInstitutionById(parsed.data.institutionId);
  if (!inst || inst.status !== "Active") {
    return jsonError("Selected institution is not Active", 400, auth.rlHeaders);
  }

  const req = createIssuanceRequest({
    institutionId: parsed.data.institutionId,
    studentWallet: auth.session.walletAddress,
    recipientName: parsed.data.recipientName,
    requestedDegree: parsed.data.requestedDegree,
    requestedProgram: parsed.data.requestedProgram,
    graduationYear: parsed.data.graduationYear,
    notes: parsed.data.notes ?? null,
  });

  return NextResponse.json({ request: req }, { status: 201, headers: auth.rlHeaders });
}
