import "@nomiclabs/hardhat-ethers";
import "hardhat-deploy";
import { task } from "hardhat/config";
import { getCreditAuctionContract, getReferralRewardManager } from "./utils";

const fundReferralManager: () => void = () => {
  task(
    "fundReferralManager",
    "Sent the referralRewardAmount and open withdraw",
  ).setAction(async (taskArgs, hardhatRuntime) => {
    const caller = (await hardhatRuntime.ethers.getSigners())[0];
    console.log("Using the account:", caller.address);

    const referralRewardManagerAddress = (
      await getReferralRewardManager(hardhatRuntime)
    ).address;

    const creditAuctionAddress = (
      await getCreditAuctionContract(hardhatRuntime)
    ).address;

    const creditAuction = await hardhatRuntime.ethers.getContractAt(
      "CreditAuction",
      creditAuctionAddress,
    );

    const referralRewardManager = await hardhatRuntime.ethers.getContractAt(
      "ReferralRewardManager",
      referralRewardManagerAddress,
    );

    const amountToSend = await creditAuction.callStatic.referralRewardAmount();

    // send to the referral manager address
    await caller.sendTransaction({
      to: referralRewardManagerAddress,
      value: amountToSend,
    });

    await referralRewardManager.connect(caller).openWithdraw();

    console.log(
      "Sent",
      amountToSend.toString(),
      "to",
      referralRewardManagerAddress,
    );
  });
};
export { fundReferralManager };
