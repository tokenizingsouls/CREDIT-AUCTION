// SPDX-License-Identifier: MIT

pragma solidity =0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/math/SafeMath.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

import "./libraries/IdToAddressBiMap.sol";
import "./libraries/IterableOrderedOrderSet.sol";
import "./libraries/SafeCast.sol";

import "./interfaces/IReferralRewardManager.sol";

/**
 * @title CreditAuction
 * This is the contract that handles the auction of credit tokens
 */
contract CreditAuction is Ownable {
    using SafeERC20 for IERC20;
    using SafeMath for uint64;
    using SafeMath for uint96;
    using SafeMath for uint256;
    using SafeCast for uint256;
    using IterableOrderedOrderSet for IterableOrderedOrderSet.Data;
    using IterableOrderedOrderSet for bytes32;
    using IdToAddressBiMap for IdToAddressBiMap.Data;

    modifier atStageOrderPlacement() {
        require(
            block.timestamp < auctionData.auctionEndDate,
            "no longer in order placement phase"
        );
        _;
    }

    modifier atStageOrderPlacementAndCancelation() {
        require(
            block.timestamp < auctionData.orderCancellationEndDate,
            "no longer in order placement and cancelation phase"
        );
        _;
    }

    modifier atStageSolutionSubmission() {
        {
            uint256 auctionEndDate = auctionData.auctionEndDate;
            require(
                auctionEndDate != 0 &&
                    block.timestamp >= auctionEndDate &&
                    auctionData.clearingPriceOrder == bytes32(0),
                "Auction not in solution submission phase"
            );
        }
        _;
    }

    modifier atStageFinished() {
        require(
            auctionData.clearingPriceOrder != bytes32(0),
            "Auction not yet finished"
        );
        _;
    }

    event NewSellOrder(
        uint64 indexed userId,
        uint96 buyAmount,
        uint96 sellAmount,
        string referralCode
    );
    event CancellationSellOrder(
        uint64 indexed userId,
        uint96 buyAmount,
        uint96 sellAmount
    );
    event ClaimedFromOrder(
        uint64 indexed userId,
        uint96 buyAmount,
        uint96 sellAmount,
        string referralCode,
        uint256 referralFee
    );
    event NewUser(uint64 indexed userId, address indexed userAddress);
    event AuctionCleared(
        uint64 indexed userId,
        uint96 buyAmount,
        uint96 sellAmount,
        uint96 soldAuctioningTokens,
        uint96 soldBiddingTokens
    );
    event UserRegistration(address indexed user, uint64 userId);
    event WinningOrder(
        uint64 indexed user,
        address indexed userAddress,
        uint256 sumAuctioningTokenAmount
    );
    event AuctionProcessed(
        uint256 auctioningTokenSoldAmount,
        uint256 biddingTokenReceivedAmount
    );

    struct AuctionData {
        IERC20 biddingToken;
        uint256 orderCancellationEndDate;
        uint256 auctionEndDate;
        bytes32 initialAuctionOrder;
        uint256 minimumBiddingAmountPerOrder;
        uint256 interimSumBidAmount;
        bytes32 interimOrder;
        bytes32 clearingPriceOrder;
        uint96 volumeClearingPriceOrder;
        bool minFundingThresholdNotReached;
        uint256 minFundingThreshold;
    }
    IterableOrderedOrderSet.Data internal sellOrders;
    AuctionData public auctionData;
    mapping(bytes32 => string) public referrals;

    IdToAddressBiMap.Data private registeredUsers;
    uint64 public numUsers;

    uint256 public referralFeeNumerator = 65; // 6.5% of referral fee on 1000 basis
    uint256 public constant FEE_DENOMINATOR = 1000;

    IReferralRewardManager public referralRewardManager;

    uint256 public referralRewardAmount;

    // @dev: function to intiate a new auction
    // Warning: In case the auction is expected to raise more than
    // 2^96 units of the biddingToken, don't start the auction, as
    // it will not be settlable. This corresponds to about 79
    // billion DAI.
    //
    // Prices between biddingToken and auctioningToken are expressed by a
    // fraction whose components are stored as uint96.
    constructor(
        IReferralRewardManager _referralRewardManager,
        IERC20 _biddingToken,
        uint256 orderCancellationEndDate,
        uint256 auctionEndDate,
        uint96 _auctionedSellAmount,
        uint96 _minBuyAmount,
        uint256 minimumBiddingAmountPerOrder,
        uint256 minFundingThreshold
    ) Ownable() {
        require(
            address(_referralRewardManager) != address(0),
            "ReferralRewardManager cannot be zero address"
        );
        referralRewardManager = _referralRewardManager;

        require(_auctionedSellAmount > 0, "cannot auction zero tokens");
        require(_minBuyAmount > 0, "tokens cannot be auctioned for free");
        require(
            minimumBiddingAmountPerOrder > 0,
            "minimumBiddingAmountPerOrder is not allowed to be zero"
        );
        require(
            orderCancellationEndDate <= auctionEndDate,
            "time periods are not configured correctly"
        );
        require(
            auctionEndDate > block.timestamp,
            "auction end date must be in the future"
        );
        sellOrders.initializeEmptyList();
        uint64 userId = getUserId(msg.sender);
        auctionData = AuctionData(
            _biddingToken,
            orderCancellationEndDate,
            auctionEndDate,
            IterableOrderedOrderSet.encodeOrder(
                userId,
                _minBuyAmount,
                _auctionedSellAmount
            ),
            minimumBiddingAmountPerOrder,
            0,
            IterableOrderedOrderSet.QUEUE_START,
            bytes32(0),
            0,
            false,
            minFundingThreshold
        );
    }

    function setReferralFeeNumerator(uint256 newFeeNumerator) public onlyOwner {
        require(
            newFeeNumerator <= 100,
            "Referral fee is not allowed to be set higher than 10%"
        );
        referralFeeNumerator = newFeeNumerator;
    }

    function placeSellOrders(
        uint96[] memory _minBuyAmounts,
        uint96[] memory _sellAmounts,
        bytes32[] memory _prevSellOrders,
        string calldata referralCode
    ) external atStageOrderPlacement returns (uint64 userId) {
        return
            _placeSellOrders(
                _minBuyAmounts,
                _sellAmounts,
                _prevSellOrders,
                msg.sender,
                referralCode
            );
    }

    function placeSellOrdersOnBehalf(
        uint96[] memory _minBuyAmounts,
        uint96[] memory _sellAmounts,
        bytes32[] memory _prevSellOrders,
        address orderSubmitter,
        string calldata referralCode
    ) external atStageOrderPlacement returns (uint64 userId) {
        return
            _placeSellOrders(
                _minBuyAmounts,
                _sellAmounts,
                _prevSellOrders,
                orderSubmitter,
                referralCode
            );
    }

    function _placeSellOrders(
        uint96[] memory _minBuyAmounts,
        uint96[] memory _sellAmounts,
        bytes32[] memory _prevSellOrders,
        address orderSubmitter,
        string calldata referralCode
    ) internal returns (uint64 userId) {
        {
            (
                ,
                uint96 buyAmountOfInitialAuctionOrder,
                uint96 sellAmountOfInitialAuctionOrder
            ) = auctionData.initialAuctionOrder.decodeOrder();
            for (uint256 i = 0; i < _minBuyAmounts.length; i++) {
                require(
                    _minBuyAmounts[i].mul(buyAmountOfInitialAuctionOrder) <
                        sellAmountOfInitialAuctionOrder.mul(_sellAmounts[i]),
                    "limit price not better than mimimal offer"
                );
            }
        }
        uint256 sumOfSellAmounts = 0;
        userId = getUserId(orderSubmitter);
        uint256 minimumBiddingAmountPerOrder = auctionData
            .minimumBiddingAmountPerOrder;
        for (uint256 i = 0; i < _minBuyAmounts.length; i++) {
            require(
                _minBuyAmounts[i] > 0,
                "_minBuyAmounts must be greater than 0"
            );
            // orders should have a minimum bid size in order to limit the gas
            // required to compute the final price of the auction.
            require(
                _sellAmounts[i] > minimumBiddingAmountPerOrder,
                "order too small"
            );

            bytes32 encodedOrder = IterableOrderedOrderSet.encodeOrder(
                userId,
                _minBuyAmounts[i],
                _sellAmounts[i]
            );

            if (sellOrders.insert(encodedOrder, _prevSellOrders[i])) {
                if (bytes(referralCode).length != 0) {
                    require(
                        referralRewardManager.isCodeRegistered(referralCode),
                        "referral code not registered"
                    );
                    require(
                        referralRewardManager.referralCodeOwner(referralCode) !=
                            msg.sender,
                        "referral code owner cannot be submitter"
                    );
                    referrals[encodedOrder] = referralCode;
                }
                sumOfSellAmounts = sumOfSellAmounts.add(_sellAmounts[i]);
                emit NewSellOrder(
                    userId,
                    _minBuyAmounts[i],
                    _sellAmounts[i],
                    referralCode
                );
            }
        }
        auctionData.biddingToken.safeTransferFrom(
            msg.sender,
            address(this),
            sumOfSellAmounts
        );
    }

    function cancelSellOrders(
        bytes32[] memory _sellOrders
    ) public atStageOrderPlacementAndCancelation {
        uint64 userId = getUserId(msg.sender);
        uint256 claimableAmount = 0;
        for (uint256 i = 0; i < _sellOrders.length; i++) {
            // Note: we keep the back pointer of the deleted element so that
            // it can be used as a reference point to insert a new node.
            delete referrals[_sellOrders[i]];
            bool success = sellOrders.removeKeepHistory(_sellOrders[i]);
            if (success) {
                (
                    uint64 userIdOfIter,
                    uint96 buyAmountOfIter,
                    uint96 sellAmountOfIter
                ) = _sellOrders[i].decodeOrder();
                require(
                    userIdOfIter == userId,
                    "Only the user can cancel his orders"
                );
                claimableAmount = claimableAmount.add(sellAmountOfIter);
                emit CancellationSellOrder(
                    userId,
                    buyAmountOfIter,
                    sellAmountOfIter
                );
            }
        }
        auctionData.biddingToken.safeTransfer(msg.sender, claimableAmount); //[2]
    }

    function precalculateSellAmountSum(
        uint256 iterationSteps
    ) public atStageSolutionSubmission {
        (, , uint96 auctioneerSellAmount) = auctionData
            .initialAuctionOrder
            .decodeOrder();
        uint256 sumBidAmount = auctionData.interimSumBidAmount;
        bytes32 iterOrder = auctionData.interimOrder;

        for (uint256 i = 0; i < iterationSteps; i++) {
            iterOrder = sellOrders.next(iterOrder);
            (, , uint96 sellAmountOfIter) = iterOrder.decodeOrder();
            sumBidAmount = sumBidAmount.add(sellAmountOfIter);
        }

        require(
            iterOrder != IterableOrderedOrderSet.QUEUE_END,
            "reached end of order list"
        );

        // it is checked that not too many iteration steps were taken:
        // require that the sum of SellAmounts times the price of the last order
        // is not more than initially sold amount
        (, uint96 buyAmountOfIter, uint96 sellAmountOfIterLast) = iterOrder
            .decodeOrder();
        require(
            sumBidAmount.mul(buyAmountOfIter) <
                auctioneerSellAmount.mul(sellAmountOfIterLast),
            "too many orders summed up"
        );

        auctionData.interimSumBidAmount = sumBidAmount;
        auctionData.interimOrder = iterOrder;
    }

    // @dev function settling the auction and calculating the price
    function settleAuction()
        public
        atStageSolutionSubmission
        returns (bytes32 clearingOrder)
    {
        (
            uint64 auctioneerId,
            uint96 minAuctionedBuyAmount,
            uint96 fullAuctionedAmount
        ) = auctionData.initialAuctionOrder.decodeOrder();

        uint256 currentBidSum = auctionData.interimSumBidAmount;
        bytes32 currentOrder = auctionData.interimOrder;
        uint256 buyAmountOfIter;
        uint256 sellAmountOfIter;
        uint96 fillVolumeOfAuctioneerOrder = fullAuctionedAmount;
        // Sum order up, until fullAuctionedAmount is fully bought or queue end is reached
        do {
            bytes32 nextOrder = sellOrders.next(currentOrder);
            if (nextOrder == IterableOrderedOrderSet.QUEUE_END) {
                break;
            }
            currentOrder = nextOrder;
            (, buyAmountOfIter, sellAmountOfIter) = currentOrder.decodeOrder();
            currentBidSum = currentBidSum.add(sellAmountOfIter);
        } while (
            currentBidSum.mul(buyAmountOfIter) <
                fullAuctionedAmount.mul(sellAmountOfIter)
        );

        if (
            currentBidSum > 0 &&
            currentBidSum.mul(buyAmountOfIter) >=
            fullAuctionedAmount.mul(sellAmountOfIter)
        ) {
            // All considered/summed orders are sufficient to close the auction fully
            // at price between current and previous orders.
            uint256 uncoveredBids = currentBidSum.sub(
                fullAuctionedAmount.mul(sellAmountOfIter).div(buyAmountOfIter)
            );

            if (sellAmountOfIter >= uncoveredBids) {
                //[13]
                // Auction fully filled via partial match of currentOrder
                uint256 sellAmountClearingOrder = sellAmountOfIter.sub(
                    uncoveredBids
                );
                auctionData.volumeClearingPriceOrder = sellAmountClearingOrder
                    .toUint96();
                currentBidSum = currentBidSum.sub(uncoveredBids);
                clearingOrder = currentOrder;
            } else {
                //[14]
                // Auction fully filled via price strictly between currentOrder and the order
                // immediately before. For a proof, see the security-considerations.md
                currentBidSum = currentBidSum.sub(sellAmountOfIter);
                clearingOrder = IterableOrderedOrderSet.encodeOrder(
                    0,
                    fullAuctionedAmount,
                    currentBidSum.toUint96()
                );
            }
        } else {
            // All considered/summed orders are not sufficient to close the auction fully at price of last order //[18]
            // Either a higher price must be used or auction is only partially filled

            if (currentBidSum > minAuctionedBuyAmount) {
                //[15]
                // Price higher than last order would fill the auction
                clearingOrder = IterableOrderedOrderSet.encodeOrder(
                    0,
                    fullAuctionedAmount,
                    currentBidSum.toUint96()
                );
            } else {
                //[16]
                // Even at the initial auction price, the auction is partially filled
                clearingOrder = IterableOrderedOrderSet.encodeOrder(
                    0,
                    fullAuctionedAmount,
                    minAuctionedBuyAmount
                );
                fillVolumeOfAuctioneerOrder = currentBidSum
                    .mul(fullAuctionedAmount)
                    .div(minAuctionedBuyAmount)
                    .toUint96();
            }
        }
        auctionData.clearingPriceOrder = clearingOrder;

        if (auctionData.minFundingThreshold > currentBidSum) {
            auctionData.minFundingThresholdNotReached = true;
        }
        processFeesAndAuctioneerFunds(
            fillVolumeOfAuctioneerOrder,
            auctioneerId
        );

        // decoding in order to pass cleared data to event
        (
            uint64 userId,
            uint96 buyAmount,
            uint96 sellAmount
        ) = IterableOrderedOrderSet.decodeOrder(clearingOrder);
        emit AuctionCleared(
            userId,
            buyAmount,
            sellAmount,
            fillVolumeOfAuctioneerOrder,
            uint96(currentBidSum)
        );
        // Gas refunds
        auctionData.initialAuctionOrder = bytes32(0);
        auctionData.interimOrder = bytes32(0);
        auctionData.interimSumBidAmount = uint256(0);
        auctionData.minimumBiddingAmountPerOrder = uint256(0);
    }

    function claimFromParticipantOrder(
        bytes32[] memory orders
    )
        public
        atStageFinished
        returns (
            uint256 sumAuctioningTokenAmount,
            uint256 sumBiddingTokenAmount
        )
    {
        for (uint256 i = 0; i < orders.length; i++) {
            // Note: we don't need to keep any information about the node since
            // no new elements need to be inserted.
            require(
                sellOrders.remove(orders[i]),
                "order is no longer claimable"
            );
        }
        AuctionData memory auction = auctionData;
        (, uint96 priceNumerator, uint96 priceDenominator) = auction
            .clearingPriceOrder
            .decodeOrder();
        (uint64 userId, , ) = orders[0].decodeOrder();
        bool minFundingThresholdNotReached = auctionData
            .minFundingThresholdNotReached;
        for (uint256 i = 0; i < orders.length; i++) {
            (uint64 userIdOrder, uint96 buyAmount, uint96 sellAmount) = orders[
                i
            ].decodeOrder();
            require(
                userIdOrder == userId,
                "only allowed to claim for same user"
            );
            bool winningBid;
            if (minFundingThresholdNotReached) {
                //[10]
                sumBiddingTokenAmount = sumBiddingTokenAmount.add(sellAmount);
            } else {
                //[23]
                if (orders[i] == auction.clearingPriceOrder) {
                    //[25]
                    sumAuctioningTokenAmount = sumAuctioningTokenAmount.add(
                        auction
                            .volumeClearingPriceOrder
                            .mul(priceNumerator)
                            .div(priceDenominator)
                    );
                    sumBiddingTokenAmount = sumBiddingTokenAmount.add(
                        sellAmount.sub(auction.volumeClearingPriceOrder)
                    );
                    winningBid = true;
                } else {
                    if (orders[i].smallerThan(auction.clearingPriceOrder)) {
                        //[17]
                        sumAuctioningTokenAmount = sumAuctioningTokenAmount.add(
                                sellAmount.mul(priceNumerator).div(
                                    priceDenominator
                                )
                            );
                        winningBid = true;
                    } else {
                        //[24]
                        sumBiddingTokenAmount = sumBiddingTokenAmount.add(
                            sellAmount
                        );
                    }
                }
            }

            string memory referralCode = referrals[orders[i]];
            uint256 referralFee;
            if (bytes(referralCode).length > 0 && winningBid) {
                referralFee = sellAmount.mul(referralFeeNumerator).div(
                    FEE_DENOMINATOR
                );
                referralRewardManager.addToBalance(referralCode, referralFee);
                referralRewardAmount = referralRewardAmount.add(referralFee);
            }

            emit ClaimedFromOrder(
                userId,
                buyAmount,
                sellAmount,
                referralCode,
                referralFee
            );
        }

        // only emit WinningOrder event if the user actually won something
        if (sumAuctioningTokenAmount > 0) {
            address userAddress = registeredUsers.getAddressAt(userId);
            emit WinningOrder(userId, userAddress, sumAuctioningTokenAmount);
        }

        // no auction token sent
        sendOutTokens(sumBiddingTokenAmount, userId); //[3]
    }

    function processFeesAndAuctioneerFunds(
        uint256 fillVolumeOfAuctioneerOrder,
        uint64 auctioneerId
    ) internal {
        uint256 biddingTokenReceivedAmount;
        uint256 auctioningTokenSoldAmount;

        if (auctionData.minFundingThresholdNotReached) {
            // no auction token sent
            sendOutTokens(0, auctioneerId); //[4]
        } else {
            //[11]
            (, uint96 priceNumerator, uint96 priceDenominator) = auctionData
                .clearingPriceOrder
                .decodeOrder();

            uint256 biddingTokenAmount = fillVolumeOfAuctioneerOrder
                .mul(priceDenominator)
                .div(priceNumerator);
            // no auction token sent
            sendOutTokens(biddingTokenAmount, auctioneerId); //[5]

            auctioningTokenSoldAmount = fillVolumeOfAuctioneerOrder;
            biddingTokenReceivedAmount = biddingTokenAmount;
        }

        emit AuctionProcessed(
            auctioningTokenSoldAmount,
            biddingTokenReceivedAmount
        );
    }

    function sendOutTokens(uint256 biddingTokenAmount, uint64 userId) internal {
        address userAddress = registeredUsers.getAddressAt(userId);
        if (biddingTokenAmount > 0) {
            auctionData.biddingToken.safeTransfer(
                userAddress,
                biddingTokenAmount
            );
        }
    }

    function registerUser(address user) public returns (uint64 userId) {
        numUsers = numUsers.add(1).toUint64();
        require(
            registeredUsers.insert(numUsers, user),
            "User already registered"
        );
        userId = numUsers;
        emit UserRegistration(user, userId);
    }

    function getUserId(address user) public returns (uint64 userId) {
        if (registeredUsers.hasAddress(user)) {
            userId = registeredUsers.getId(user);
        } else {
            userId = registerUser(user);
            emit NewUser(userId, user);
        }
    }

    function getSecondsRemainingInBatch() public view returns (uint256) {
        if (auctionData.auctionEndDate < block.timestamp) {
            return 0;
        }
        return auctionData.auctionEndDate.sub(block.timestamp);
    }

    function containsOrder(bytes32 order) public view returns (bool) {
        return sellOrders.contains(order);
    }
}
