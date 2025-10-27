import "@nomiclabs/hardhat-ethers";
import "hardhat-deploy";
import { task } from "hardhat/config";

import { getAuctionEndTimeStamp } from "../priceCalculation";

import { getCreditAuctionContract } from "./utils";

const PRECALCULATION_ITERATION_STEPS = 1000;

const clearAuctionSimplified: () => void = () => {
  task("clearAuctionSimplified", "Provides the clearing price to an auction")
    .addParam(
      "numberOfOrdersToClear",
      "The number of orders that need to be considered for clearing - in most of teh cases, this number does not need to be exact",
    )
    .setAction(async (taskArgs, hardhatRuntime) => {
      const [caller] = await hardhatRuntime.ethers.getSigners();
      console.log("Using the account:", caller.address);
      const creditAuction = await getCreditAuctionContract(hardhatRuntime);
      const auctionEndDate = await getAuctionEndTimeStamp(creditAuction);
      // get current block timestamp
      const currentBlock = await hardhatRuntime.ethers.provider.getBlock(
        "latest",
      );

      const blockTimestamp = hardhatRuntime.ethers.BigNumber.from(
        currentBlock.timestamp,
      );

      if (auctionEndDate.gt(blockTimestamp)) {
        throw new Error("Auction not yet ended");
      }

      if (taskArgs.numberOfOrdersToClear > PRECALCULATION_ITERATION_STEPS) {
        console.log(
          "The on-chain price calculation will be split into ",
          Math.floor(
            taskArgs.numberOfOrdersToClear / PRECALCULATION_ITERATION_STEPS,
          ),
          " separate txs",
        );
        for (
          let i = 0;
          i <
          Math.floor(
            taskArgs.numberOfOrdersToClear / PRECALCULATION_ITERATION_STEPS,
          );
          i++
        ) {
          const tx = await creditAuction
            .connect(caller)
            .precalculateSellAmountSum(PRECALCULATION_ITERATION_STEPS);
          const txResult = await tx.wait();
          console.log(txResult);
        }
      }
      const tx = await creditAuction.connect(caller).settleAuction();
      const txResult = await tx.wait();
      console.log(txResult);
    });
};

export { clearAuctionSimplified };
