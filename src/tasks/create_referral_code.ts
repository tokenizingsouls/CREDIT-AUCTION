import "@nomiclabs/hardhat-ethers";
import "hardhat-deploy";
import { task, types } from "hardhat/config";

import { getReferralRewardManager } from "./utils";

const createReferralCode: () => void = () => {
  task("createReferralCode", "Creates a referral code")
    .addParam("code", "Referral code to create", undefined, types.string)
    .addOptionalParam(
      "userIndex",
      "User index to create a referral code for [0, 10]",
      0,
      types.int,
    )
    .setAction(async (taskArgs, hardhatRuntime) => {
      const caller = (await hardhatRuntime.ethers.getSigners())[
        taskArgs.userIndex
      ];
      console.log("Using the account:", caller.address);

      const referralRewardManager = await getReferralRewardManager(
        hardhatRuntime,
      );

      console.log(
        "Using CreditAuction deployed to:",
        referralRewardManager.address,
      );

      console.log("Creating a referral code");
      await referralRewardManager.connect(caller).registerCode(taskArgs.code);

      console.log(
        `Referral code ${taskArgs.code} created for ${caller.address}`,
      );
    });
};
export { createReferralCode };
