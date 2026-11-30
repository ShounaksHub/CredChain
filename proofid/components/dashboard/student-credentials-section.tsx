"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, Download, Eye, EyeOff, Share2, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useWallet } from "@/hooks/use-wallet";
import { toast } from "@/hooks/use-toast";

interface StudentCredential {
  id: string;
  institution_name: string;
  institution_did: string;
  institution_status: string;
  recipient_name: string;
  degree_title: string;
  program: string;
  graduation_year: number;
  honors: string | null;
  status: string;
  vc_json: string;
  student_visible: number;
}

interface ShareRow {
  share_token: string;
  credential_id: string;
  label: string | null;
  revoked_at: number | null;
}

export function StudentCredentialsSection() {
  const { isAuthenticated, signIn, isConnected, connectWallet } = useWallet();
  const [credentials, setCredentials] = useState<StudentCredential[]>([]);
  const [shares, setShares] = useState<ShareRow[]>([]);

  const loadWallet = useCallback(async () => {
    const res = await fetch("/api/credentials/my");
    if (!res.ok) return;
    const data = await res.json();
    setCredentials(data.credentials ?? []);
    setShares(data.shares ?? []);
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadWallet();
    }
  }, [isAuthenticated, loadWallet]);

  function handleDownload(c: StudentCredential) {
    const blob = new Blob([c.vc_json], { type: "application/vc+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${c.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.vc.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateShare(credentialId: string) {
    const res = await fetch("/api/credentials/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credentialId, label: "Employer Verification Link" }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: "Share failed", description: data.error });
      return;
    }
    toast({ title: "Share link created", description: data.share.share_token });
    await loadWallet();
  }

  async function handleRevokeShare(shareToken: string) {
    const res = await fetch("/api/credentials/share", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareToken }),
    });
    if (res.ok) {
      toast({ title: "Share link revoked" });
      await loadWallet();
    }
  }

  async function handleToggleVisibility(credentialId: string, currentVisible: number) {
    const res = await fetch("/api/credentials/my", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credentialId, visible: currentVisible === 0 }),
    });
    if (res.ok) {
      await loadWallet();
    }
  }

  return (
    <Card className="border-emerald-500/20 bg-emerald-500/[0.03]">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-400" />
            Institution-Issued Verifiable Credentials (W3C VC 2.0)
          </CardTitle>
          <p className="text-xs text-zinc-400 mt-1">
            Cryptographically signed by accredited institutions — distinct from your self-reported
            profile below.
          </p>
        </div>
        {!isConnected ? (
          <Button size="sm" onClick={connectWallet}>
            Connect Wallet
          </Button>
        ) : !isAuthenticated ? (
          <Button size="sm" onClick={signIn}>
            Sign In to View Credentials
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {isAuthenticated && credentials.length === 0 && (
          <p className="text-sm text-zinc-400">
            No institution-issued credentials in your wallet yet.
          </p>
        )}
        {credentials.map((c) => {
          const activeShares = shares.filter(
            (s) => s.credential_id === c.id && s.revoked_at === null
          );
          return (
            <div
              key={c.id}
              className="rounded-lg border border-white/[0.08] bg-black/40 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-zinc-100">{c.degree_title}</span>
                    <Badge
                      className={
                        c.status === "Active"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-red-500/20 text-red-300"
                      }
                    >
                      {c.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    {c.institution_name} · {c.program} · Class of {c.graduation_year}
                    {c.honors ? ` · ${c.honors}` : ""}
                  </p>
                  <p className="text-[11px] font-mono text-zinc-500 mt-1">{c.id}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleDownload(c)}>
                    <Download className="h-3.5 w-3.5 mr-1" /> Export VC
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleCreateShare(c.id)}>
                    <Share2 className="h-3.5 w-3.5 mr-1" /> Share Link
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleToggleVisibility(c.id, c.student_visible)}
                  >
                    {c.student_visible ? (
                      <>
                        <Eye className="h-3.5 w-3.5 mr-1" /> Public ID
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5 mr-1" /> Private
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {activeShares.length > 0 && (
                <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
                  {activeShares.map((s) => (
                    <div
                      key={s.share_token}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <Link
                        href={`/verify?share=${encodeURIComponent(s.share_token)}`}
                        className="font-mono text-emerald-400 hover:underline"
                      >
                        /verify?share={s.share_token}
                      </Link>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRevokeShare(s.share_token)}
                      >
                        <Trash2 className="h-3 w-3 mr-1" /> Revoke Link
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
