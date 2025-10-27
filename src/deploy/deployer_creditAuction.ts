import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

import { ethers } from "ethers";
import { getWETH9Address } from "../tasks/utils";
import { contractNames } from "../ts/deploy";

const deployCreditContract: DeployFunction = async function (
  hre: HardhatRuntimeEnvironment,
) {
  const { deployments, getNamedAccounts } = hre;
  const { deployer } = await getNamedAccounts();
  const { deploy, get } = deployments;
  const {
    creditAuction,
    referralRewardManager,
    depositAndPlaceOrder,
  } = contractNames;
  await deploy(referralRewardManager, {
    from: deployer,
    gasLimit: 8000000,
    args: [],
    log: true,
  });


  // buy amount / sell amount
  // 800 / 100.000 = 0.008

  const referralRewardManagerDeployed = await get(referralRewardManager);
  const biddingTokenAddress = "0x82af49447d8a07e3bd95bd0d56f35241523fbab1"; // WETH9 (Arbitrum)
  const sellAmountsInAtoms = ethers.utils.parseEther("100000").toString(); // 100.000 CREDIT
  const minBuyAmountInAtoms = ethers.utils.parseEther("800").toString(); // $1.5M - will have to be adjusted
  const minParticipantsBuyAmount = ethers.utils.parseEther("0.05").toString(); // $100 - will have to be adjusted
  const minFundingThresholdInAtoms = ethers.utils.parseEther("800").toString(); // $1.5M - will have to be adjusted

  const currentBlock = await hre.ethers.provider.getBlock("latest");
  await deploy(creditAuction, {
    from: deployer,
    gasLimit: 8000000,
    args: [
      referralRewardManagerDeployed.address,
      biddingTokenAddress,
      currentBlock.timestamp + 6 * 86400, // 6 days
      currentBlock.timestamp + 7 * 86400, // 7 days
      sellAmountsInAtoms,
      minBuyAmountInAtoms,
      minParticipantsBuyAmount,
      minFundingThresholdInAtoms,
    ],
    log: true,
  });
  const creditAuctionDeployed = await get(creditAuction);

  const weth9Address = await getWETH9Address(hre);

  // create ReferralRewardManager instance
  const referralRewardManagerContract = await hre.ethers.getContractAt(
    "ReferralRewardManager",
    referralRewardManagerDeployed.address,
  );

  await referralRewardManagerContract.setCreditAuction(
    creditAuctionDeployed.address,
  );

  await deploy(depositAndPlaceOrder, {
    from: deployer,
    gasLimit: 8000000,
    args: [creditAuctionDeployed.address, weth9Address],
    log: true,
  });
};

export default deployCreditContract;
