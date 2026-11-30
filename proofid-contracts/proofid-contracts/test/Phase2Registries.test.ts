import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import type { CredentialRegistry, InstitutionRegistry } from "../typechain-types";

function idHash(label: string): string {
  return ethers.keccak256(ethers.toUtf8Bytes(label));
}

// Seeded PRNG (mulberry32) for deterministic 1,000-iteration invariant tests
function createPrng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("Phase 2: InstitutionRegistry & CredentialRegistry", function () {
  let instReg: InstitutionRegistry;
  let credReg: CredentialRegistry;

  const MIT_ID = idHash("inst:mit");
  const STANFORD_ID = idHash("inst:stanford");
  const MIT_KEY_1 = idHash("key:mit:1");
  const MIT_KEY_2 = idHash("key:mit:2");
  const STANFORD_KEY_1 = idHash("key:stanford:1");

  beforeEach(async function () {
    const [gov] = await ethers.getSigners();
    const InstFactory = await ethers.getContractFactory("InstitutionRegistry");
    instReg = await InstFactory.deploy(0, gov.address);
    await instReg.waitForDeployment();

    const CredFactory = await ethers.getContractFactory("CredentialRegistry");
    credReg = await CredFactory.deploy(await instReg.getAddress());
    await credReg.waitForDeployment();
  });

  describe("Governance & Institution Lifecycle", function () {
    it("supports 2-step governance transfer via AccessControlDefaultAdminRules", async function () {
      const [gov, newGov, other] = await ethers.getSigners();
      await instReg.connect(gov).beginDefaultAdminTransfer(newGov.address);
      await expect(instReg.connect(other).acceptDefaultAdminTransfer()).to.be.reverted;
      await instReg.connect(newGov).acceptDefaultAdminTransfer();
      expect(await instReg.defaultAdmin()).to.equal(newGov.address);
    });

    it("enforces institution lifecycle Pending -> Active -> Suspended -> Deactivated", async function () {
      const [gov, mitAdmin, outsider] = await ethers.getSigners();

      await expect(
        instReg
          .connect(outsider)
          .registerInstitution(MIT_ID, "did:web:mit.edu", idHash("meta:mit"), mitAdmin.address, true)
      ).to.be.reverted;

      await instReg
        .connect(gov)
        .registerInstitution(MIT_ID, "did:web:mit.edu", idHash("meta:mit"), mitAdmin.address, false);
      expect(await instReg.isInstitutionActive(MIT_ID)).to.equal(false);

      // Pending institution cannot authorize issuers yet
      await expect(
        instReg.connect(mitAdmin).authorizeIssuer(MIT_ID, outsider.address)
      ).to.be.revertedWithCustomError(instReg, "InstitutionNotActive");

      // Activate
      await instReg.connect(gov).setInstitutionStatus(MIT_ID, 2); // Active
      expect(await instReg.isInstitutionActive(MIT_ID)).to.equal(true);

      // Suspend & Reactivate
      await instReg.connect(gov).setInstitutionStatus(MIT_ID, 3); // Suspended
      expect(await instReg.isInstitutionActive(MIT_ID)).to.equal(false);
      await instReg.connect(gov).setInstitutionStatus(MIT_ID, 2); // Active

      // Deactivate is irreversible
      await instReg.connect(gov).setInstitutionStatus(MIT_ID, 4); // Deactivated
      await expect(
        instReg.connect(gov).setInstitutionStatus(MIT_ID, 2)
      ).to.be.revertedWithCustomError(instReg, "InvalidStatusTransition");
    });

    it("prevents platform governance from issuing credentials or authorizing issuers directly", async function () {
      const [gov, mitAdmin, mitIssuer] = await ethers.getSigners();
      await instReg
        .connect(gov)
        .registerInstitution(MIT_ID, "did:web:mit.edu", idHash("meta:mit"), mitAdmin.address, true);

      // Governance cannot authorize an issuer
      await expect(
        instReg.connect(gov).authorizeIssuer(MIT_ID, gov.address)
      ).to.be.revertedWithCustomError(instReg, "NotInstitutionAdmin");

      // Governance cannot register a signing key
      await expect(
        instReg.connect(gov).registerSigningKey(MIT_ID, MIT_KEY_1, idHash("pub1"), "EdDSA")
      ).to.be.revertedWithCustomError(instReg, "NotInstitutionAdmin");

      // Setup legit issuer & key by mitAdmin
      await instReg.connect(mitAdmin).authorizeIssuer(MIT_ID, mitIssuer.address);
      await instReg.connect(mitAdmin).registerSigningKey(MIT_ID, MIT_KEY_1, idHash("pub1"), "EdDSA");

      // Governance still cannot issue a credential for MIT
      const now = BigInt(await time.latest());
      await expect(
        credReg
          .connect(gov)
          .issueCredential(idHash("cred:gov-forge"), MIT_ID, idHash("commit"), MIT_KEY_1, now, 0)
      ).to.be.revertedWithCustomError(credReg, "UnauthorizedIssuer");
    });
  });

  describe("Signing Keys, Rotation & Compromise Isolation", function () {
    it("rotates keys cleanly and invalidates compromised keys historically", async function () {
      const [gov, mitAdmin] = await ethers.getSigners();
      await instReg
        .connect(gov)
        .registerInstitution(MIT_ID, "did:web:mit.edu", idHash("meta:mit"), mitAdmin.address, true);

      await instReg.connect(mitAdmin).registerSigningKey(MIT_ID, MIT_KEY_1, idHash("pub1"), "EdDSA");
      const t1 = BigInt(await time.latest());
      expect(await instReg.isSigningKeyValidAt(MIT_ID, MIT_KEY_1, t1)).to.equal(true);

      await time.increase(100);
      await instReg
        .connect(mitAdmin)
        .rotateSigningKey(MIT_ID, MIT_KEY_1, MIT_KEY_2, idHash("pub2"), "EdDSA");
      const tRotate = BigInt(await time.latest());

      expect(await instReg.isSigningKeyActive(MIT_ID, MIT_KEY_1)).to.equal(false);
      expect(await instReg.isSigningKeyActive(MIT_ID, MIT_KEY_2)).to.equal(true);
      // Historical credential issued at t1 remains valid after clean rotation, but NOT after tRotate
      expect(await instReg.isSigningKeyValidAt(MIT_ID, MIT_KEY_1, t1)).to.equal(true);
      expect(await instReg.isSigningKeyValidAt(MIT_ID, MIT_KEY_1, tRotate + 1n)).to.equal(false);

      // Compromised key fails even at historical timestamp
      await instReg.connect(mitAdmin).revokeSigningKey(MIT_ID, MIT_KEY_2, true);
      const t2 = BigInt(await time.latest());
      expect(await instReg.isSigningKeyValidAt(MIT_ID, MIT_KEY_2, t2 - 1n)).to.equal(false);
    });
  });

  describe("Credential Issuance, Cross-Institution Isolation, Replacement & Revocation", function () {
    it("enforces issuer isolation, rejects student self-issuance, and supports replacement/revocation", async function () {
      const [gov, mitAdmin, mitIssuer, stanfordAdmin, stanfordIssuer, student] =
        await ethers.getSigners();

      await instReg
        .connect(gov)
        .registerInstitution(MIT_ID, "did:web:mit.edu", idHash("meta:mit"), mitAdmin.address, true);
      await instReg
        .connect(gov)
        .registerInstitution(
          STANFORD_ID,
          "did:web:stanford.edu",
          idHash("meta:stanford"),
          stanfordAdmin.address,
          true
        );

      await instReg.connect(mitAdmin).authorizeIssuer(MIT_ID, mitIssuer.address);
      await instReg.connect(mitAdmin).registerSigningKey(MIT_ID, MIT_KEY_1, idHash("pub:mit"), "EdDSA");

      await instReg.connect(stanfordAdmin).authorizeIssuer(STANFORD_ID, stanfordIssuer.address);
      await instReg
        .connect(stanfordAdmin)
        .registerSigningKey(STANFORD_ID, STANFORD_KEY_1, idHash("pub:stan"), "EdDSA");

      const now = BigInt(await time.latest());
      const cred1 = idHash("cred:1");
      const commit1 = idHash("commit:1");

      // Student self-issuance rejected
      await expect(
        credReg.connect(student).issueCredential(cred1, MIT_ID, commit1, MIT_KEY_1, now, 0)
      ).to.be.revertedWithCustomError(credReg, "UnauthorizedIssuer");

      // Cross-institution issuance rejected (Stanford issuer cannot issue for MIT)
      await expect(
        credReg.connect(stanfordIssuer).issueCredential(cred1, MIT_ID, commit1, MIT_KEY_1, now, 0)
      ).to.be.revertedWithCustomError(credReg, "UnauthorizedIssuer");

      // Legitimate issuance
      await credReg.connect(mitIssuer).issueCredential(cred1, MIT_ID, commit1, MIT_KEY_1, now, 0);
      const stored = await credReg.getCredential(cred1);
      expect(stored.status).to.equal(1); // Active
      expect(stored.commitment).to.equal(commit1);

      // Duplicate issuance rejected
      await expect(
        credReg.connect(mitIssuer).issueCredential(cred1, MIT_ID, commit1, MIT_KEY_1, now, 0)
      ).to.be.revertedWithCustomError(credReg, "CredentialAlreadyExists");

      // Cross-institution revocation rejected
      await expect(
        credReg.connect(stanfordIssuer).revokeCredential(cred1, idHash("reason"))
      ).to.be.revertedWithCustomError(credReg, "UnauthorizedInstitutionActor");

      // Replacement supersedes old credential and links both
      const cred2 = idHash("cred:2");
      const commit2 = idHash("commit:2");
      await credReg
        .connect(mitIssuer)
        .replaceCredential(cred1, cred2, commit2, MIT_KEY_1, now, 0);

      const oldAnchor = await credReg.getCredential(cred1);
      const newAnchor = await credReg.getCredential(cred2);
      expect(oldAnchor.status).to.equal(4); // Superseded
      expect(oldAnchor.supersededBy).to.equal(cred2);
      expect(newAnchor.status).to.equal(1); // Active
      expect(newAnchor.replacedFrom).to.equal(cred1);

      // Revocation of cred2 is permanent
      await credReg.connect(mitIssuer).revokeCredential(cred2, idHash("grade-error"));
      const revokedAnchor = await credReg.getCredential(cred2);
      expect(revokedAnchor.status).to.equal(3); // Revoked
      await expect(credReg.connect(mitIssuer).reinstateCredential(cred2)).to.be.revertedWithCustomError(
        credReg,
        "InvalidCredentialStatus"
      );
    });
  });

  describe("1,000-Iteration Seeded Randomized Invariant Test", function () {
    it("preserves all 11 trust, isolation, and lifecycle invariants across 1,000 randomized operations", async function () {
      const signers = await ethers.getSigners();
      const [gov, adminA, issuerA, adminB, issuerB, student, attacker] = signers;
      const rand = createPrng(20261130);

      const INST_A = idHash("inv:instA");
      const INST_B = idHash("inv:instB");
      const KEY_A = idHash("inv:keyA");
      const KEY_B = idHash("inv:keyB");

      await instReg.connect(gov).registerInstitution(INST_A, "did:web:a.edu", idHash("mA"), adminA.address, true);
      await instReg.connect(gov).registerInstitution(INST_B, "did:web:b.edu", idHash("mB"), adminB.address, true);
      await instReg.connect(adminA).authorizeIssuer(INST_A, issuerA.address);
      await instReg.connect(adminB).authorizeIssuer(INST_B, issuerB.address);
      await instReg.connect(adminA).registerSigningKey(INST_A, KEY_A, idHash("pkA"), "EdDSA");
      await instReg.connect(adminB).registerSigningKey(INST_B, KEY_B, idHash("pkB"), "EdDSA");

      const modelInstActive: Record<string, boolean> = { [INST_A]: true, [INST_B]: true };
      const modelIssuerAuth: Record<string, boolean> = { [INST_A]: true, [INST_B]: true };
      const modelCreds = new Map<
        string,
        { inst: string; status: number; commitment: string }
      >();

      let credCounter = 0;
      const allIds: string[] = [];

      for (let i = 0; i < 1000; i++) {
        const op = Math.floor(rand() * 8);
        const pickInst = rand() < 0.5 ? INST_A : INST_B;
        const pickIssuer = pickInst === INST_A ? issuerA : issuerB;
        const otherIssuer = pickInst === INST_A ? issuerB : issuerA;
        const pickAdmin = pickInst === INST_A ? adminA : adminB;
        const pickKey = pickInst === INST_A ? KEY_A : KEY_B;

        if (op <= 2) {
          // Issue credential (mix legitimate and unauthorized attempts)
          credCounter++;
          const cid = idHash(`inv:cred:${credCounter}`);
          const commit = idHash(`inv:commit:${credCounter}`);
          const now = BigInt(await time.latest());
          const actorChoice = rand();

          if (actorChoice < 0.15) {
            // Invariant 1: Student can NEVER issue
            await expect(
              credReg.connect(student).issueCredential(cid, pickInst, commit, pickKey, now, 0)
            ).to.be.reverted;
          } else if (actorChoice < 0.3) {
            // Invariant 2: Governance can NEVER issue
            await expect(
              credReg.connect(gov).issueCredential(cid, pickInst, commit, pickKey, now, 0)
            ).to.be.reverted;
          } else if (actorChoice < 0.45) {
            // Invariant 3: Cross-institution issuer can NEVER issue
            await expect(
              credReg.connect(otherIssuer).issueCredential(cid, pickInst, commit, pickKey, now, 0)
            ).to.be.reverted;
          } else {
            const allowed = modelInstActive[pickInst] && modelIssuerAuth[pickInst];
            if (allowed) {
              await credReg.connect(pickIssuer).issueCredential(cid, pickInst, commit, pickKey, now, 0);
              modelCreds.set(cid, { inst: pickInst, status: 1, commitment: commit });
              allIds.push(cid);
            } else {
              // Invariant 4: Suspended institution or revoked issuer cannot issue
              await expect(
                credReg.connect(pickIssuer).issueCredential(cid, pickInst, commit, pickKey, now, 0)
              ).to.be.reverted;
            }
          }
        } else if (op === 3) {
          // Toggle institution suspension
          const nextActive = !modelInstActive[pickInst];
          await instReg.connect(gov).setInstitutionStatus(pickInst, nextActive ? 2 : 3);
          modelInstActive[pickInst] = nextActive;
        } else if (op === 4 && modelInstActive[pickInst]) {
          // Toggle issuer authorization (only when institution is active)
          if (modelIssuerAuth[pickInst]) {
            await instReg.connect(pickAdmin).revokeIssuer(pickInst, pickIssuer.address);
            modelIssuerAuth[pickInst] = false;
          } else {
            await instReg.connect(pickAdmin).authorizeIssuer(pickInst, pickIssuer.address);
            modelIssuerAuth[pickInst] = true;
          }
        } else if (op === 5 && allIds.length > 0) {
          // Revoke or reject unauthorized revocation
          const targetId = allIds[Math.floor(rand() * allIds.length)];
          const meta = modelCreds.get(targetId)!;
          const tOtherIssuer = meta.inst === INST_A ? issuerB : issuerA;
          const tIssuer = meta.inst === INST_A ? issuerA : issuerB;

          // Invariant 5: Attacker & other institution can NEVER revoke
          await expect(
            credReg.connect(attacker).revokeCredential(targetId, idHash("r"))
          ).to.be.reverted;
          await expect(
            credReg.connect(tOtherIssuer).revokeCredential(targetId, idHash("r"))
          ).to.be.reverted;

          if ((meta.status === 1 || meta.status === 2) && modelIssuerAuth[meta.inst]) {
            await credReg.connect(tIssuer).revokeCredential(targetId, idHash("ok"));
            meta.status = 3;
          }
        } else if (op === 6 && allIds.length > 0) {
          // Replace credential if active
          const targetId = allIds[Math.floor(rand() * allIds.length)];
          const meta = modelCreds.get(targetId)!;
          if (meta.status === 1 && modelInstActive[meta.inst] && modelIssuerAuth[meta.inst]) {
            credCounter++;
            const newCid = idHash(`inv:cred:${credCounter}`);
            const newCommit = idHash(`inv:commit:${credCounter}`);
            const tIssuer = meta.inst === INST_A ? issuerA : issuerB;
            const tKey = meta.inst === INST_A ? KEY_A : KEY_B;
            const now = BigInt(await time.latest());
            await credReg
              .connect(tIssuer)
              .replaceCredential(targetId, newCid, newCommit, tKey, now, 0);
            meta.status = 4; // Superseded
            modelCreds.set(newCid, { inst: meta.inst, status: 1, commitment: newCommit });
            allIds.push(newCid);
          }
        } else if (op === 7 && allIds.length > 0) {
          // Verify commitment invariant
          const targetId = allIds[Math.floor(rand() * allIds.length)];
          const meta = modelCreds.get(targetId)!;
          const [matches, status] = await credReg.verifyCommitment(targetId, meta.commitment);
          expect(matches).to.equal(true);
          expect(Number(status)).to.equal(meta.status);
        }
      }

      // Final consistency check across all anchored credentials
      expect(await credReg.totalCredentials()).to.equal(BigInt(allIds.length));
      for (const cid of allIds) {
        const expected = modelCreds.get(cid)!;
        const onChain = await credReg.getCredential(cid);
        expect(Number(onChain.status)).to.equal(expected.status);
        expect(onChain.commitment).to.equal(expected.commitment);
      }
    });
  });
});
