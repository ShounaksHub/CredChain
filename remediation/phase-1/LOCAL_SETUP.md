# Local Execution & Testing Guide

## 1. Start Local Hardhat Node & Deploy Contract
```powershell
cd proofid-contracts/proofid-contracts
npm ci
npx hardhat test
npx hardhat node --port 8545
# In another terminal:
npx hardhat run scripts/deploy.ts --network localhost
```

## 2. Configure & Run Frontend (`proofid`)
Create `proofid/.env.local` from `proofid/.env.example`:
```env
NEXT_PUBLIC_CHAIN_ID=31337
NEXT_PUBLIC_PROOFID_REGISTRY_ADDRESS=<DEPLOYED_LOCAL_ADDRESS>
NEXT_PUBLIC_RPC_URL=http://127.0.0.1:8545
RPC_URL=http://127.0.0.1:8545
ADMIN_WALLET=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
ALLOW_LOCAL_DB=1
ALLOW_INSECURE_LOCAL_COOKIE=1
```
Then build and run:
```powershell
cd proofid
npm ci
npx eslint .
npx tsc --noEmit
npm run build
npm run start
```
