// SPDX-License-Identifier: MIT

pragma solidity =0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "../CreditAuction.sol";
import "../interfaces/IWETH.sol";

contract DepositAndPlaceOrder {
    CreditAuction public immutable creditAuction;
    IWETH public immutable nativeTokenWrapper;

    constructor(address creditAuctionAddress, address _nativeTokenWrapper) {
        nativeTokenWrapper = IWETH(_nativeTokenWrapper);
        creditAuction = CreditAuction(creditAuctionAddress);
        require(
            IERC20(_nativeTokenWrapper).approve(
                creditAuctionAddress,
                type(uint256).max
            ),
            "DepositAndPlaceOrder: approve failed"
        );
    }

    function depositAndPlaceOrder(
        uint96[] memory _minBuyAmounts,
        bytes32[] memory _prevSellOrders,
        string calldata referralCode
    ) external payable returns (uint64 userId) {
        uint96[] memory sellAmounts = new uint96[](1);
        require(msg.value < 2 ** 96, "too much value sent");

        // WETH balance before
        uint256 balanceBefore = IERC20(address(nativeTokenWrapper)).balanceOf(
            address(this)
        );

        nativeTokenWrapper.deposit{value: msg.value}();
        sellAmounts[0] = uint96(msg.value); // 150
        userId = creditAuction.placeSellOrdersOnBehalf(
            _minBuyAmounts,
            sellAmounts,
            _prevSellOrders,
            msg.sender,
            referralCode
        );

        // WETH balance after
        uint256 balanceAfter = IERC20(address(nativeTokenWrapper)).balanceOf(
            address(this)
        );

        // withdraw the remaining balance
        require(
            balanceAfter >= balanceBefore,
            "DepositAndPlaceOrder: balanceAfter < balanceBefore"
        );
        uint256 remainingBalance = balanceAfter - balanceBefore;
        if (remainingBalance != 0) {
            // wrap the remaining balance
            nativeTokenWrapper.withdraw(remainingBalance);
            // transfer the remaining balance to the user
            // slither-disable-next-line arbitrary-send-eth
            (bool success, ) = msg.sender.call{value: remainingBalance}("");
            require(success, "DepositAndPlaceOrder: transfer failed");
        }
    }

    receive() external payable {
        // only from nativeTokenWrapper
        require(
            msg.sender == address(nativeTokenWrapper),
            "DepositAndPlaceOrder: only nativeTokenWrapper"
        );
    }
}
