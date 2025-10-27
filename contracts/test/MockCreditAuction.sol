// SPDX-License-Identifier: MIT

pragma solidity =0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract MockCreditAuction {
    using SafeERC20 for IERC20;

    IERC20 public immutable weth;
    uint256 public sumOfSellAmounts;

    constructor(IERC20 _weth) {
        weth = _weth;
    }

    function setSumOfSellAmounts(uint256 _sumOfSellAmounts) external {
        sumOfSellAmounts = _sumOfSellAmounts;
    }

    function placeSellOrders(
        uint96[] memory _minBuyAmounts,
        uint96[] memory _sellAmounts,
        bytes32[] memory _prevSellOrders,
        string calldata referralCode
    ) external returns (uint64 userId) {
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
    ) external returns (uint64 userId) {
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
        uint96[] memory,
        uint96[] memory,
        bytes32[] memory,
        address,
        string calldata
    ) internal returns (uint64) {
        weth.safeTransferFrom(msg.sender, address(this), sumOfSellAmounts);

        return 0;
    }
}
