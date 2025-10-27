import "@nomiclabs/hardhat-ethers";
import "hardhat-deploy";
import { task } from "hardhat/config";
import { getReferralRewardManager } from "./utils";

const claimReferral: () => void = () => {
  task("claimReferral", "Claim referral rewards")
    .addParam("userIndex", "The index of the user to use")
    .setAction(async (taskArgs, hardhatRuntime) => {
      const caller = (await hardhatRuntime.ethers.getSigners())[
        taskArgs.userIndex
      ];
      console.log("Using the account:", caller.address);

      const referralRewardManagerAddress = (
        await getReferralRewardManager(hardhatRuntime)
      ).address;

      const referralRewardManager = await hardhatRuntime.ethers.getContractAt(
        "ReferralRewardManager",
        referralRewardManagerAddress,
      );

      const amountToWithdraw = await referralRewardManager.balances(
        caller.address,
      );

      console.log("Balance to claim", amountToWithdraw.toString());

      await referralRewardManager.connect(caller).withdraw(amountToWithdraw);

      console.log("Claimed referral rewards");
    });
};
export { claimReferral };
