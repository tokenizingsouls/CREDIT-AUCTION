/// This file does not represent extensive unit tests, but rather just demonstrates an example
import "@nomiclabs/hardhat-ethers";
import { expect } from "chai";
import { BigNumber, Contract, ContractFactory } from "ethers";
import hre, { ethers, waffle } from "hardhat";

import {
  createTokensAndMint,
  encodeOrder,
  queueStartElement,
} from "../../src/priceCalculation";

import { createAuctionWithDefaults } from "./defaultContractInteractions";

describe("DepositAndPlaceOrder - integration tests", async () => {
  const [user_1, user_2] = waffle.provider.getWallets();
  let depositAndPlaceOrder: Contract;
  let referralRewardManager: Contract;
  let CreditAuctionFactory: ContractFactory;
  let DepositAndPlaceOrderFactory: ContractFactory;
  let weth9: Contract;
  beforeEach(async () => {
    CreditAuctionFactory = await ethers.getContractFactory("CreditAuction");

    const ReferralRewardManagerFactory = await ethers.getContractFactory(
      "ReferralRewardManager",
    );

    referralRewardManager = await ReferralRewardManagerFactory.deploy();

    const WETH9 = await ethers.getContractFactory("WETH9");
    weth9 = await WETH9.deploy();
    DepositAndPlaceOrderFactory = await ethers.getContractFactory(
      "DepositAndPlaceOrder",
    );
  });
  describe("AccessManager - placing order with the native token", async () => {
    it("integration test: places a new order and checks that tokens were transferred - with whitelisting", async () => {
      const biddingToken = weth9;
      const biddingAmount = BigNumber.from(10).pow(18);

      const creditAuction = await createAuctionWithDefaults(
        CreditAuctionFactory,
        {
          referralRewardManager,
          biddingToken,
        },
      );

      depositAndPlaceOrder = await DepositAndPlaceOrderFactory.deploy(
        creditAuction.address,
        weth9.address,
      );

      await depositAndPlaceOrder
        .connect(user_2)
        .depositAndPlaceOrder(
          [BigNumber.from(10).pow(15)],
          [queueStartElement],
          "",
          { value: biddingAmount },
        );

      expect(
        await biddingToken.connect(user_2).balanceOf(creditAuction.address),
      ).to.equal(biddingAmount);
      const balanceBeforeOrderPlacementOfUser2 = await biddingToken.balanceOf(
        user_2.address,
      );
      await expect(
        creditAuction.connect(user_2).cancelSellOrders([
          encodeOrder({
            sellAmount: biddingAmount,
            buyAmount: BigNumber.from(10).pow(15),
            userId: BigNumber.from(2),
          }),
        ]),
      )
        .to.emit(biddingToken, "Transfer")
        .withArgs(creditAuction.address, user_2.address, biddingAmount);
      expect(await biddingToken.balanceOf(user_2.address)).to.equal(
        balanceBeforeOrderPlacementOfUser2.add(biddingAmount),
      );
    });
    it("unit test: throws, if sellAmount is too big", async () => {
      const biddingToken = weth9;
      const biddingAmount = BigNumber.from(2).pow(98);

      const creditAuction = await createAuctionWithDefaults(
        CreditAuctionFactory,
        {
          referralRewardManager,
          biddingToken,
        },
      );

      depositAndPlaceOrder = await DepositAndPlaceOrderFactory.deploy(
        creditAuction.address,
        weth9.address,
      );

      await expect(
        depositAndPlaceOrder
          .connect(user_2)
          .depositAndPlaceOrder(
            [BigNumber.from(10).pow(15)],
            [queueStartElement],
            "",
            { value: biddingAmount },
          ),
      ).to.revertedWith("too much value sent");
    });
    it("unit test: throws, if nativeToken is not supporting deposit", async () => {
      const DepositAndPlaceOrder = await ethers.getContractFactory(
        "DepositAndPlaceOrder",
      );

      const biddingTokenCorrect = weth9;
      const creditAuction = await createAuctionWithDefaults(
        CreditAuctionFactory,
        {
          referralRewardManager,
          biddingToken: biddingTokenCorrect,
        },
      );

      depositAndPlaceOrder = await DepositAndPlaceOrder.deploy(
        creditAuction.address,
        weth9.address,
      );

      const { biddingToken } = await createTokensAndMint([user_1, user_2], hre);
      depositAndPlaceOrder = await DepositAndPlaceOrder.deploy(
        creditAuction.address,
        biddingToken.address, //<-- introduces the error
      );

      const biddingAmount = BigNumber.from(10).pow(18);

      await expect(
        depositAndPlaceOrder
          .connect(user_2)
          .depositAndPlaceOrder(
            [BigNumber.from(10).pow(15)],
            [queueStartElement],
            "",
            { value: biddingAmount },
          ),
      ).to.reverted;
    });
  });
  describe("Leftover logic", async () => {
    it("should return 0 when all the weth is used", async () => {
      const MockCreditAuction = await ethers.getContractFactory(
        "MockCreditAuction",
      );
      const creditAuctionMock = await MockCreditAuction.deploy(weth9.address);
      depositAndPlaceOrder = await DepositAndPlaceOrderFactory.deploy(
        creditAuctionMock.address,
        weth9.address,
      );

      const valuePlaced = ethers.utils.parseEther("1");
      // set up
      await creditAuctionMock.setSumOfSellAmounts(valuePlaced);

      // call for depositAndPlaceOrder
      await depositAndPlaceOrder
        .connect(user_2)
        .depositAndPlaceOrder(
          [BigNumber.from(10).pow(15)],
          [queueStartElement],
          "",
          { value: valuePlaced },
        );

      expect(await weth9.balanceOf(depositAndPlaceOrder.address)).to.equal(0);
      expect(await weth9.balanceOf(creditAuctionMock.address)).to.equal(
        valuePlaced,
      );
    });

    it("should return some eth if not all is placed in auction", async () => {
      const MockCreditAuction = await ethers.getContractFactory(
        "MockCreditAuction",
      );
      const creditAuctionMock = await MockCreditAuction.deploy(weth9.address);
      depositAndPlaceOrder = await DepositAndPlaceOrderFactory.deploy(
        creditAuctionMock.address,
        weth9.address,
      );

      const valueSent = ethers.utils.parseEther("1");
      const valuePlaced = ethers.utils.parseEther("0.4");
      // set up
      await creditAuctionMock.setSumOfSellAmounts(valuePlaced);

      const balanceBefore = await ethers.provider.getBalance(user_2.address);

      // call for depositAndPlaceOrder
      await depositAndPlaceOrder
        .connect(user_2)
        .depositAndPlaceOrder(
          [BigNumber.from(10).pow(15)],
          [queueStartElement],
          "",
          { value: valueSent },
        );

      const balanceAfter = await ethers.provider.getBalance(user_2.address);

      expect(await weth9.balanceOf(depositAndPlaceOrder.address)).to.equal(0);
      expect(await weth9.balanceOf(creditAuctionMock.address)).to.equal(
        valuePlaced,
      );
      expect(balanceBefore.sub(balanceAfter)).to.be.closeTo(
        valuePlaced,
        ethers.utils.parseEther("0.001"),
      );
    });
  });
});
