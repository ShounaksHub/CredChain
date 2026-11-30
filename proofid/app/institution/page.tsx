"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  XCircle,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useWallet } from "@/hooks/use-wallet";
import { toast } from "@/hooks/use-toast";

interface OverviewData {
  institution: { id: string; name: string; did: string; status: string };
  myRoles: { isAdmin: boolean; isIssuer: boolean };
  memberInstitutions: string[];
  issuers: Array<{ wallet_address: string; display_name: string; title: string; active: number }>;
  signingKeys: Array<{
    key_id: string;
    algorithm: string;
    active: number;
    compromised: number;
    authorized_at: number;
  }>;
  credentials: Array<{
    id: string;
    recipient_name: string;
    holder_wallet: string;
    degree_title: string;
    program: string;
    graduation_year: number;
    status: string;
    reconciliation_state: string;
  }>;
  requests: Array<{
    id: string;
    student_wallet: string;
    recipient_name: string;
    requested_degree: string;
    requested_program: string;
    graduation_year: number;
    status: string;
  }>;
  auditEvents: Array<{ id: string; action: string; actor_wallet: string; target_id: string; created_at: number }>;
}

export default function InstitutionPortalPage() {
  const { isConnected, isAuthenticated, connectWallet, signIn } = useWallet();
  const [selectedInst, setSelectedInst] = useState<string>("");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Issue credential form
  const [holderWallet, setHolderWallet] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [degreeTitle, setDegreeTitle] = useState("");
  const [program, setProgram] = useState("");
  const [graduationYear, setGraduationYear] = useState(2026);
  const [honors, setHonors] = useState("");

  // Issuer form
  const [issuerWallet, setIssuerWallet] = useState("");
  const [issuerName, setIssuerName] = useState("");
  const [issuerTitle, setIssuerTitle] = useState("");

  const loadOverview = useCallback(async (instId?: string) => {
    setError(null);
    const qs = instId ? `?institutionId=${encodeURIComponent(instId)}` : "";
    const res = await fetch(`/api/institution/overview${qs}`);
    const data = await res.json();
    if (!res.ok) {
      setOverview(null);
      setError(data.error ?? "Not authorized for an institution portal");
      return;
    }
    setOverview(data);
    setSelectedInst(data.institution.id);
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadOverview(selectedInst || undefined);
    }
  }, [isAuthenticated, loadOverview, selectedInst]);

  async function handleIssueCredential(e: React.FormEvent) {
    e.preventDefault();
    if (!overview) return;
    const res = await fetch("/api/institution/credentials", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        institutionId: overview.institution.id,
        holderWallet,
        recipientName,
        degreeTitle,
        program,
        graduationYear: Number(graduationYear),
        honors: honors || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Issuance failed", description: data.error });
      return;
    }
    toast({ title: "Credential issued", description: `${degreeTitle} → ${recipientName}` });
    setHolderWallet("");
    setRecipientName("");
    setDegreeTitle("");
    setProgram("");
    setHonors("");
    await loadOverview(overview.institution.id);
  }

  async function handleAuthorizeIssuer(e: React.FormEvent) {
    e.preventDefault();
    if (!overview) return;
    const res = await fetch("/api/institution/issuers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        institutionId: overview.institution.id,
        walletAddress: issuerWallet,
        displayName: issuerName,
        title: issuerTitle,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Issuer error", description: data.error });
      return;
    }
    toast({ title: "Issuer authorized", description: issuerName });
    setIssuerWallet("");
    setIssuerName("");
    setIssuerTitle("");
    await loadOverview(overview.institution.id);
  }

  async function handleCreateKey(rotateFromKeyId?: string) {
    if (!overview) return;
    const res = await fetch("/api/institution/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        institutionId: overview.institution.id,
        algorithm: "EdDSA",
        rotateFromKeyId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Key error", description: data.error });
      return;
    }
    toast({ title: "Signing key registered", description: data.signingKey.key_id });
    await loadOverview(overview.institution.id);
  }

  async function handleKeyRevoke(keyId: string, markCompromised: boolean) {
    if (!overview) return;
    const res = await fetch("/api/institution/keys", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        institutionId: overview.institution.id,
        keyId,
        markCompromised,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Key update failed", description: data.error });
      return;
    }
    toast({
      title: markCompromised ? "Key marked compromised" : "Key revoked",
      description: keyId,
    });
    await loadOverview(overview.institution.id);
  }

  async function handleCredentialAction(
    credentialId: string,
    action: "revoke" | "suspend" | "reinstate"
  ) {
    if (!overview) return;
    const res = await fetch("/api/institution/credentials", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        institutionId: overview.institution.id,
        credentialId,
        action,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Action failed", description: data.error });
      return;
    }
    toast({ title: `Credential ${action}d`, description: credentialId });
    await loadOverview(overview.institution.id);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#08090c] text-zinc-100">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Award className="h-6 w-6 text-emerald-400" />
              Institution Portal — W3C Verifiable Credential Issuance
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Authorized university administrators and registrars manage signing keys, issuers, and
              signed academic credentials.
            </p>
          </div>
          {!isConnected ? (
            <Button onClick={connectWallet}>Connect Institutional Wallet</Button>
          ) : !isAuthenticated ? (
            <Button onClick={signIn}>Sign In (SIWE)</Button>
          ) : null}
        </div>

        {error && (
          <Card className="border-amber-500/30 bg-amber-500/10">
            <CardContent className="p-4 text-sm text-amber-300 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {error}
            </CardContent>
          </Card>
        )}

        {overview && (
          <>
            <Card className="border-white/[0.08] bg-white/[0.02]">
              <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-semibold">{overview.institution.name}</span>
                    <Badge>{overview.institution.status}</Badge>
                  </div>
                  <p className="text-xs text-zinc-400 font-mono mt-1">{overview.institution.did}</p>
                </div>
                <div className="flex gap-2">
                  {overview.myRoles.isAdmin && <Badge variant="accent">Institution Admin</Badge>}
                  {overview.myRoles.isIssuer && <Badge variant="verified">Authorized Issuer</Badge>}
                </div>
              </CardContent>
            </Card>

            {overview.myRoles.isIssuer && (
              <Card className="border-white/[0.08] bg-white/[0.02]">
                <CardHeader>
                  <CardTitle className="text-base">Issue Signed Academic Credential</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleIssueCredential} className="grid gap-3 sm:grid-cols-3">
                    <input
                      className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm sm:col-span-2"
                      placeholder="Student Holder Wallet (0x...)"
                      value={holderWallet}
                      onChange={(e) => setHolderWallet(e.target.value)}
                      required
                    />
                    <input
                      className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                      placeholder="Recipient Full Name"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      required
                    />
                    <input
                      className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                      placeholder="Degree Title (e.g. Bachelor of Science)"
                      value={degreeTitle}
                      onChange={(e) => setDegreeTitle(e.target.value)}
                      required
                    />
                    <input
                      className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                      placeholder="Program / Major (e.g. Computer Science)"
                      value={program}
                      onChange={(e) => setProgram(e.target.value)}
                      required
                    />
                    <input
                      type="number"
                      className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                      placeholder="Graduation Year"
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(Number(e.target.value))}
                      required
                    />
                    <input
                      className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm sm:col-span-2"
                      placeholder="Honors (optional)"
                      value={honors}
                      onChange={(e) => setHonors(e.target.value)}
                    />
                    <Button type="submit">Sign & Issue Credential</Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {overview.myRoles.isAdmin && (
              <div className="grid gap-6 md:grid-cols-2">
                <Card className="border-white/[0.08] bg-white/[0.02]">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-emerald-400" /> Signing Keys
                    </CardTitle>
                    <Button size="sm" onClick={() => handleCreateKey()}>
                      Generate Ed25519 Key
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {overview.signingKeys.map((k) => (
                      <div
                        key={k.key_id}
                        className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-black/30 p-2.5 text-xs"
                      >
                        <div>
                          <div className="font-mono">{k.key_id}</div>
                          <div className="text-zinc-400">
                            {k.algorithm} ·{" "}
                            {k.compromised ? "COMPROMISED" : k.active ? "Active" : "Revoked"}
                          </div>
                        </div>
                        {k.active === 1 && (
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleCreateKey(k.key_id)}
                            >
                              <RefreshCw className="h-3 w-3 mr-1" /> Rotate
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => handleKeyRevoke(k.key_id, true)}
                            >
                              Compromised
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="border-white/[0.08] bg-white/[0.02]">
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-emerald-400" /> Authorized Issuers
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <form onSubmit={handleAuthorizeIssuer} className="grid gap-2">
                      <input
                        className="rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs"
                        placeholder="Issuer Wallet (0x...)"
                        value={issuerWallet}
                        onChange={(e) => setIssuerWallet(e.target.value)}
                        required
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          className="rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs"
                          placeholder="Display Name"
                          value={issuerName}
                          onChange={(e) => setIssuerName(e.target.value)}
                          required
                        />
                        <input
                          className="rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs"
                          placeholder="Title (e.g. Registrar)"
                          value={issuerTitle}
                          onChange={(e) => setIssuerTitle(e.target.value)}
                          required
                        />
                      </div>
                      <Button size="sm" type="submit">
                        Authorize Issuer
                      </Button>
                    </form>
                    <div className="space-y-1.5">
                      {overview.issuers.map((iss) => (
                        <div
                          key={iss.wallet_address}
                          className="flex items-center justify-between rounded border border-white/[0.06] bg-black/30 px-2.5 py-1.5 text-xs"
                        >
                          <span>
                            {iss.display_name} ({iss.title})
                          </span>
                          <Badge variant={iss.active ? "verified" : "muted"}>
                            {iss.active ? "Active" : "Revoked"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            <Card className="border-white/[0.08] bg-white/[0.02]">
              <CardHeader>
                <CardTitle className="text-base">
                  Issued Credentials ({overview.credentials.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {overview.credentials.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/30 p-3 text-sm"
                  >
                    <div>
                      <div className="font-medium">
                        {c.recipient_name} — {c.degree_title} ({c.program}, {c.graduation_year})
                      </div>
                      <div className="text-xs text-zinc-400 font-mono">
                        {c.id} · Holder {c.holder_wallet} · Status: {c.status}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {c.status === "Active" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleCredentialAction(c.id, "suspend")}
                          >
                            Suspend
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleCredentialAction(c.id, "revoke")}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" /> Revoke
                          </Button>
                        </>
                      )}
                      {c.status === "Suspended" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleCredentialAction(c.id, "reinstate")}
                        >
                          Reinstate
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
