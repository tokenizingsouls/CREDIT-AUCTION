import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/dist/src/signer-with-address";
import { BigNumber, Contract, Wallet } from "ethers";
import { HardhatRuntimeEnvironment } from "hardhat/types";
export interface Price {
  priceNumerator: BigNumber;
  priceDenominator: BigNumber;
}

export interface ReceivedFunds {
  auctioningTokenAmount: BigNumber;
  biddingTokenAmount: BigNumber;
}

export interface OrderResult {
  auctioningToken: string;
  biddingToken: string;
  auctionEndDate: BigNumber;
  orderCancellationEndDate: BigNumber;
  initialAuctionOrder: string;
  minimumBiddingAmountPerOrder: BigNumber;
  interimSumBidAmount: BigNumber;
  interimOrder: string;
  clearingPriceOrder: string;
  volumeClearingPriceOrder: BigNumber;
  feeNumerator: BigNumber;
}

export interface Order {
  sellAmount: BigNumber;
  buyAmount: BigNumber;
  userId: BigNumber;
}

export const queueStartElement =
  "0x0000000000000000000000000000000000000000000000000000000000000001";
export const queueLastElement =
  "0xffffffffffffffffffffffffffffffffffffffff000000000000000000000001";

export function getClearingPriceFromInitialOrder(order: Order): Order {
  return {
    userId: BigNumber.from(0),
    sellAmount: order.buyAmount,
    buyAmount: order.sellAmount,
  };
}
export function encodeOrder(order: Order): string {
  return (
    "0x" +
    order.userId.toHexString().slice(2).padStart(16, "0") +
    order.buyAmount.toHexString().slice(2).padStart(24, "0") +
    order.sellAmount.toHexString().slice(2).padStart(24, "0")
  );
}

export function decodeOrder(bytes: string): Order {
  return {
    userId: BigNumber.from("0x" + bytes.substring(2, 18)),
    sellAmount: BigNumber.from("0x" + bytes.substring(43, 66)),
    buyAmount: BigNumber.from("0x" + bytes.substring(19, 42)),
  };
}

export function toReceivedFunds(result: [BigNumber, BigNumber]): ReceivedFunds {
  return {
    auctioningTokenAmount: result[0],
    biddingTokenAmount: result[1],
  };
}

export async function getInitialOrder(creditAuction: Contract): Promise<Order> {
  const auctionDataStruct = await creditAuction.auctionData();
  return decodeOrder(auctionDataStruct.initialAuctionOrder);
}

export async function getInterimOrder(creditAuction: Contract): Promise<Order> {
  const auctionDataStruct = await creditAuction.auctionData();
  return decodeOrder(auctionDataStruct.interimOrder);
}

export async function getAuctionEndTimeStamp(
  creditAuction: Contract,
): Promise<BigNumber> {
  const auctionDataStruct = await creditAuction.auctionData();
  return auctionDataStruct.auctionEndDate;
}

export function hasLowerClearingPrice(order1: Order, order2: Order): number {
  if (
    order1.buyAmount
      .mul(order2.sellAmount)
      .lt(order2.buyAmount.mul(order1.sellAmount))
  )
    return -1;
  if (order1.buyAmount.lt(order2.buyAmount)) return -1;
  if (
    order1.buyAmount
      .mul(order2.sellAmount)
      .eq(order2.buyAmount.mul(order1.sellAmount))
  ) {
    if (order1.userId < order2.userId) return -1;
  }
  return 1;
}

export async function calculateClearingPrice(
  creditAuction: Contract,
  debug = false,
): Promise<{ clearingOrder: Order; numberOfOrdersToClear: number }> {
  const initialOrder = await getInitialOrder(creditAuction);
  const sellOrders = await getAllSellOrders(creditAuction);
  sellOrders.sort(function (a: Order, b: Order) {
    return hasLowerClearingPrice(a, b);
  });

  printOrders(sellOrders, false, debug);
  printOrders([initialOrder], true, debug);
  const clearingPriceOrder = findClearingPrice(sellOrders, initialOrder);
  printOrders([clearingPriceOrder], false, debug);
  const interimOrder = await getInterimOrder(creditAuction);
  printOrders([interimOrder], false, debug);
  let numberOfOrdersToClear;
  if (
    interimOrder ===
    {
      userId: BigNumber.from(0),
      sellAmount: BigNumber.from(0),
      buyAmount: BigNumber.from(0),
    }
  ) {
    numberOfOrdersToClear = sellOrders.filter((order) =>
      hasLowerClearingPrice(order, clearingPriceOrder),
    ).length;
  } else {
    numberOfOrdersToClear = sellOrders.filter(
      (order) =>
        hasLowerClearingPrice(order, clearingPriceOrder) &&
        hasLowerClearingPrice(interimOrder, order),
    ).length;
  }

  return {
    clearingOrder: clearingPriceOrder,
    numberOfOrdersToClear,
  };
}

function printOrders(orders: Order[], isInitialOrder: boolean, debug = false) {
  const log = debug ? (...a: any) => console.log(...a) : () => {};

  if (isInitialOrder) {
    log("Initial order");
    orders.map((order) => {
      log(
        "selling ",
        order.sellAmount.toString(),
        " for ",
        order.buyAmount.toString(),
        " at price of",
        order.sellAmount.div(order.buyAmount).toString(),
      );
    });
  } else {
    log("Participation orders");
    orders.map((order) => {
      log(
        "selling ",
        order.sellAmount.toString(),
        " for ",
        order.buyAmount.toString(),
        " at price of",
        order.buyAmount.div(order.sellAmount).toString(),
      );
    });
  }
}

export function findClearingPrice(
  sellOrders: Order[],
  initialAuctionOrder: Order,
): Order {
  sellOrders.forEach(function (order, index) {
    if (index > 1) {
      if (!hasLowerClearingPrice(sellOrders[index - 1], order)) {
        throw Error("The orders must be sorted");
      }
    }
  });
  let totalSellVolume = BigNumber.from(0);

  for (const order of sellOrders) {
    totalSellVolume = totalSellVolume.add(order.sellAmount);
    if (
      totalSellVolume
        .mul(order.buyAmount)
        .div(order.sellAmount)
        .gte(initialAuctionOrder.sellAmount)
    ) {
      const coveredBuyAmount = initialAuctionOrder.sellAmount.sub(
        totalSellVolume
          .sub(order.sellAmount)
          .mul(order.buyAmount)
          .div(order.sellAmount),
      );
      const sellAmountClearingOrder = coveredBuyAmount
        .mul(order.sellAmount)
        .div(order.buyAmount);
      if (sellAmountClearingOrder.gt(BigNumber.from(0))) {
        return order;
      } else {
        return {
          userId: BigNumber.from(0),
          buyAmount: initialAuctionOrder.sellAmount,
          sellAmount: totalSellVolume.sub(order.sellAmount),
        };
      }
    }
  }
  // otherwise, clearing price is initialAuctionOrder
  if (totalSellVolume.gt(initialAuctionOrder.buyAmount)) {
    return {
      userId: BigNumber.from(0),
      buyAmount: initialAuctionOrder.sellAmount,
      sellAmount: totalSellVolume,
    };
  } else {
    return {
      userId: BigNumber.from(0),
      buyAmount: initialAuctionOrder.sellAmount,
      sellAmount: initialAuctionOrder.buyAmount,
    };
  }
}

export async function getAllSellOrders(
  creditAuction: Contract,
): Promise<Order[]> {
  const filterSellOrders = creditAuction.filters.NewSellOrder(
    null,
    null,
    null,
    null,
  );
  const logs = await creditAuction.queryFilter(filterSellOrders, 0, "latest");
  const events = logs.map((log: any) => creditAuction.interface.parseLog(log));
  const sellOrders = events.map((x: any) => {
    const order: Order = {
      userId: x.args[0],
      sellAmount: x.args[2],
      buyAmount: x.args[1],
    };
    return order;
  });

  const filterOrderCancellations = creditAuction.filters.CancellationSellOrder;
  const logsForCancellations = await creditAuction.queryFilter(
    filterOrderCancellations(),
    0,
    "latest",
  );
  const eventsForCancellations = logsForCancellations.map((log: any) =>
    creditAuction.interface.parseLog(log),
  );
  const sellOrdersDeletions = eventsForCancellations.map((x: any) => {
    const order: Order = {
      userId: x.args[0],
      sellAmount: x.args[2],
      buyAmount: x.args[1],
    };
    return order;
  });
  for (const orderDeletion of sellOrdersDeletions) {
    sellOrders.splice(sellOrders.indexOf(orderDeletion), 1);
  }
  return sellOrders;
}

export async function createTokensAndMint(
  users: Wallet[] | SignerWithAddress[],
  hre: HardhatRuntimeEnvironment,
): Promise<{ biddingToken: Contract }> {
  const ERC20 = await hre.ethers.getContractFactory("ERC20Mintable");
  const biddingToken = await ERC20.deploy("BT", "BT");

  for (const user of users) {
    await biddingToken.mint(user.address, BigNumber.from(10).pow(30));
  }
  return { biddingToken: biddingToken };
}

export async function approveTokens(
  creditAuction: Contract,
  users: Wallet[] | SignerWithAddress[],
  biddingToken: Contract,
): Promise<void> {
  for (const user of users) {
    await biddingToken
      .connect(user)
      .approve(creditAuction.address, BigNumber.from(10).pow(30));
  }
}

export function toPrice(result: [BigNumber, BigNumber]): Price {
  return {
    priceNumerator: result[0],
    priceDenominator: result[1],
  };
}

export async function placeOrders(
  creditAuction: Contract,
  sellOrders: Order[],
  hre: HardhatRuntimeEnvironment,
  referralCode = [""],
): Promise<void> {
  let i = 0;
  for (const sellOrder of sellOrders) {
    await creditAuction
      .connect(
        hre.waffle.provider.getWallets()[sellOrder.userId.toNumber() - 1],
      )
      .placeSellOrders(
        [sellOrder.buyAmount],
        [sellOrder.sellAmount],
        [queueStartElement],
        referralCode[i] ?? "",
      );
    i++;
  }
}
