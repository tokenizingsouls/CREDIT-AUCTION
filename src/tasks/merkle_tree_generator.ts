import "@nomiclabs/hardhat-ethers";

import "hardhat-deploy";

import fs from "fs";
import path from "path";

import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { BigNumber } from "ethers";
import { restore } from "firestore-export-import";
import { task } from "hardhat/config";

import { admin, serviceAccount } from "../../lib/firebase";

type WinningBidder = {
  userAddress: string;
  sumActioningTokenAmount: BigNumber;
};

type UserRewardInfo = {
  [userAddress: string]: {
    proof: string | string[];
    rewardData?: (string | number)[];
  };
};

const uploadJsonToFirestore = async (filePath: string) => {
  try {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount as any),
    });
    console.log("Firebase Initialized");

    console.log("Now uploading data to firebase");
    await restore(path.resolve(__dirname, filePath));
    console.log("Upload Success");
  } catch (error) {
    console.log(error);
  }
};

const merkleTreeGenerator: () => void = () => {
  task("merkleTreeGenerator", "Fetchs winning bidders")
    .addOptionalParam("filePath", "Path to the winning Bidders file")
    .addOptionalParam("outputfilePath", "Path to the generated proofs file")
    .setAction(async (taskArgs) => {
      const filePath = taskArgs.filePath
        ? taskArgs.filePath
        : "./resources/winning-bidders.json";
      console.log("Using the file path:", filePath);

      // get the object from resources folder
      const winningBidders: WinningBidder[] = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, filePath), "utf8"),
      );

      // Create an array of leaf nodes for the Merkle tree
      const { tree, userRewards } = generateTreeInformation(winningBidders);

      // Get the Merkle tree root hash
      const root = tree.root;

      console.log("Merkle tree hash root:", root);

      const outputFilePath = taskArgs.outputfilePath
        ? taskArgs.outputfilePath
        : "./output/merkle-data-for-genesis-token.json";

      fs.writeFileSync(
        path.resolve(path.resolve(__dirname, outputFilePath)),
        JSON.stringify({ GENESIS_TOKEN_MERKLE_PROOFS: userRewards }),
      );

      await uploadJsonToFirestore(outputFilePath);
    });
};

function generateTreeInformation(
  winningBidders: WinningBidder[],
): { tree: StandardMerkleTree<string[]>; userRewards: UserRewardInfo } {
  const values = winningBidders.map((bidder) => {
    return [bidder.userAddress, bidder.sumActioningTokenAmount.toString()];
  });

  // Create a Merkle tree from the leaf nodes
  const tree = StandardMerkleTree.of(values, ["address", "uint256"]);

  //generate the json object that will be used to populate the firebase collection
  const userRewards: {
    [key: string]: { proof: string[]; rewardData: string[] };
  } = {};
  for (const [i, v] of tree.entries()) {
    const bidderInfo = winningBidders[i];
    const proof = tree.getProof(i);
    userRewards[bidderInfo.userAddress] = {
      proof: proof,
      rewardData: [v[0], v[1].toString()],
    };
  }

  return { tree, userRewards };
}

export { generateTreeInformation, merkleTreeGenerator };
