import { ethers } from "hardhat";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying CredChain Phase 2 contracts with:", deployer.address);

  const ProofIDRegistry = await ethers.getContractFactory("ProofIDRegistry");
  const proofId = await ProofIDRegistry.deploy(deployer.address);
  await proofId.waitForDeployment();

  const InstitutionRegistry = await ethers.getContractFactory("InstitutionRegistry");
  const institutionRegistry = await InstitutionRegistry.deploy(0, deployer.address);
  await institutionRegistry.waitForDeployment();

  const CredentialRegistry = await ethers.getContractFactory("CredentialRegistry");
  const credentialRegistry = await CredentialRegistry.deploy(
    await institutionRegistry.getAddress()
  );
  await credentialRegistry.waitForDeployment();

  const output = {
    network: (await ethers.provider.getNetwork()).chainId.toString(),
    deployer: deployer.address,
    ProofIDRegistry: await proofId.getAddress(),
    InstitutionRegistry: await institutionRegistry.getAddress(),
    CredentialRegistry: await credentialRegistry.getAddress(),
  };

  console.log(JSON.stringify(output, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
