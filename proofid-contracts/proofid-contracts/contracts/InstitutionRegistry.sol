// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/**
 * @title InstitutionRegistry
 * @notice Decentralized institutional trust anchor for CredChain Phase 2.
 *         Platform governance manages institution lifecycle (Pending -> Active -> Suspended -> Deactivated),
 *         while each institution manages its own administrators, authorized issuers, and cryptographic signing keys.
 *         Zero student PII is stored in this contract.
 */
contract InstitutionRegistry is AccessControlDefaultAdminRules {
    enum InstitutionStatus {
        None,
        Pending,
        Active,
        Suspended,
        Deactivated
    }

    struct Institution {
        bytes32 institutionId;
        string did;
        bytes32 metadataHash;
        InstitutionStatus status;
        uint64 createdAt;
        uint64 updatedAt;
    }

    struct IssuerRecord {
        bool authorized;
        uint64 authorizedAt;
        uint64 revokedAt;
    }

    struct SigningKeyRecord {
        bytes32 keyId;
        bytes32 publicKeyHash;
        string algorithm;
        bool active;
        bool compromised;
        uint64 authorizedAt;
        uint64 revokedAt;
        uint64 compromisedAt;
    }

    mapping(bytes32 => Institution) private institutions;
    mapping(bytes32 => mapping(address => bool)) private institutionAdmins;
    mapping(bytes32 => mapping(address => IssuerRecord)) private institutionIssuers;
    mapping(bytes32 => mapping(bytes32 => SigningKeyRecord)) private institutionKeys;

    bytes32[] private institutionIds;

    event InstitutionRegistered(
        bytes32 indexed institutionId,
        string did,
        bytes32 metadataHash,
        address indexed initialAdmin,
        InstitutionStatus status
    );
    event InstitutionStatusUpdated(
        bytes32 indexed institutionId,
        InstitutionStatus previousStatus,
        InstitutionStatus newStatus
    );
    event InstitutionAdminAdded(bytes32 indexed institutionId, address indexed admin);
    event InstitutionAdminRemoved(bytes32 indexed institutionId, address indexed admin);
    event IssuerAuthorized(bytes32 indexed institutionId, address indexed issuer, uint64 authorizedAt);
    event IssuerRevoked(bytes32 indexed institutionId, address indexed issuer, uint64 revokedAt);
    event SigningKeyRegistered(
        bytes32 indexed institutionId,
        bytes32 indexed keyId,
        bytes32 publicKeyHash,
        string algorithm,
        uint64 authorizedAt
    );
    event SigningKeyRevoked(
        bytes32 indexed institutionId,
        bytes32 indexed keyId,
        bool compromised,
        uint64 revokedAt
    );

    error InvalidInstitutionId();
    error InvalidDid();
    error InvalidAddress();
    error InvalidKeyId();
    error InvalidPublicKeyHash();
    error InstitutionAlreadyExists(bytes32 institutionId);
    error InstitutionNotFound(bytes32 institutionId);
    error InstitutionNotActive(bytes32 institutionId, InstitutionStatus currentStatus);
    error InvalidStatusTransition(InstitutionStatus fromStatus, InstitutionStatus toStatus);
    error NotInstitutionAdmin(bytes32 institutionId, address caller);
    error NotAdminOrGovernance(bytes32 institutionId, address caller);
    error IssuerAlreadyAuthorized(bytes32 institutionId, address issuer);
    error IssuerNotAuthorized(bytes32 institutionId, address issuer);
    error SigningKeyAlreadyExists(bytes32 institutionId, bytes32 keyId);
    error SigningKeyNotFound(bytes32 institutionId, bytes32 keyId);
    error SigningKeyNotActive(bytes32 institutionId, bytes32 keyId);

    constructor(
        uint48 initialGovernanceDelay,
        address initialGovernance
    ) AccessControlDefaultAdminRules(initialGovernanceDelay, initialGovernance) {}

    modifier onlyActiveInstitutionAdmin(bytes32 institutionId) {
        Institution storage inst = institutions[institutionId];
        if (inst.status == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        if (inst.status != InstitutionStatus.Active) {
            revert InstitutionNotActive(institutionId, inst.status);
        }
        if (!institutionAdmins[institutionId][msg.sender]) {
            revert NotInstitutionAdmin(institutionId, msg.sender);
        }
        _;
    }

    /**
     * @notice Register a new educational institution. Only platform governance may call this.
     *         Governance cannot authorize issuers on behalf of the institution.
     */
    function registerInstitution(
        bytes32 institutionId,
        string calldata did,
        bytes32 metadataHash,
        address initialAdmin,
        bool activateImmediately
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (institutionId == bytes32(0)) revert InvalidInstitutionId();
        if (bytes(did).length == 0) revert InvalidDid();
        if (initialAdmin == address(0)) revert InvalidAddress();
        if (institutions[institutionId].status != InstitutionStatus.None) {
            revert InstitutionAlreadyExists(institutionId);
        }

        InstitutionStatus initialStatus = activateImmediately
            ? InstitutionStatus.Active
            : InstitutionStatus.Pending;

        uint64 nowTs = uint64(block.timestamp);
        institutions[institutionId] = Institution({
            institutionId: institutionId,
            did: did,
            metadataHash: metadataHash,
            status: initialStatus,
            createdAt: nowTs,
            updatedAt: nowTs
        });
        institutionIds.push(institutionId);
        institutionAdmins[institutionId][initialAdmin] = true;

        emit InstitutionRegistered(institutionId, did, metadataHash, initialAdmin, initialStatus);
        emit InstitutionAdminAdded(institutionId, initialAdmin);
    }

    /**
     * @notice Transition institution lifecycle status. Deactivated institutions cannot be reactivated.
     */
    function setInstitutionStatus(
        bytes32 institutionId,
        InstitutionStatus newStatus
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        Institution storage inst = institutions[institutionId];
        InstitutionStatus prev = inst.status;
        if (prev == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        if (newStatus == InstitutionStatus.None || prev == InstitutionStatus.Deactivated) {
            revert InvalidStatusTransition(prev, newStatus);
        }
        if (prev == newStatus) revert InvalidStatusTransition(prev, newStatus);

        inst.status = newStatus;
        inst.updatedAt = uint64(block.timestamp);
        emit InstitutionStatusUpdated(institutionId, prev, newStatus);
    }

    function addInstitutionAdmin(bytes32 institutionId, address admin) external {
        Institution storage inst = institutions[institutionId];
        if (inst.status == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        if (inst.status == InstitutionStatus.Deactivated) {
            revert InstitutionNotActive(institutionId, inst.status);
        }
        if (admin == address(0)) revert InvalidAddress();
        if (
            !institutionAdmins[institutionId][msg.sender] &&
            !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)
        ) {
            revert NotAdminOrGovernance(institutionId, msg.sender);
        }

        institutionAdmins[institutionId][admin] = true;
        emit InstitutionAdminAdded(institutionId, admin);
    }

    function removeInstitutionAdmin(bytes32 institutionId, address admin) external {
        Institution storage inst = institutions[institutionId];
        if (inst.status == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        if (
            !institutionAdmins[institutionId][msg.sender] &&
            !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)
        ) {
            revert NotAdminOrGovernance(institutionId, msg.sender);
        }

        institutionAdmins[institutionId][admin] = false;
        emit InstitutionAdminRemoved(institutionId, admin);
    }

    function authorizeIssuer(
        bytes32 institutionId,
        address issuer
    ) external onlyActiveInstitutionAdmin(institutionId) {
        if (issuer == address(0)) revert InvalidAddress();
        IssuerRecord storage rec = institutionIssuers[institutionId][issuer];
        if (rec.authorized) revert IssuerAlreadyAuthorized(institutionId, issuer);

        uint64 nowTs = uint64(block.timestamp);
        rec.authorized = true;
        rec.authorizedAt = nowTs;
        rec.revokedAt = 0;

        emit IssuerAuthorized(institutionId, issuer, nowTs);
    }

    function revokeIssuer(bytes32 institutionId, address issuer) external {
        Institution storage inst = institutions[institutionId];
        if (inst.status == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        if (
            !institutionAdmins[institutionId][msg.sender] &&
            !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)
        ) {
            revert NotAdminOrGovernance(institutionId, msg.sender);
        }

        IssuerRecord storage rec = institutionIssuers[institutionId][issuer];
        if (!rec.authorized) revert IssuerNotAuthorized(institutionId, issuer);

        uint64 nowTs = uint64(block.timestamp);
        rec.authorized = false;
        rec.revokedAt = nowTs;

        emit IssuerRevoked(institutionId, issuer, nowTs);
    }

    function registerSigningKey(
        bytes32 institutionId,
        bytes32 keyId,
        bytes32 publicKeyHash,
        string calldata algorithm
    ) external onlyActiveInstitutionAdmin(institutionId) {
        _registerSigningKey(institutionId, keyId, publicKeyHash, algorithm);
    }

    function rotateSigningKey(
        bytes32 institutionId,
        bytes32 oldKeyId,
        bytes32 newKeyId,
        bytes32 newPublicKeyHash,
        string calldata newAlgorithm
    ) external onlyActiveInstitutionAdmin(institutionId) {
        SigningKeyRecord storage oldKey = institutionKeys[institutionId][oldKeyId];
        if (oldKey.authorizedAt == 0) revert SigningKeyNotFound(institutionId, oldKeyId);
        if (!oldKey.active) revert SigningKeyNotActive(institutionId, oldKeyId);

        uint64 nowTs = uint64(block.timestamp);
        oldKey.active = false;
        oldKey.revokedAt = nowTs;
        emit SigningKeyRevoked(institutionId, oldKeyId, false, nowTs);

        _registerSigningKey(institutionId, newKeyId, newPublicKeyHash, newAlgorithm);
    }

    function revokeSigningKey(
        bytes32 institutionId,
        bytes32 keyId,
        bool markCompromised
    ) external {
        Institution storage inst = institutions[institutionId];
        if (inst.status == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        if (
            !institutionAdmins[institutionId][msg.sender] &&
            !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)
        ) {
            revert NotAdminOrGovernance(institutionId, msg.sender);
        }

        SigningKeyRecord storage rec = institutionKeys[institutionId][keyId];
        if (rec.authorizedAt == 0) revert SigningKeyNotFound(institutionId, keyId);
        if (!rec.active && (!markCompromised || rec.compromised)) {
            revert SigningKeyNotActive(institutionId, keyId);
        }

        uint64 nowTs = uint64(block.timestamp);
        rec.active = false;
        if (rec.revokedAt == 0) {
            rec.revokedAt = nowTs;
        }
        if (markCompromised) {
            rec.compromised = true;
            rec.compromisedAt = nowTs;
        }

        emit SigningKeyRevoked(institutionId, keyId, markCompromised, nowTs);
    }

    function _registerSigningKey(
        bytes32 institutionId,
        bytes32 keyId,
        bytes32 publicKeyHash,
        string calldata algorithm
    ) internal {
        if (keyId == bytes32(0)) revert InvalidKeyId();
        if (publicKeyHash == bytes32(0)) revert InvalidPublicKeyHash();
        if (institutionKeys[institutionId][keyId].authorizedAt != 0) {
            revert SigningKeyAlreadyExists(institutionId, keyId);
        }

        uint64 nowTs = uint64(block.timestamp);
        institutionKeys[institutionId][keyId] = SigningKeyRecord({
            keyId: keyId,
            publicKeyHash: publicKeyHash,
            algorithm: algorithm,
            active: true,
            compromised: false,
            authorizedAt: nowTs,
            revokedAt: 0,
            compromisedAt: 0
        });

        emit SigningKeyRegistered(institutionId, keyId, publicKeyHash, algorithm, nowTs);
    }

    // ---- View Functions ----

    function totalInstitutions() external view returns (uint256) {
        return institutionIds.length;
    }

    function getInstitution(bytes32 institutionId) external view returns (Institution memory) {
        Institution memory inst = institutions[institutionId];
        if (inst.status == InstitutionStatus.None) revert InstitutionNotFound(institutionId);
        return inst;
    }

    function isInstitutionActive(bytes32 institutionId) external view returns (bool) {
        return institutions[institutionId].status == InstitutionStatus.Active;
    }

    function isInstitutionAdmin(bytes32 institutionId, address account) external view returns (bool) {
        return institutionAdmins[institutionId][account];
    }

    function isIssuerAuthorized(bytes32 institutionId, address issuer) external view returns (bool) {
        return
            institutions[institutionId].status == InstitutionStatus.Active &&
            institutionIssuers[institutionId][issuer].authorized;
    }

    function hasIssuerRoleRaw(bytes32 institutionId, address issuer) external view returns (bool) {
        return institutionIssuers[institutionId][issuer].authorized;
    }

    function getIssuerRecord(
        bytes32 institutionId,
        address issuer
    ) external view returns (IssuerRecord memory) {
        return institutionIssuers[institutionId][issuer];
    }

    function isSigningKeyActive(bytes32 institutionId, bytes32 keyId) external view returns (bool) {
        SigningKeyRecord storage rec = institutionKeys[institutionId][keyId];
        return
            institutions[institutionId].status == InstitutionStatus.Active &&
            rec.authorizedAt != 0 &&
            rec.active &&
            !rec.compromised;
    }

    function isSigningKeyValidAt(
        bytes32 institutionId,
        bytes32 keyId,
        uint64 timestamp
    ) external view returns (bool) {
        SigningKeyRecord storage rec = institutionKeys[institutionId][keyId];
        if (rec.authorizedAt == 0 || rec.compromised) return false;
        if (timestamp < rec.authorizedAt) return false;
        if (rec.revokedAt != 0 && timestamp > rec.revokedAt) return false;
        return true;
    }

    function getSigningKey(
        bytes32 institutionId,
        bytes32 keyId
    ) external view returns (SigningKeyRecord memory) {
        SigningKeyRecord memory rec = institutionKeys[institutionId][keyId];
        if (rec.authorizedAt == 0) revert SigningKeyNotFound(institutionId, keyId);
        return rec;
    }
}
