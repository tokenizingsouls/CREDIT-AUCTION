import { Contract } from "ethers";
import { HardhatRuntimeEnvironment } from "hardhat/types";

import { TypedDataDomain } from "../ts/ethers";

export function domain(
  chainId: number,
  verifyingContract: string,
): TypedDataDomain {
  return {
    name: "AccessManager",
    version: "v1",
    chainId,
    verifyingContract,
  };
}

export async function getCreditAuctionContract({
  ethers,
  deployments,
}: HardhatRuntimeEnvironment): Promise<Contract> {
  const authenticatorDeployment = await deployments.get("CreditAuction");
  const authenticator = new Contract(
    authenticatorDeployment.address,
    authenticatorDeployment.abi,
  ).connect(ethers.provider);

  return authenticator;
}

export async function getAllowListOffChainManagedContract({
  ethers,
  deployments,
}: HardhatRuntimeEnvironment): Promise<Contract> {
  const allowListDeployment = await deployments.get("AllowListOffChainManaged");

  const authenticator = new Contract(
    allowListDeployment.address,
    allowListDeployment.abi,
  ).connect(ethers.provider);

  return authenticator;
}

export async function getReferralRewardManager({
  ethers,
  deployments,
}: HardhatRuntimeEnvironment): Promise<Contract> {
  const referralRewardManagerDeployment = await deployments.get(
    "ReferralRewardManager",
  );

  const authenticator = new Contract(
    referralRewardManagerDeployment.address,
    referralRewardManagerDeployment.abi,
  ).connect(ethers.provider);

  return authenticator;
}

export async function getDepositAndPlaceOrderContract({
  ethers,
  deployments,
}: HardhatRuntimeEnvironment): Promise<Contract> {
  const depositAndPlaceOrderDeployment = await deployments.get(
    "DepositAndPlaceOrder",
  );

  const authenticator = new Contract(
    depositAndPlaceOrderDeployment.address,
    depositAndPlaceOrderDeployment.abi,
  ).connect(ethers.provider);

  return authenticator;
}

export async function getWETH9Address(
  hre: HardhatRuntimeEnvironment,
): Promise<string> {
  let weth9Address = "";
  const chainId = (await hre.ethers.provider.getNetwork()).chainId;
  if (chainId == 42161 || chainId == 31337) {
    weth9Address = "0x82af49447d8a07e3bd95bd0d56f35241523fbab1";
  } else {
    // hardhat + goerli networks
    const wethFactory = await hre.ethers.getContractFactory("WETH9");
    const weth = await wethFactory.deploy();

    weth9Address = weth.address;
    console.log("Deployed WETH as hardhat local network", weth9Address);
  }
  return weth9Address;
}
