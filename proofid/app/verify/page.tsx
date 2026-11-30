"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Hash,
  Network,
  Search,
  ShieldCheck,
  ShieldOff,
  Loader2,
  FileCode2,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VerificationCard } from "@/components/shared/verification-card";
import { Skeleton } from "@/components/shared/loading-skeleton";
import { useVerification } from "@/hooks/contracts/use-verification";
import { useResolveUsername } from "@/hooks/contracts/use-resolve-username";
import { PROOFID_REGISTRY_ADDRESS } from "@/lib/contracts/config";
import { TARGET_NETWORK_NAME } from "@/lib/web3/chains";
import type { VerificationResult } from "@/lib/credentials/schema";

function VerifyContent() {
  const searchParams = useSearchParams();
  const shareParam = searchParams.get("share");
  const credIdParam = searchParams.get("credentialId");
  const rawWallet = searchParams.get("wallet");
  const rawUsername = searchParams.get("username");

  const [lookupInput, setLookupInput] = useState(shareParam ?? credIdParam ?? "");
  const [vcPayloadInput, setVcPayloadInput] = useState("");
  const [vcResult, setVcResult] = useState<VerificationResult | null>(null);
  const [vcError, setVcError] = useState<string | null>(null);
  const [vcLoading, setVcLoading] = useState(false);

  const verifyByQuery = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setVcLoading(true);
    setVcError(null);
    setVcResult(null);
    try {
      const param = trimmed.startsWith("shr_") ? "share" : "credentialId";
      const res = await fetch(`/api/verify?${param}=${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (!res.ok) {
        setVcError(data.error ?? "Verification failed");
      } else {
        setVcResult(data);
      }
    } catch {
      setVcError("Network error contacting verification endpoint");
    } finally {
      setVcLoading(false);
    }
  }, []);

  useEffect(() => {
    if (shareParam) {
      verifyByQuery(shareParam);
    } else if (credIdParam) {
      verifyByQuery(credIdParam);
    }
  }, [shareParam, credIdParam, verifyByQuery]);

  async function handleVerifyUploaded(raw: string) {
    setVcLoading(true);
    setVcError(null);
    setVcResult(null);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: raw }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVcError(data.error ?? "Verification failed");
      } else {
        setVcResult(data);
      }
    } catch {
      setVcError("Network error verifying credential payload");
    } finally {
      setVcLoading(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setVcPayloadInput(text);
      handleVerifyUploaded(text);
    };
    reader.readAsText(file);
  }

  // Legacy v1 profile inspection (explicitly labeled self-reported)
  const validQueryWallet =
    rawWallet && /^0x[a-fA-F0-9]{40}$/.test(rawWallet)
      ? (rawWallet as `0x${string}`)
      : undefined;
  const { walletAddress: resolvedWallet, isLoading: resolvingUsername } =
    useResolveUsername(!validQueryWallet && rawUsername ? rawUsername : "");
  const targetWallet = validQueryWallet ?? resolvedWallet ?? undefined;
  const { verification, verificationStatus, isLoading: loadingLegacy } =
    useVerification(targetWallet);

  const isLegacyMode = Boolean(rawWallet || rawUsername);

  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 space-y-8">
      <div className="text-center space-y-2">
        <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
          Wallet-Free Employer & Public Verifier
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight">
          Verify Academic Credentials
        </h1>
        <p className="text-sm text-zinc-400">
          Verify a W3C Verifiable Credential via share token, credential ID, or uploaded signed
          `.vc.json` / `.jwt` file — no crypto wallet required.
        </p>
      </div>

      {/* Wallet-Free Verifier Controls */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-white/[0.08] bg-white/[0.02]">
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <Search className="h-4 w-4 text-emerald-400" />
              Verify by Share Token or Credential ID
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <input
                className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono"
                placeholder="shr_... or urn:uuid:..."
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
              />
              <Button size="sm" onClick={() => verifyByQuery(lookupInput)}>
                Verify
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-white/[0.08] bg-white/[0.02]">
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2">
              <FileUp className="h-4 w-4 text-emerald-400" />
              Upload or Paste Signed VC (.vc.json / .jwt)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <input
              type="file"
              accept=".json,.vc.json,.jwt,.txt"
              onChange={handleFileChange}
              className="block w-full text-xs text-zinc-400"
            />
            <textarea
              rows={2}
              className="w-full rounded-lg border border-white/10 bg-black/40 p-2 text-xs font-mono"
              placeholder="Paste signed VC-JWT or .vc.json envelope..."
              value={vcPayloadInput}
              onChange={(e) => setVcPayloadInput(e.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleVerifyUploaded(vcPayloadInput)}
              disabled={!vcPayloadInput.trim()}
            >
              Verify Signed Credential
            </Button>
          </CardContent>
        </Card>
      </div>

      {vcLoading && (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Verifying JWS signature, institutional key validity, and on-chain anchor...
        </div>
      )}

      {vcError && (
        <Card className="border-red-500/30 bg-red-500/10">
          <CardContent className="p-4 text-sm text-red-300 flex items-center gap-2">
            <ShieldOff className="h-4 w-4 shrink-0" />
            {vcError}
          </CardContent>
        </Card>
      )}

      {vcResult && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          <Card
            className={
              vcResult.valid
                ? "border-emerald-500/40 bg-emerald-500/[0.05]"
                : "border-red-500/40 bg-red-500/[0.05]"
            }
          >
            <CardContent className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {vcResult.valid ? (
                    <CheckCircle2 className="h-7 w-7 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-7 w-7 text-red-400" />
                  )}
                  <div>
                    <div className="font-semibold text-base">{vcResult.outcome}</div>
                    <p className="text-xs text-zinc-300">{vcResult.message}</p>
                  </div>
                </div>
                <Badge variant={vcResult.valid ? "verified" : "warn"}>
                  {vcResult.valid ? "VERIFIED" : "FAILED / UNTRUSTED"}
                </Badge>
              </div>

              {vcResult.credential && (
                <div className="rounded-lg border border-white/[0.08] bg-black/40 p-4 text-xs space-y-1">
                  <div>
                    <span className="text-zinc-400">Institution:</span>{" "}
                    <span className="font-semibold">{vcResult.credential.issuer.name}</span> (
                    {vcResult.credential.issuer.id})
                  </div>
                  <div>
                    <span className="text-zinc-400">Recipient:</span>{" "}
                    {vcResult.credential.credentialSubject.recipientName}
                  </div>
                  <div>
                    <span className="text-zinc-400">Degree:</span>{" "}
                    {vcResult.credential.credentialSubject.degreeTitle} —{" "}
                    {vcResult.credential.credentialSubject.program} (
                    {vcResult.credential.credentialSubject.graduationYear})
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
                <div>Signature: {vcResult.checks.signatureValid ? "Valid" : "Invalid"}</div>
                <div>Algorithm: {vcResult.checks.algorithmAllowed ? "Allowed" : "Rejected"}</div>
                <div>
                  Commitment:{" "}
                  {vcResult.checks.commitmentMatches === null
                    ? "Offline"
                    : vcResult.checks.commitmentMatches
                    ? "Matched"
                    : "Mismatch"}
                </div>
                <div>
                  Issuer Active:{" "}
                  {vcResult.checks.issuerActive === null
                    ? "N/A"
                    : vcResult.checks.issuerActive
                    ? "Active"
                    : "Suspended/Untrusted"}
                </div>
                <div>
                  Key Valid at Anchor:{" "}
                  {vcResult.checks.keyValidAtAnchor === null
                    ? "N/A"
                    : vcResult.checks.keyValidAtAnchor
                    ? "Valid"
                    : "Revoked/Compromised"}
                </div>
                <div>On-Chain Status: {vcResult.checks.onChainStatus}</div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Legacy v1 Self-Reported Profile Section (clearly separated!) */}
      {isLegacyMode && (
        <Card className="border-amber-500/30 bg-amber-500/[0.04]">
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Legacy v1 Self-Reported Profile (Not an Institution-Issued Academic Credential)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {resolvingUsername || loadingLegacy ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <>
                <div className="text-xs text-zinc-300">
                  Legacy Status: <span className="font-mono">{verificationStatus}</span>
                </div>
                {verification && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <VerificationCard
                      icon={ShieldCheck}
                      label="Profile Holder"
                      value={verification.walletAddress}
                      mono
                    />
                    <VerificationCard
                      icon={Hash}
                      label="Legacy Profile Hash"
                      value={verification.profileHash || "N/A"}
                      mono
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 text-xs text-zinc-400">
                  <div className="flex items-center gap-1">
                    <Network className="h-3.5 w-3.5" /> {TARGET_NETWORK_NAME}
                  </div>
                  <div className="flex items-center gap-1 font-mono">
                    <FileCode2 className="h-3.5 w-3.5" /> {PROOFID_REGISTRY_ADDRESS.slice(0, 14)}...
                  </div>
                  <div className="flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> Self-reported v1 only
                  </div>
                  <div className="flex items-center gap-1 font-mono">
                    <Hash className="h-3.5 w-3.5" /> {targetWallet ?? "N/A"}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function VerifyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#08090c] text-zinc-100">
      <Navbar />
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="mx-auto max-w-3xl px-5 py-16">
              <Skeleton className="h-40 w-full" />
            </div>
          }
        >
          <VerifyContent />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
