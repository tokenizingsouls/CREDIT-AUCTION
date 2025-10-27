import { expect } from "chai";
import { BigNumber, Wallet } from "ethers";
import { ethers, waffle } from "hardhat";

import { encodeOrder, queueStartElement } from "../../src/priceCalculation";
import { getWinningBidders } from "../../src/tasks/fetch_winning_bidders";
import { generateTreeInformation } from "../../src/tasks/merkle_tree_generator";

import { closeAuction } from "./utilities";

describe("CreditAuction E2E", async () => {
  const [admin] = waffle.provider.getWallets();
  it("e2e", async () => {
    // deploy credit auction
    const CreditAuctionFactory = await ethers.getContractFactory(
      "CreditAuction",
    );
    const ReferralRewardManagerFactory = await ethers.getContractFactory(
      "ReferralRewardManager",
    );

    const referralRewardManager = await ReferralRewardManagerFactory.deploy();

    // initiate auction ETH/Credit
    const currentTimestamp = (await ethers.provider.getBlock("latest"))
      .timestamp;
    const day = 24 * 60 * 60;
    const week = 7 * day;

    // deploy weth
    const WETH = await ethers.getContractFactory("WETH9");
    const weth = await WETH.deploy();

    // considering 1ETH = $2000
    const creditAuction = await CreditAuctionFactory.deploy(
      referralRewardManager.address,
      weth.address,
      currentTimestamp + day * 6,
      currentTimestamp + week,
      ethers.utils.parseEther("100000"),
      ethers.utils.parseEther("750"), // $1.5M
      ethers.utils.parseEther("0.5"), // $100
      ethers.utils.parseEther("750"), // $1.5M
    );

    // set the referral reward manager to the credit auction
    await referralRewardManager.setCreditAuction(creditAuction.address);

    // register 10 codes
    const codes: { address: Wallet; code: string }[] = [];
    for (let i = 0; i < 10; i++) {
      await referralRewardManager
        .connect(waffle.provider.getWallets()[i])
        .registerCode(`code${i}`);

      // addto codes
      codes.push({
        address: waffle.provider.getWallets()[i],
        code: `code${i}`,
      });
    }

    // deploy DepositAndPlaceOrder
    const DepositAndPlaceOrder = await ethers.getContractFactory(
      "DepositAndPlaceOrder",
    );
    const depositAndPlaceOrder = await DepositAndPlaceOrder.deploy(
      creditAuction.address,
      weth.address,
    );

    // place random bids using users 1-100
    const ordersWithReferral: {
      sellAmount: BigNumber;
      buyAmount: BigNumber;
      userId: BigNumber;
    }[] = [];

    for (let i = 1; i < 100; i++) {
      const random = Math.floor(Math.random() * 20);

      const order = {
        sellAmount: ethers.utils.parseEther("10"),
        buyAmount: ethers.utils.parseEther("1000"),
        userId: BigNumber.from(i + 1),
      };

      if (random <= 9) {
        ordersWithReferral.push(order);
      }

      await depositAndPlaceOrder
        .connect(waffle.provider.getWallets()[i])
        .depositAndPlaceOrder(
          [order.buyAmount],
          [queueStartElement],
          random > 9 ? "" : codes[random].code,
          {
            value: order.sellAmount,
          },
        );
    }

    // move time to end of auction
    closeAuction(creditAuction);

    // clear auction
    const adminBalanceBefore = await weth.balanceOf(admin.address);
    await creditAuction.settleAuction();

    // check balances
    const adminBalanceAfter = await weth.balanceOf(admin.address);
    expect(adminBalanceAfter.sub(adminBalanceBefore)).to.equal(
      ethers.utils.parseEther("990"),
    );

    // claim auction
    for (let i = 1; i < 100; i++) {
      const user = waffle.provider.getWallets()[i];
      const balanceBefore = await weth.balanceOf(user.address);
      const order = {
        sellAmount: ethers.utils.parseEther("10"),
        buyAmount: ethers.utils.parseEther("1000"),
        userId: BigNumber.from(i + 1),
      };

      await expect(
        creditAuction
          .connect(user)
          .claimFromParticipantOrder([encodeOrder(order)]),
      )
        .to.emit(creditAuction, "WinningOrder")
        .withArgs(
          BigNumber.from(i + 1),
          user.address,
          BigNumber.from("1010101010101010101010"), // 100000/99 * 10^18
        );

      const balanceAfter = await weth.balanceOf(user.address);
      expect(balanceAfter).to.equal(balanceBefore);
    }

    // sum all the referral rewards sell orders
    const expectedReferralRewards = ordersWithReferral.reduce((acc, curr) => {
      return acc.add(curr.sellAmount.mul(65).div(1000));
    }, BigNumber.from(0));

    // check the referralRewardAmount is correct
    expect(await creditAuction.referralRewardAmount()).to.equal(
      expectedReferralRewards,
    );

    // feed the referralRewardManager with referralRewardAmount
    await admin.sendTransaction({
      to: referralRewardManager.address,
      value: expectedReferralRewards,
    });

    // open withdraw
    await referralRewardManager.openWithdraw();

    // referral code owner claim
    for (let i = 0; i < codes.length; i++) {
      const balance = await referralRewardManager.balances(
        codes[i].address.address,
      );
      await expect(() =>
        referralRewardManager.connect(codes[i].address).withdraw(balance),
      ).to.changeEtherBalance(codes[i].address, balance);
    }

    // check balances of owners and contract (=0)
    expect(
      await ethers.provider.getBalance(referralRewardManager.address),
    ).to.equal(0);

    // execute the fetch winning bidders
    const winningBidders = await getWinningBidders(
      creditAuction,
      undefined,
      undefined,
    );
    expect(winningBidders.length).to.equal(99);
    expect(winningBidders[0].sumActioningTokenAmount).to.be.eq(
      ethers.utils.parseEther("100000").div(BigNumber.from(99)),
    );

    // generate the merkle
    const { tree, userRewards } = generateTreeInformation(winningBidders);

    const hashRoot = tree.root;
    expect(hashRoot).to.not.be.undefined.and.to.not.be.null;

    const ClaimerMocked = await ethers.getContractFactory("ClaimerMocked");
    const claimerMocked = await ClaimerMocked.deploy(hashRoot);

    // verify that the merkle root is correct
    for (let i = 0; i < winningBidders.length; i++) {
      const userAddressForWinner = winningBidders[i].userAddress;

      const userAddress = userRewards[userAddressForWinner].rewardData[0];
      const userAmount = userRewards[userAddressForWinner].rewardData[1];

      const userSigner = waffle.provider.getSigner(userAddress);

      const isWinner = await claimerMocked
        .connect(userSigner)
        .verifyWinner(userAmount, userRewards[userAddressForWinner].proof);

      expect(isWinner).to.be.true;
    }
  });
});
