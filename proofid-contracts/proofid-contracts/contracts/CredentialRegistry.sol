// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IInstitutionRegistry {
    function isInstitutionActive(bytes32 institutionId) external view returns (bool);
    function isInstitutionAdmin(bytes32 institutionId, address account) external view returns (bool);
    function isIssuerAuthorized(bytes32 institutionId, address issuer) external view returns (bool);
    function hasIssuerRoleRaw(bytes32 institutionId, address issuer) external view returns (bool);
    function isSigningKeyActive(bytes32 institutionId, bytes32 keyId) external view returns (bool);
}

/**
 * @title CredentialRegistry
 * @notice Privacy-preserving on-chain commitment & lifecycle registry for CredChain Phase 2.
 *         Stores only opaque credential IDs, institution IDs, salted commitments, key IDs,
 *         timestamps, expiration, replacement chains, and revocation/suspension status.
 *         Zero plaintext student PII is stored on-chain.
 */
contract CredentialRegistry {
    enum CredentialStatus {
        None,
        Active,
        Suspended,
        Revoked,
        Superseded
    }

    struct CredentialAnchor {
        bytes32 credentialId;
        bytes32 institutionId;
        bytes32 commitment;
        bytes32 keyId;
        address issuer;
        uint64 issuedAt;
        uint64 anchoredAt;
        uint64 expiresAt;
        uint64 statusUpdatedAt;
        CredentialStatus status;
        bytes32 supersededBy;
        bytes32 replacedFrom;
        bytes32 statusReasonHash;
    }

    IInstitutionRegistry public immutable institutionRegistry;

    mapping(bytes32 => CredentialAnchor) private credentials;
    bytes32[] private credentialIds;

    event CredentialIssued(
        bytes32 indexed credentialId,
        bytes32 indexed institutionId,
        bytes32 indexed keyId,
        address issuer,
        bytes32 commitment,
        uint64 issuedAt,
        uint64 anchoredAt,
        uint64 expiresAt
    );
    event CredentialReplaced(
        bytes32 indexed oldCredentialId,
        bytes32 indexed newCredentialId,
        bytes32 indexed institutionId,
        address issuer,
        bytes32 newCommitment
    );
    event CredentialStatusChanged(
        bytes32 indexed credentialId,
        bytes32 indexed institutionId,
        CredentialStatus previousStatus,
        CredentialStatus newStatus,
        bytes32 reasonHash,
        address actor
    );

    error InvalidCredentialId();
    error InvalidCommitment();
    error InvalidTimestamp();
    error CredentialAlreadyExists(bytes32 credentialId);
    error CredentialNotFound(bytes32 credentialId);
    error UnauthorizedIssuer(bytes32 institutionId, address caller);
    error UnauthorizedInstitutionActor(bytes32 institutionId, address caller);
    error InactiveSigningKey(bytes32 institutionId, bytes32 keyId);
    error InvalidCredentialStatus(bytes32 credentialId, CredentialStatus currentStatus);

    constructor(address institutionRegistryAddress) {
        if (institutionRegistryAddress == address(0)) revert InvalidCredentialId();
        institutionRegistry = IInstitutionRegistry(institutionRegistryAddress);
    }

    /**
     * @notice Anchor a newly signed W3C Verifiable Credential commitment on-chain.
     *         Only an active authorized issuer of an active institution using an active signing key may call.
     */
    function issueCredential(
        bytes32 credentialId,
        bytes32 institutionId,
        bytes32 commitment,
        bytes32 keyId,
        uint64 issuedAt,
        uint64 expiresAt
    ) external {
        _issue(credentialId, institutionId, commitment, keyId, issuedAt, expiresAt, bytes32(0));
    }

    /**
     * @notice Atomically supersede an existing credential with a corrected/replacement credential.
     */
    function replaceCredential(
        bytes32 oldCredentialId,
        bytes32 newCredentialId,
        bytes32 newCommitment,
        bytes32 keyId,
        uint64 issuedAt,
        uint64 expiresAt
    ) external {
        CredentialAnchor storage oldCred = credentials[oldCredentialId];
        if (oldCred.status == CredentialStatus.None) revert CredentialNotFound(oldCredentialId);
        if (
            oldCred.status != CredentialStatus.Active &&
            oldCred.status != CredentialStatus.Suspended
        ) {
            revert InvalidCredentialStatus(oldCredentialId, oldCred.status);
        }

        bytes32 institutionId = oldCred.institutionId;
        CredentialStatus prevStatus = oldCred.status;

        oldCred.status = CredentialStatus.Superseded;
        oldCred.supersededBy = newCredentialId;
        oldCred.statusUpdatedAt = uint64(block.timestamp);

        _issue(newCredentialId, institutionId, newCommitment, keyId, issuedAt, expiresAt, oldCredentialId);

        emit CredentialStatusChanged(
            oldCredentialId,
            institutionId,
            prevStatus,
            CredentialStatus.Superseded,
            bytes32(0),
            msg.sender
        );
        emit CredentialReplaced(
            oldCredentialId,
            newCredentialId,
            institutionId,
            msg.sender,
            newCommitment
        );
    }

    /**
     * @notice Permanently revoke an Active or Suspended credential. Cannot be reinstated once revoked.
     */
    function revokeCredential(bytes32 credentialId, bytes32 reasonHash) external {
        CredentialAnchor storage cred = credentials[credentialId];
        if (cred.status == CredentialStatus.None) revert CredentialNotFound(credentialId);
        if (
            cred.status != CredentialStatus.Active &&
            cred.status != CredentialStatus.Suspended
        ) {
            revert InvalidCredentialStatus(credentialId, cred.status);
        }
        _requireInstitutionActor(cred.institutionId);

        CredentialStatus prev = cred.status;
        cred.status = CredentialStatus.Revoked;
        cred.statusUpdatedAt = uint64(block.timestamp);
        cred.statusReasonHash = reasonHash;

        emit CredentialStatusChanged(
            credentialId,
            cred.institutionId,
            prev,
            CredentialStatus.Revoked,
            reasonHash,
            msg.sender
        );
    }

    function suspendCredential(bytes32 credentialId, bytes32 reasonHash) external {
        CredentialAnchor storage cred = credentials[credentialId];
        if (cred.status == CredentialStatus.None) revert CredentialNotFound(credentialId);
        if (cred.status != CredentialStatus.Active) {
            revert InvalidCredentialStatus(credentialId, cred.status);
        }
        _requireInstitutionActor(cred.institutionId);

        cred.status = CredentialStatus.Suspended;
        cred.statusUpdatedAt = uint64(block.timestamp);
        cred.statusReasonHash = reasonHash;

        emit CredentialStatusChanged(
            credentialId,
            cred.institutionId,
            CredentialStatus.Active,
            CredentialStatus.Suspended,
            reasonHash,
            msg.sender
        );
    }

    function reinstateCredential(bytes32 credentialId) external {
        CredentialAnchor storage cred = credentials[credentialId];
        if (cred.status == CredentialStatus.None) revert CredentialNotFound(credentialId);
        if (cred.status != CredentialStatus.Suspended) {
            revert InvalidCredentialStatus(credentialId, cred.status);
        }
        if (!institutionRegistry.isIssuerAuthorized(cred.institutionId, msg.sender)) {
            revert UnauthorizedIssuer(cred.institutionId, msg.sender);
        }

        cred.status = CredentialStatus.Active;
        cred.statusUpdatedAt = uint64(block.timestamp);
        cred.statusReasonHash = bytes32(0);

        emit CredentialStatusChanged(
            credentialId,
            cred.institutionId,
            CredentialStatus.Suspended,
            CredentialStatus.Active,
            bytes32(0),
            msg.sender
        );
    }

    function _issue(
        bytes32 credentialId,
        bytes32 institutionId,
        bytes32 commitment,
        bytes32 keyId,
        uint64 issuedAt,
        uint64 expiresAt,
        bytes32 replacedFrom
    ) internal {
        if (credentialId == bytes32(0)) revert InvalidCredentialId();
        if (commitment == bytes32(0)) revert InvalidCommitment();
        if (credentials[credentialId].status != CredentialStatus.None) {
            revert CredentialAlreadyExists(credentialId);
        }
        if (!institutionRegistry.isIssuerAuthorized(institutionId, msg.sender)) {
            revert UnauthorizedIssuer(institutionId, msg.sender);
        }
        if (!institutionRegistry.isSigningKeyActive(institutionId, keyId)) {
            revert InactiveSigningKey(institutionId, keyId);
        }
        if (issuedAt == 0 || (expiresAt != 0 && expiresAt <= block.timestamp)) {
            revert InvalidTimestamp();
        }

        uint64 nowTs = uint64(block.timestamp);
        credentials[credentialId] = CredentialAnchor({
            credentialId: credentialId,
            institutionId: institutionId,
            commitment: commitment,
            keyId: keyId,
            issuer: msg.sender,
            issuedAt: issuedAt,
            anchoredAt: nowTs,
            expiresAt: expiresAt,
            statusUpdatedAt: nowTs,
            status: CredentialStatus.Active,
            supersededBy: bytes32(0),
            replacedFrom: replacedFrom,
            statusReasonHash: bytes32(0)
        });
        credentialIds.push(credentialId);

        emit CredentialIssued(
            credentialId,
            institutionId,
            keyId,
            msg.sender,
            commitment,
            issuedAt,
            nowTs,
            expiresAt
        );
    }

    function _requireInstitutionActor(bytes32 institutionId) internal view {
        bool isIssuer = institutionRegistry.hasIssuerRoleRaw(institutionId, msg.sender);
        bool isAdmin = institutionRegistry.isInstitutionAdmin(institutionId, msg.sender);
        if (!isIssuer && !isAdmin) {
            revert UnauthorizedInstitutionActor(institutionId, msg.sender);
        }
    }

    // ---- View Functions ----

    function totalCredentials() external view returns (uint256) {
        return credentialIds.length;
    }

    function getCredential(bytes32 credentialId) external view returns (CredentialAnchor memory) {
        CredentialAnchor memory cred = credentials[credentialId];
        if (cred.status == CredentialStatus.None) revert CredentialNotFound(credentialId);
        return cred;
    }

    function verifyCommitment(
        bytes32 credentialId,
        bytes32 commitment
    ) external view returns (bool matches, CredentialStatus status, bool expired) {
        CredentialAnchor memory cred = credentials[credentialId];
        if (cred.status == CredentialStatus.None) {
            return (false, CredentialStatus.None, false);
        }
        matches = (cred.commitment == commitment);
        status = cred.status;
        expired = (cred.expiresAt != 0 && block.timestamp > cred.expiresAt);
    }
}
