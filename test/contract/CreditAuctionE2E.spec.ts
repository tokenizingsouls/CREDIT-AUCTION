import { BigNumber, Contract, ContractFactory } from "ethers";
import hre, { ethers, waffle } from "hardhat";

import {
  approveTokens,
  createTokensAndMint,
  placeOrders,
} from "../../src/priceCalculation";

import { createAuctionWithDefaults } from "./defaultContractInteractions";
import { closeAuction } from "./utilities";

describe("CreditAuction", async () => {
  const [user_1, user_2] = waffle.provider.getWallets();
  let referralRewardManager: Contract;
  let CreditAuctionFactory: ContractFactory;
  beforeEach(async () => {
    CreditAuctionFactory = await ethers.getContractFactory("CreditAuction");
    const ReferralRewardManagerFactory = await ethers.getContractFactory(
      "ReferralRewardManager",
    );

    referralRewardManager = await ReferralRewardManagerFactory.deploy();
  });

  it("e2e - places a lot of sellOrders, such that the second last order is the clearingOrder and calculates the price to test gas usage of settleAuction", async () => {
    const nrTests = 12; // increase here for better gas estimations, nrTests-2 must be a divisor of 10**18
    const { biddingToken } = await createTokensAndMint([user_1, user_2], hre);
    const creditAuction = await createAuctionWithDefaults(
      CreditAuctionFactory,
      {
        referralRewardManager,
        biddingToken,
        auctionedSellAmount: ethers.utils.parseEther("1000"),
        minBuyAmount: ethers.utils.parseEther("1000"),
      },
    );
    await approveTokens(creditAuction, [user_1, user_2], biddingToken);

    for (let i = 2; i < nrTests; i++) {
      const sellOrder = [
        {
          sellAmount: ethers.utils
            .parseEther("1000")
            .div(BigNumber.from(nrTests - 2)),
          buyAmount: BigNumber.from("10")
            .pow(BigNumber.from(18))
            .mul(1000)
            .div(BigNumber.from(nrTests - 2))
            .mul(i - 1)
            .div(BigNumber.from(i)),
          userId: BigNumber.from(1),
        },
      ];
      await placeOrders(creditAuction, sellOrder, hre);
    }
    await closeAuction(creditAuction);
    const tx = await creditAuction.settleAuction();
    const gasUsed = (await tx.wait()).gasUsed;

    console.log("Gas usage for verification", gasUsed.toString());
  });
});
