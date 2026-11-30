import type { JWK } from "jose";
import type { PortableVcEnvelope, SupportedVcAlgorithm, W3CAcademicCredential } from "./schema";
import { generateInstitutionalKeyPair, signVerifiableCredentialJwt } from "./vc-jose";

/**
 * Abstract KMS boundary for institutional credential signing.
 * Production deployments should implement this interface backed by AWS KMS,
 * GCP Cloud KMS, Azure Key Vault, or HashiCorp Vault HSM.
 */
export interface InstitutionalKeyManager {
  readonly providerName: string;
  generateKey(
    institutionId: string,
    keyId: string,
    algorithm?: SupportedVcAlgorithm
  ): Promise<{ keyId: string; algorithm: SupportedVcAlgorithm; publicJwk: JWK; privateJwkRef: string }>;
  signCredential(params: {
    institutionId: string;
    keyId: string;
    algorithm: SupportedVcAlgorithm;
    privateJwkSerialized: string;
    vc: W3CAcademicCredential;
  }): Promise<PortableVcEnvelope>;
}

/**
 * Local server-isolated key manager for development and automated testing.
 * Private keys stay strictly inside the server DB/process and are never returned to clients.
 */
export class LocalServerKeyManager implements InstitutionalKeyManager {
  readonly providerName = "local-server-isolated-dev";

  async generateKey(
    _institutionId: string,
    keyId: string,
    algorithm: SupportedVcAlgorithm = "EdDSA"
  ) {
    const pair = await generateInstitutionalKeyPair(algorithm);
    return {
      keyId,
      algorithm: pair.algorithm,
      publicJwk: pair.publicJwk,
      privateJwkRef: JSON.stringify(pair.privateJwk),
    };
  }

  async signCredential(params: {
    institutionId: string;
    keyId: string;
    algorithm: SupportedVcAlgorithm;
    privateJwkSerialized: string;
    vc: W3CAcademicCredential;
  }): Promise<PortableVcEnvelope> {
    const privateJwk = JSON.parse(params.privateJwkSerialized) as JWK;
    return signVerifiableCredentialJwt({
      vc: params.vc,
      privateJwk,
      keyId: params.keyId,
      algorithm: params.algorithm,
    });
  }
}

export const defaultKeyManager: InstitutionalKeyManager = new LocalServerKeyManager();
