import "@nomiclabs/hardhat-ethers";
import { ethers } from "ethers";
import "hardhat-deploy";
import { task, types } from "hardhat/config";

import { getCreditAuctionContract } from "./utils";

const initiateAuction: () => void = () => {
  task("initiateAuction", "Starts a new auction")
    .addOptionalParam(
      "auctioningToken",
      "The ERC20's address of the token that should be sold",
      "0x0000000000000000000000000000000000000000",
      types.string,
    )
    .addOptionalParam(
      "biddingToken",
      "The ERC20's address of the token that should be bought",
      "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
      types.string,
    )
    .addOptionalParam(
      "minBuyAmount",
      "The amount of biddingToken to be bought at least for selling sellAmount in atoms",
      undefined,
      types.string,
    )
    .addOptionalParam(
      "sellAmount",
      "The amount of auctioningTokens to be sold in atoms",
      undefined,
      types.string,
    )
    .addOptionalParam(
      "auctionEndDate",
      "The timestamp (in seconds) marking the end of the auction",
      undefined,
      types.string,
    )
    .addOptionalParam(
      "minFundingThreshold",
      "The minimal funding threshold for executing the settlement. If funding is not reached, everyone will get back their investment",
      undefined,
      types.string,
    )
    .addOptionalParam(
      "orderCancellationEndDate",
      "The timestamp (in seconds) until which orders can be canceled",
      undefined,
      types.string,
    )
    .addOptionalParam(
      "minBuyAmountPerOrder",
      "Describes the minimal buyAmount per order placed in the auction. This can be used in order to protect against too high gas costs for the settlement",
      undefined,
      types.string,
    )
    .setAction(async (taskArgs, hardhatRuntime) => {
      const [caller] = await hardhatRuntime.ethers.getSigners();
      console.log("Using the account:", caller.address);

      const creditAuction = await getCreditAuctionContract(hardhatRuntime);
      const biddingToken = await hardhatRuntime.ethers.getContractAt(
        "ERC20",
        taskArgs.biddingToken,
      );
      const auctioningToken = await hardhatRuntime.ethers.getContractAt(
        "ERC20",
        taskArgs.auctioningToken,
      );
      const sellAmountsInAtoms =
        taskArgs.sellAmount ?? ethers.utils.parseEther("100000").toString(); // 100.000 CREDIT

      const minBuyAmountInAtoms =
        taskArgs.minBuyAmount ?? ethers.utils.parseEther("800").toString(); // $1.5M - will have to be adjusted

      const minParticipantsBuyAmount =
        taskArgs.minBuyAmountPerOrder ??
        ethers.utils.parseEther("0.05").toString(); // $100 - will have to be adjusted

      const minFundingThresholdInAtoms =
        taskArgs.minFundingThreshold ??
        ethers.utils.parseEther("800").toString(); // $1.5M - will have to be adjusted

      console.log("Using CreditAuction deployed to:", creditAuction.address);

      console.log("Starting Auction:");
      const now = Math.floor(Date.now() / 1000);
      await creditAuction.connect(caller).initiateAuction(
        auctioningToken.address,
        biddingToken.address,
        taskArgs.orderCancellationEndDate ?? now + 6 * 86400, // 6 days
        taskArgs.auctionEndDate ?? now + 7 * 86400, // 7 days
        sellAmountsInAtoms,
        minBuyAmountInAtoms,
        minParticipantsBuyAmount,
        minFundingThresholdInAtoms,
      );

      console.log("Your auction has been schedule");
    });
};
export { initiateAuction };
