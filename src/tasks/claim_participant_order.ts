import "@nomiclabs/hardhat-ethers";
import { BigNumber } from "ethers";
import { promises as fs } from "fs";
import "hardhat-deploy";
import { task, types } from "hardhat/config";
import { encodeOrder } from "../priceCalculation";
import { getCreditAuctionContract } from "./utils";

/// This hardhat tasks was only quickly build for testing purposes and
/// it will not work in a generalized case. Please use only, if you understand
/// the code

const claimParticipantOrder: () => void = () => {
  task("claimOrder", "Allows to place many orders for testing purposes")
    .addOptionalParam(
      "userIndex",
      "The index of the user to use",
      undefined,
      types.int,
    )
    .addOptionalParam("order", "The order to claim", undefined, types.json)
    .setAction(async (taskArgs, hardhatRuntime) => {
      // get all orders
      const data = await fs.readFile("./resources/orders.json", "utf-8");
      const orders = JSON.parse(data).map((o: any) => {
        return {
          userId: BigNumber.from(o.userId),
          sellAmount: BigNumber.from(o.sellAmount),
          buyAmount: BigNumber.from(o.buyAmount),
          hhUserId: o.hhUserId,
        };
      });

      const chainId = (
        await hardhatRuntime.ethers.provider.getNetwork()
      ).chainId.toString();

      const creditAuction = await getCreditAuctionContract(hardhatRuntime);
      if (chainId !== "31337") {
        throw new Error("Use the script only on rinkeby");
      }

      for (const order of orders) {
        const caller = (await hardhatRuntime.ethers.getSigners())[
          order.hhUserId
        ];

        console.log("Using the account:", caller.address);
        const encodedOrder = encodeOrder(order);
        console.log("Claiming order", encodedOrder);

        await creditAuction
          .connect(caller)
          .claimFromParticipantOrder([encodedOrder]);
      }

      console.log("Claimed orders");
    });
};
export { claimParticipantOrder };
