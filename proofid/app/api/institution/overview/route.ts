import { NextResponse } from "next/server";
import { jsonError } from "@/lib/server/csrf";
import {
  checkInstitutionAdminAccess,
  getFullUserRoles,
  requireSessionAndCsrf,
} from "@/lib/server/authz";
import {
  getInstitutionById,
  listAuditEvents,
  listCredentialsByInstitution,
  listIssuanceRequestsForInstitution,
  listIssuersForInstitution,
  listSigningKeysForInstitution,
} from "@/lib/server/db";

export async function GET(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-overview", "read");
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const roles = getFullUserRoles(auth.session.walletAddress);
  const allMemberInsts = Array.from(
    new Set([...roles.institutionAdminOf, ...roles.issuerOf])
  );

  const requestedId = url.searchParams.get("institutionId") ?? allMemberInsts[0];
  if (!requestedId || !allMemberInsts.includes(requestedId)) {
    return jsonError(
      "Forbidden: Wallet is not an administrator or authorized issuer for this institution",
      403,
      auth.rlHeaders
    );
  }

  const institution = getInstitutionById(requestedId);
  if (!institution) {
    return jsonError("Institution not found", 404, auth.rlHeaders);
  }

  const isAdmin = checkInstitutionAdminAccess(requestedId, auth.session.walletAddress);
  const isIssuer = roles.issuerOf.includes(requestedId);

  return NextResponse.json(
    {
      institution,
      myRoles: { isAdmin, isIssuer },
      memberInstitutions: allMemberInsts,
      issuers: listIssuersForInstitution(requestedId),
      signingKeys: listSigningKeysForInstitution(requestedId),
      credentials: listCredentialsByInstitution(requestedId).map((c) => ({
        ...c,
        commitment_salt: undefined, // keep salt inside signed VC / server only
      })),
      requests: listIssuanceRequestsForInstitution(requestedId),
      auditEvents: listAuditEvents(requestedId, 40),
    },
    { headers: auth.rlHeaders }
  );
}
