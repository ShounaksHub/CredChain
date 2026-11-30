"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, PauseCircle, ShieldAlert, XCircle } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useWallet } from "@/hooks/use-wallet";
import { toast } from "@/hooks/use-toast";

interface InstitutionRow {
  id: string;
  institution_id_bytes32: string;
  name: string;
  did: string;
  domain: string;
  status: "Pending" | "Active" | "Suspended" | "Deactivated";
  created_at: number;
}

export default function GovernancePage() {
  const { isConnected, isAuthenticated, connectWallet, signIn } = useWallet();
  const [institutions, setInstitutions] = useState<InstitutionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [did, setDid] = useState("");
  const [domain, setDomain] = useState("");
  const [initialAdminWallet, setInitialAdminWallet] = useState("");
  const [activateImmediately, setActivateImmediately] = useState(true);

  const loadInstitutions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/governance/institutions");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to load governance registry");
        return;
      }
      setInstitutions(data.institutions ?? []);
    } catch {
      setError("Network error loading governance registry");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadInstitutions();
    }
  }, [isAuthenticated, loadInstitutions]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch("/api/governance/institutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name,
          did,
          domain,
          initialAdminWallet,
          activateImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Registration failed", description: data.error });
        return;
      }
      toast({ title: "Institution registered", description: `${name} (${id})` });
      setId("");
      setName("");
      setDid("");
      setDomain("");
      setInitialAdminWallet("");
      await loadInstitutions();
    } catch {
      toast({ title: "Error", description: "Failed to register institution" });
    }
  }

  async function handleStatusChange(
    instId: string,
    status: "Active" | "Suspended" | "Deactivated"
  ) {
    const res = await fetch("/api/governance/institutions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: instId, status }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Status update failed", description: data.error });
      return;
    }
    toast({ title: "Institution updated", description: `${instId} → ${status}` });
    await loadInstitutions();
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#08090c] text-zinc-100">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Building2 className="h-6 w-6 text-emerald-400" />
              Platform Governance — Institution Trust Registry
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Governance registers and manages institution lifecycle only. Governance cannot issue
              academic credentials on behalf of any institution.
            </p>
          </div>
          {!isConnected ? (
            <Button onClick={connectWallet}>Connect Governance Wallet</Button>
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

        {isAuthenticated && !error && (
          <>
            <Card className="border-white/[0.08] bg-white/[0.02]">
              <CardHeader>
                <CardTitle className="text-base">Register New Institution</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRegister} className="grid gap-3 sm:grid-cols-2">
                  <input
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                    placeholder="Slug ID (e.g. mit-edu)"
                    value={id}
                    onChange={(e) => setId(e.target.value)}
                    required
                  />
                  <input
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                    placeholder="Institution Name (e.g. Massachusetts Institute of Technology)"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                  <input
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                    placeholder="DID (e.g. did:web:mit.edu)"
                    value={did}
                    onChange={(e) => setDid(e.target.value)}
                    required
                  />
                  <input
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"
                    placeholder="Domain (e.g. mit.edu)"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    required
                  />
                  <input
                    className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm sm:col-span-2"
                    placeholder="Initial Institution Admin Wallet (0x...)"
                    value={initialAdminWallet}
                    onChange={(e) => setInitialAdminWallet(e.target.value)}
                    required
                  />
                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={activateImmediately}
                      onChange={(e) => setActivateImmediately(e.target.checked)}
                    />
                    Activate immediately
                  </label>
                  <div className="flex justify-end">
                    <Button type="submit">Register Institution</Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="border-white/[0.08] bg-white/[0.02]">
              <CardHeader>
                <CardTitle className="text-base">
                  Registered Institutions ({loading ? "..." : institutions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {institutions.length === 0 ? (
                  <p className="text-sm text-zinc-500">No institutions registered yet.</p>
                ) : (
                  institutions.map((inst) => (
                    <div
                      key={inst.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-black/30 p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{inst.name}</span>
                          <Badge
                            className={
                              inst.status === "Active"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : inst.status === "Suspended"
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-red-500/20 text-red-300"
                            }
                          >
                            {inst.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-zinc-400 mt-1 font-mono">
                          {inst.id} · {inst.did}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {inst.status !== "Active" && inst.status !== "Deactivated" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleStatusChange(inst.id, "Active")}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Activate
                          </Button>
                        )}
                        {inst.status === "Active" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleStatusChange(inst.id, "Suspended")}
                          >
                            <PauseCircle className="h-3.5 w-3.5 mr-1" /> Suspend
                          </Button>
                        )}
                        {inst.status !== "Deactivated" && (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleStatusChange(inst.id, "Deactivated")}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" /> Deactivate
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
