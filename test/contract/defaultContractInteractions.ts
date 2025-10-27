import { Contract, ContractFactory } from "ethers";
import { ethers } from "hardhat";
import { InitiateAuctionInput } from "../../src/ts/types";

type PartialAuctionInput = Partial<InitiateAuctionInput> &
  Pick<InitiateAuctionInput, "biddingToken" | "referralRewardManager">;

async function createAuctionInputWithDefaults(
  parameters: PartialAuctionInput,
): Promise<unknown[]> {
  const now = (await ethers.provider.getBlock("latest")).timestamp;
  return [
    parameters.referralRewardManager.address,
    parameters.biddingToken.address,
    parameters.orderCancellationEndDate ?? now + 3600,
    parameters.auctionEndDate ?? now + 3600,
    parameters.auctionedSellAmount ?? ethers.utils.parseEther("1"),
    parameters.minBuyAmount ?? ethers.utils.parseEther("1"),
    parameters.minimumBiddingAmountPerOrder ?? 1,
    parameters.minFundingThreshold ?? 0,
  ];
}

export async function createAuctionWithDefaults(
  contractFactory: ContractFactory,
  parameters: PartialAuctionInput,
): Promise<Contract> {
  return contractFactory.deploy(
    ...(await createAuctionInputWithDefaults(parameters)),
  );
}
