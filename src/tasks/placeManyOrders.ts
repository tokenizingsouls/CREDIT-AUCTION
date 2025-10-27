import "@nomiclabs/hardhat-ethers";
import { BigNumber, ethers } from "ethers";
import { promises as fs } from "fs";
import "hardhat-deploy";
import { task, types } from "hardhat/config";

import { Order, queueStartElement } from "../priceCalculation";

import { getCreditAuctionContract } from "./utils";

/// This hardhat tasks was only quickly build for testing purposes and
/// it will not work in a generalized case. Please use only, if you understand
/// the code

const placeManyOrders: () => void = () => {
  task("placeManyOrders", "Allows to place many orders for testing purposes")
    .addParam("nrOfOrders", "number of orders to place")
    .addParam("sellAmount", "The amount of bidding tokens to provide")
    .addParam(
      "minBuyAmount",
      "The amount of auctioning tokens to receive at least",
    )
    .addOptionalParam("userIndex", "The index of the user to use", 0, types.int)
    .addOptionalParam(
      "referralCode",
      "Referral code for the order",
      undefined,
      types.string,
    )
    .setAction(async (taskArgs, hardhatRuntime) => {
      const caller = (await hardhatRuntime.ethers.getSigners())[
        taskArgs.userIndex
      ];
      console.log("Using the account:", caller.address);

      const newOrders: Order[] = [];

      const chainId = (
        await hardhatRuntime.ethers.provider.getNetwork()
      ).chainId.toString();

      const creditAuction = await getCreditAuctionContract(hardhatRuntime);
      if (chainId !== "31337") {
        throw new Error("Use the script only on rinkeby");
      }
      const auctionData = await creditAuction.callStatic.auctionData();
      const biddingToken = await hardhatRuntime.ethers.getContractAt(
        "ERC20",
        auctionData.biddingToken,
      );
      const sellAmountsInAtoms = ethers.utils.parseUnits(
        taskArgs.sellAmount,
        18,
      );
      const minBuyAmountInAtoms = ethers.utils.parseUnits(
        taskArgs.minBuyAmount,
        await biddingToken.callStatic.decimals(),
      );

      console.log("Using CreditAuction deployed to:", creditAuction.address);
      let balance = await biddingToken.callStatic.balanceOf(caller.address);
      const totalSellingAmountInAtoms = sellAmountsInAtoms.mul(
        taskArgs.nrOfOrders,
      );

      if (
        biddingToken.address === "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1"
      ) {
        console.log("Wrapping ETH");
        // instantiate WETH9 contract
        const weth9 = await hardhatRuntime.ethers.getContractAt(
          "WETH9",
          "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
        );
        balance = await weth9.callStatic.balanceOf(caller.address);
        if (totalSellingAmountInAtoms.gt(balance)) {
          weth9.connect(caller).deposit({ value: totalSellingAmountInAtoms });
        }
      } else {
        if (totalSellingAmountInAtoms.gt(balance)) {
          throw new Error("Balance not sufficient");
        }
      }

      const allowance = await biddingToken.callStatic.allowance(
        caller.address,
        creditAuction.address,
      );
      if (totalSellingAmountInAtoms.gt(allowance)) {
        console.log("Approving tokens:");
        const tx = await biddingToken
          .connect(caller)
          .approve(creditAuction.address, totalSellingAmountInAtoms);
        await tx.wait();
        console.log("Approved");
      }
      const orderBlockSize = 1;
      if (taskArgs.nrOfOrders % orderBlockSize !== 0) {
        throw new Error("nrOfOrders must be a multiple of orderBlockSize");
      }
      for (let i = 0; i < taskArgs.nrOfOrders / orderBlockSize; i += 1) {
        const minBuyAmounts = [];
        for (let j = 0; j < orderBlockSize; j++) {
          minBuyAmounts.push(
            minBuyAmountInAtoms.sub(
              BigNumber.from(i * orderBlockSize + j).mul(
                minBuyAmountInAtoms.div(10).div(taskArgs.nrOfOrders),
              ),
            ),
          );
        }

        const tx = await creditAuction.connect(caller).placeSellOrders(
          minBuyAmounts,
          Array(orderBlockSize).fill(sellAmountsInAtoms),
          Array(orderBlockSize).fill(queueStartElement), // <-- very inefficient, please use only on rinkeby
          taskArgs.referralCode ?? "",
        );
        // fetch the NewSellOrder event
        const receipt = await tx.wait();
        console.log(receipt.events);
        const event = receipt.events?.find(
          (e: any) => e.event === "NewSellOrder",
        ) as any;
        if (event) {
          console.log("Placed order no", i);
          const newOrder = {
            userId: event.args.userId,
            sellAmount: event.args.sellAmount,
            buyAmount: event.args.buyAmount,
            hhUserId: taskArgs.userIndex,
          };
          newOrders.push(newOrder);
        } else {
          console.log(
            "Order not placed. Are you trying to place an already placed order?",
          );
        }
      }
      await addItemsToJsonArray(newOrders);
      console.log("Placed orders and saved in orders.json");
    });
};

async function addItemsToJsonArray(
  newItems: any[],
  filePath = "./resources/orders.json",
): Promise<void> {
  let jsonArray = [];

  try {
    // Attempt to read the file.
    const data = await fs.readFile(filePath, "utf-8");
    jsonArray = JSON.parse(data);
  } catch (err) {
    if (err.code === "ENOENT") {
      console.log(`File does not exist, will be created.`);
    } else {
      console.error(`Error reading the file: ${err}`);
      return;
    }
  }

  // Add new items to the array.
  jsonArray.push(...newItems);

  // Write the updated array back into the JSON file.
  try {
    await fs.writeFile(filePath, JSON.stringify(jsonArray, null, 2));
  } catch (err) {
    console.error(`Error updating JSON file: ${err}`);
  }
}

export { placeManyOrders };
