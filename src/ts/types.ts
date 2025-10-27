import { BigNumberish, Contract } from "ethers";

export interface InitiateAuctionInput {
  referralRewardManager: Contract;
  auctioningToken: Contract;
  biddingToken: Contract;
  orderCancellationEndDate: BigNumberish;
  auctionEndDate: BigNumberish;
  auctionedSellAmount: BigNumberish;
  minBuyAmount: BigNumberish;
  minimumBiddingAmountPerOrder: BigNumberish;
  minFundingThreshold: BigNumberish;
}
