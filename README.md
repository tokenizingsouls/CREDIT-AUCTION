# 3xcaliCredit-auction

Auction contract with scripts to execute. This is forked from the Gnosis ido-contracts with key modifications:

No auctioning token will be distributed and expected from the contract to start an auction
events emitted when users claim after settlement. If their sell orders are above the clearing price, then an event will be emitted with the amount they should receive. If not, they will receive the bidding token.
After all the users have claimed, then we can run a script that will collect all the data on-chain and a second one to construct the Merkle tree (used to instantiate the AuctionClaim contract). The AuctionClaim is not requiring any modification. With the hash root, users will be able to claim the corresponding amount (TGE vs vested managed by the contract).

The main logic of the batch auction remains the same.

## Setup

### Install dependencies

```bash
yarn install
```

### Compile contracts

```bash
yarn build
```

### Run tests

```bash
yarn test
```

### Creating a new auction

Modify the parameters in the `src/deploy/deployer_creditAuction.ts` file and run:

```bash
yarn deploy --network localhost
```

### Generate Merkle tree

```bash
yarn hardhat merkleTreeGenerator
```

### How to use the scripts

Follow the instruction in the following Notion [doc](https://www.notion.so/3six9/Setup-the-localhost-test-env-65849834bee64b6a84e8de9cadec3269?pvs=4)
