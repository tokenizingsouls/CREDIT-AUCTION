import "@nomiclabs/hardhat-etherscan";
import "@nomiclabs/hardhat-waffle";
import dotenv from "dotenv";
import { utils } from "ethers";
import "hardhat-deploy";
import type { HttpNetworkUserConfig } from "hardhat/types";
import yargs from "yargs";

import { claimParticipantOrder } from "./src/tasks/claim_participant_order";
import { claimReferral } from "./src/tasks/claim_referral";
import { clearAuction } from "./src/tasks/clear_auction";
import { clearAuctionSimplified } from "./src/tasks/clear_auction_simplifed";
import { createTestToken } from "./src/tasks/create_new_test_token";
import { createReferralCode } from "./src/tasks/create_referral_code";
import { fetchWinningBidders } from "./src/tasks/fetch_winning_bidders";
import { fundReferralManager } from "./src/tasks/fund_referral_manager";
import { generateSignatures } from "./src/tasks/generateSignatures";
import { getBalance } from "./src/tasks/get_balance";
import { initiateAuction } from "./src/tasks/initiate_new_auction";
import { merkleTreeGenerator } from "./src/tasks/merkle_tree_generator";
import { placeManyOrders } from "./src/tasks/placeManyOrders";

const argv = yargs
  .option("network", {
    type: "string",
    default: "hardhat",
  })
  .help(false)
  .version(false).argv;

// Load environment variables.
dotenv.config();
const {
  GAS_PRICE_GWEI,
  ALCHEMY_API_KEY,
  MNEMONIC,
  MY_ETHERSCAN_API_KEY,
  PK,
} = process.env;

const DEFAULT_MNEMONIC =
  "candy maple cake sugar pudding cream honey rich smooth crumble sweet treat";

const sharedNetworkConfig: HttpNetworkUserConfig = {};
if (PK) {
  sharedNetworkConfig.accounts = [PK];
} else {
  sharedNetworkConfig.accounts = {
    mnemonic: MNEMONIC || DEFAULT_MNEMONIC,
  };
}

if (
  ["rinkeby", "goerli", "mainnet"].includes(argv.network) &&
  ALCHEMY_API_KEY === undefined
) {
  throw new Error(
    `Could not find Alchemy key in env, unable to connect to network ${argv.network}`,
  );
}

initiateAuction();
clearAuction();
clearAuctionSimplified();
generateSignatures();
placeManyOrders();
createTestToken();
fetchWinningBidders();
merkleTreeGenerator();
createReferralCode();
claimParticipantOrder();
getBalance();
fundReferralManager();
claimReferral();

export default {
  paths: {
    artifacts: "build/artifacts",
    cache: "build/cache",
    deploy: "src/deploy",
    sources: "contracts",
  },
  solidity: {
    compilers: [
      {
        // used to compile WETH9.sol
        version: "0.5.5",
      },
      {
        version: "0.8.20",
      },
    ],
    settings: {
      optimizer: {
        enabled: true,
        runs: 10000,
      },
    },
  },
  networks: {
    hardhat: {
      accounts: {
        count: 100,
        accountsBalance: "1000000000000000000000000000000",
      },
    },
    mainnet: {
      ...sharedNetworkConfig,
      url: `https://eth-mainnet.g.alchemy.com/v2/${ALCHEMY_API_KEY}`,
      gasPrice: GAS_PRICE_GWEI
        ? parseInt(
            utils.parseUnits(GAS_PRICE_GWEI.toString(), "gwei").toString(),
          )
        : "auto",
    },
    arbitrum: {
      ...sharedNetworkConfig,
      url: `https://arb-mainnet.g.alchemy.com/v2/${ALCHEMY_API_KEY}`,
      gasPrice: GAS_PRICE_GWEI
        ? parseInt(
            utils.parseUnits(GAS_PRICE_GWEI.toString(), "gwei").toString(),
          )
        : "auto",
    },
  },
  namedAccounts: {
    deployer: 0,
  },
  mocha: {
    timeout: 2000000,
  },
  etherscan: {
    apiKey: MY_ETHERSCAN_API_KEY,
  },
};
