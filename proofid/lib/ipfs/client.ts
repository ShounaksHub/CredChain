import type { Hex } from "viem";
import type { OffChainProfileData } from "@/types/contracts";

/**
 * Produces a deterministic, canonical JSON representation of a student's
 * off-chain profile so identical logical profiles always yield the exact
 * same SHA-256 commitment regardless of input key ordering or whitespace.
 */
export function canonicalizeProfileData(data: Partial<OffChainProfileData> & Record<string, any>): string {
  const socialsData = data.socials || data.socialLinks || {};
  const github = String(socialsData.github || data.github || "").trim();
  const linkedin = String(socialsData.linkedin || data.linkedin || "").trim();
  const portfolio = String(socialsData.portfolio || data.portfolio || "").trim();

  const skills = [...(Array.isArray(data.skills) ? data.skills : [])]
    .map((s) => String(s).trim())
    .filter(Boolean)
    .sort();

  const achievements = (Array.isArray(data.achievements) ? data.achievements : [])
    .map((a: any) => ({
      date: String(a?.date || "").trim(),
      issuer: String(a?.issuer || "").trim(),
      title: String(a?.title || "").trim(),
    }))
    .filter((a) => a.title.length > 0)
    .sort((a, b) =>
      `${a.title}|${a.issuer}|${a.date}`.localeCompare(`${b.title}|${b.issuer}|${b.date}`)
    );

  const projects = (Array.isArray(data.projects) ? data.projects : [])
    .map((p: any) => ({
      description: String(p?.description || "").trim(),
      tags: [...(Array.isArray(p?.tags) ? p.tags : [])]
        .map((t) => String(t).trim())
        .filter(Boolean)
        .sort(),
      title: String(p?.title || "").trim(),
    }))
    .filter((p) => p.title.length > 0)
    .sort((a, b) => `${a.title}|${a.description}`.localeCompare(`${b.title}|${b.description}`));

  // Keys are strictly ordered alphabetically at every level
  const canonical = {
    achievements,
    bio: String(data.bio || "").trim(),
    department: String(data.department || "").trim(),
    fullName: String(data.fullName || "").trim(),
    graduationYear: String(data.graduationYear ?? "").trim(),
    projects,
    skills,
    socials: {
      github,
      linkedin,
      portfolio,
    },
    university: String(data.university || "").trim(),
    username: String(data.username || "").trim().toLowerCase(),
  };

  return JSON.stringify(canonical);
}

export async function generateProfileHash(data: Partial<OffChainProfileData> & Record<string, any>): Promise<Hex> {
  const json = canonicalizeProfileData(data);
  const encoded = new TextEncoder().encode(json);
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  const hashArray = new Uint8Array(hashBuffer);
  const hex = Array.from(hashArray)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return `0x${hex}` as Hex;
}

export async function verifyProfileIntegrity(
  profileData: Partial<OffChainProfileData> & Record<string, any>,
  expectedHash?: Hex | null
): Promise<boolean> {
  if (!profileData || !expectedHash) return false;
  if (/^0x0+$/.test(expectedHash)) return false;
  try {
    const computed = await generateProfileHash(profileData);
    return computed.toLowerCase() === expectedHash.toLowerCase();
  } catch {
    return false;
  }
}

export async function uploadProfileToIPFS(
  data: OffChainProfileData
): Promise<{ cid: string; hash: Hex }> {
  const hash = await generateProfileHash(data);
  const response = await fetch("/api/ipfs/upload", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ profile: data }),
  });

  if (!response.ok) {
    let errMessage = "Failed to upload profile";
    try {
      const errJson = await response.json();
      if (errJson?.error) errMessage = errJson.error;
    } catch {
      const errText = await response.text();
      if (errText) errMessage = errText;
    }
    throw new Error(errMessage);
  }

  const result = await response.json();
  return { cid: result.cid, hash };
}

export async function fetchProfileFromIPFS(
  identifier: string
): Promise<{ profile: OffChainProfileData; cid: string; walletAddress?: string }> {
  let cid = "";
  let walletAddress: string | undefined;

  if (identifier.startsWith("0x") && identifier.length === 42) {
    const res = await fetch(`/api/ipfs/resolve-wallet?walletAddress=${identifier.toLowerCase()}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Profile not found for wallet: ${identifier}`);
    }
    const data = await res.json();
    cid = data.cid;
    walletAddress = identifier.toLowerCase();
  } else if (identifier.match(/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|bafy[a-z0-9]{55})$/)) {
    cid = identifier;
  } else {
    const res = await fetch(`/api/ipfs/resolve-username?username=${encodeURIComponent(identifier.toLowerCase())}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Profile not found for username: ${identifier}`);
    }
    const data = await res.json();
    cid = data.cid;
    walletAddress = data.walletAddress;
  }

  if (!cid) {
    throw new Error("Could not resolve CID for profile");
  }

  const fetchRes = await fetch(`/api/ipfs/cat?cid=${encodeURIComponent(cid)}`, {
    cache: "no-store",
  });
  if (!fetchRes.ok) {
    throw new Error("Failed to fetch profile content from storage");
  }

  const profile = await fetchRes.json();
  return { profile, cid, walletAddress };
}
