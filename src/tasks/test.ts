import "@nomiclabs/hardhat-ethers";
import "hardhat-deploy";
import { task } from "hardhat/config";

import { BigNumber, Contract, ethers } from "ethers";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const test: () => void = () => {
  task("test", "Testiiiing")
    .addParam("auctionId", "Id of the auction to be cleared")
    .addOptionalParam("startingBlock", "Starting block to fetch events from")
    .addOptionalParam("endingBlock", "Ending block to fetch events from")
    .setAction(async (taskArgs, hardhatRuntime) => {
      const [caller] = await hardhatRuntime.ethers.getSigners();
      console.log("Using the account:", caller.address);

      const tokenId = BigNumber.from(taskArgs.auctionId);
      const startingBlock = taskArgs.startingBlock
        ? +taskArgs.startingBlock
        : undefined;
      const endingBlock = taskArgs.endingBlock
        ? +taskArgs.endingBlock
        : undefined;

      const creditAuction = await getEasyAuctionContract(hardhatRuntime);
      console.log("Using EasyAuction deployed to:", creditAuction.address);

      const auctionClearedFilter = creditAuction.filters.AuctionCleared(
        tokenId,
        null,
        null,
        null,
      );

      const newAuctionFilter = creditAuction.filters.NewAuction(
        tokenId,
        null,
        null,
        null,
      );

      const auctionClearedEvents = await creditAuction.queryFilter(
        auctionClearedFilter,
        startingBlock,
        endingBlock,
      );

      const newAuctionEvents = await creditAuction.queryFilter(
        newAuctionFilter,
        startingBlock,
        endingBlock,
      );

      newAuctionEvents.forEach((event) => {
        // get the object in the event
        console.log(
          "_auctionedSellAmount",
          event.args?._auctionedSellAmount.toString(),
        );
        console.log("_minBuyAmount", event.args?._minBuyAmount.toString());
        console.log(
          "minimumBiddingAmountPerOrder",
          event.args?.minimumBiddingAmountPerOrder.toString(),
        );
        console.log(
          "minFundingThreshold",
          event.args?.minFundingThreshold.toString(),
        );

        console.log(
          "initial price",
          event.args?._minBuyAmount
            .mul(ethers.constants.WeiPerEther)
            .div(event.args?._auctionedSellAmount)
            .toString(),
        );
      });

      auctionClearedEvents.forEach((event) => {
        // get the object in the event
        const order = decodeOrder(event.args?.clearingPriceOrder);
        console.log(order);

        console.log(event.args?.soldAuctioningTokens.toString());
        console.log(event.args?.soldBiddingTokens.toString());
        console.log(
          "clearing price",
          event.args?.soldBiddingTokens
            .mul(ethers.constants.WeiPerEther)
            .div(event.args?.soldAuctioningTokens)
            .toString(),
        );
      });
    });
};

export async function getEasyAuctionContract({
  ethers,
  deployments,
}: HardhatRuntimeEnvironment): Promise<Contract> {
  const authenticatorDeployment = await deployments.get("EasyAuction");
  const authenticator = new Contract(
    authenticatorDeployment.address,
    authenticatorDeployment.abi,
  ).connect(ethers.provider);

  return authenticator;
}

function decodeOrder(orderData: string) {
  const userId = ethers.utils.defaultAbiCoder
    .decode(["uint64"], ethers.utils.hexZeroPad(orderData.slice(0, 18), 32))
    .toString();
  const buyAmount = ethers.utils.defaultAbiCoder
    .decode(
      ["uint96"],
      ethers.utils.hexZeroPad("0x" + orderData.slice(18, 42), 32),
    )
    .toString();
  const sellAmount = ethers.utils.defaultAbiCoder
    .decode(
      ["uint96"],
      ethers.utils.hexZeroPad("0x" + orderData.slice(42, 68), 32),
    )
    .toString();

  return {
    userId: userId,
    buyAmount: buyAmount,
    sellAmount: sellAmount,
  };
}

export { test };
