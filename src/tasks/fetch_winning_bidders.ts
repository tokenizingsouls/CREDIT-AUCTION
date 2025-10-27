import "@nomiclabs/hardhat-ethers";
import fs from "fs";
import "hardhat-deploy";
import { task } from "hardhat/config";

import { BigNumber, ethers } from "ethers";
import { getCreditAuctionContract } from "./utils";

type WinningBidder = {
  userAddress: string;
  sumActioningTokenAmount: BigNumber;
};

const fetchWinningBidders: () => void = () => {
  task("fetchWinningBidders", "Fetchs winning bidders")
    .addOptionalParam("startingBlock", "Starting block to fetch events from")
    .addOptionalParam("endingBlock", "Ending block to fetch events from")
    .setAction(async (taskArgs, hardhatRuntime) => {
      const [caller] = await hardhatRuntime.ethers.getSigners();
      console.log("Using the account:", caller.address);

      const startingBlock = taskArgs.startingBlock
        ? +taskArgs.startingBlock
        : undefined;
      const endingBlock = taskArgs.endingBlock
        ? +taskArgs.endingBlock
        : undefined;

      const creditAuction = await getCreditAuctionContract(hardhatRuntime);
      console.log("Using CreditAuction deployed to:", creditAuction.address);

      const winningBidders: WinningBidder[] = await getWinningBidders(
        creditAuction,
        startingBlock,
        endingBlock,
      );

      // store to a file winningBidders array
      const filePath = "./resources/";

      const jsonString = JSON.stringify(winningBidders);
      fs.writeFileSync(filePath + "winning-bidders.json", jsonString);
      console.log("Stored winning bidders to ", filePath);
    });
};

async function getWinningBidders(
  creditAuction: ethers.Contract,
  startingBlock: number | undefined,
  endingBlock: number | undefined,
): Promise<WinningBidder[]> {
  const filterWinningOrder = creditAuction.filters.WinningOrder(
    null,
    null,
    null,
  );

  const winningOrderEvents = await creditAuction.queryFilter(
    filterWinningOrder,
    startingBlock,
    endingBlock,
  );

  console.log("Processed", winningOrderEvents.length, "events");

  // parse the result and store it in a file
  const winningBidders: WinningBidder[] = [];
  winningOrderEvents.forEach((event) => {
    // store this in a file
    winningBidders.push({
      userAddress: event.args?.userAddress,
      sumActioningTokenAmount: event.args?.sumAuctioningTokenAmount,
    });
  });

  return winningBidders;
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

export { fetchWinningBidders, getWinningBidders };
