// SPDX-License-Identifier: BUSL-1.1

pragma solidity =0.8.20;

import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// @title ClaimerMocked
/// @dev This contract is here to verify the merkle proof of the claimer (the rest of the logic is stripped)
contract ClaimerMocked {
    bytes32 public root;

    constructor(bytes32 _merkleRoot) {
        root = _merkleRoot;
    }

    function verifyWinner(
        uint256 _amount,
        bytes32[] calldata _proof
    ) external view returns (bool) {
        bytes32 leaf = keccak256(
            bytes.concat(keccak256(abi.encode(msg.sender, _amount)))
        );

        return MerkleProof.verify(_proof, root, leaf);
    }
}
