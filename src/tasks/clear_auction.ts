import "@nomiclabs/hardhat-ethers";
import "hardhat-deploy";
import { task } from "hardhat/config";

import {
  calculateClearingPrice,
  getAuctionEndTimeStamp,
} from "../priceCalculation";

import { getCreditAuctionContract } from "./utils";

const PRECALCULATION_ITERATION_STEPS = 1000;

const clearAuction: () => void = () => {
  task("clearAuction", "Provides the clearing price to an auction").setAction(
    async (taskArgs, hardhatRuntime) => {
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
      const {
        clearingOrder: price,
        numberOfOrdersToClear,
      } = await calculateClearingPrice(creditAuction);
      console.log("Clearing price will be:", price);
      console.log(
        "And in total ",
        numberOfOrdersToClear,
        " orders need to be parsed for the on-chain price calculation",
      );

      if (numberOfOrdersToClear > PRECALCULATION_ITERATION_STEPS) {
        console.log(
          "The on-chain price calculation will be split into ",
          Math.floor(numberOfOrdersToClear / PRECALCULATION_ITERATION_STEPS),
          " separate txs",
        );
        for (
          let i = 0;
          i <
          Math.floor(numberOfOrdersToClear / PRECALCULATION_ITERATION_STEPS);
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
    },
  );
};

export { clearAuction };
