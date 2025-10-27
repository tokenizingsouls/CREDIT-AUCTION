// SPDX-License-Identifier: MIT

pragma solidity =0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";
import "@openzeppelin/contracts/utils/math/SafeMath.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

import "./interfaces/IReferralRewardManager.sol";

/**
 * @title ReferralRewardManager
 * This is the contract that handles the referral rewards
 */
contract ReferralRewardManager is
    IReferralRewardManager,
    ReentrancyGuard,
    Ownable
{
    using SafeERC20 for IERC20;
    using SafeMath for uint256;

    mapping(string => address) public override codeToAddress;
    mapping(address => string) public override addressToCode;

    mapping(address => uint256) public balances;

    address public creditAuction;

    bool public withdrawOpen = false;

    event Withdraw(address indexed account, uint256 amount);
    event BalanceIncrease(address indexed account, uint256 amount);
    event CodeRegistered(address indexed account, string code);

    modifier onlyOwnerOrCreditAuction() {
        require(
            msg.sender == owner() || msg.sender == creditAuction,
            "ReferralRewardManager: unauthorized"
        );
        _;
    }

    function isCodeRegistered(
        string calldata _code
    ) public view override returns (bool) {
        return codeToAddress[_code] != address(0);
    }

    function referralCodeOwner(
        string calldata referralCode
    ) public view override returns (address) {
        return codeToAddress[referralCode];
    }

    function registerCode(string calldata _code) public override {
        require(
            bytes(_code).length > 0,
            "ReferralRewardManager: code cannot be empty"
        );
        require(
            bytes(_code).length <= 8,
            "ReferralRewardManager: code cannot be above 8"
        );

        require(
            codeToAddress[_code] == address(0),
            "ReferralRewardManager: code already registered or address already has code"
        );

        codeToAddress[_code] = msg.sender;
        addressToCode[msg.sender] = _code;

        emit CodeRegistered(msg.sender, _code);
    }

    function addToBalance(
        string calldata _referralCode,
        uint256 _amount
    ) public override onlyOwnerOrCreditAuction {
        require(
            isCodeRegistered(_referralCode),
            "ReferralRewardManager: code not registered"
        );

        address account = codeToAddress[_referralCode];

        balances[account] = balances[account].add(_amount);

        emit BalanceIncrease(account, _amount);
    }

    function withdraw(uint256 _amount) public nonReentrant {
        require(withdrawOpen, "ReferralRewardManager: withdraw not open");
        require(_amount > 0, "ReferralRewardManager: amount cannot be 0");
        require(
            balances[msg.sender] >= _amount,
            "ReferralRewardManager: insufficient balance"
        );

        balances[msg.sender] = balances[msg.sender].sub(_amount);
        (bool success, ) = msg.sender.call{value: _amount}("");
        require(success, "Transfer failed.");

        emit Withdraw(msg.sender, _amount);
    }

    function adminOverride(
        address _account,
        string calldata _code
    ) public onlyOwner {
        delete codeToAddress[addressToCode[_account]];

        codeToAddress[_code] = _account;
        addressToCode[_account] = _code;

        emit CodeRegistered(_account, _code);
    }

    function emergencyWithdraw() public onlyOwner {
        (bool success, ) = msg.sender.call{value: address(this).balance}("");
        require(success, "Transfer failed.");
    }

    function setCreditAuction(address _creditAuction) public onlyOwner {
        creditAuction = _creditAuction;
    }

    function openWithdraw() public onlyOwner {
        withdrawOpen = true;
    }

    // receive eth
    receive() external payable {}
}
