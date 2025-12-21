pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SkillEliteFHE is ZamaEthereumConfig {
    
    // Struct to store encrypted skill data
    struct SkillData {
        string skillId;                 
        euint32 encryptedScore;         
        uint256 publicValue1;           
        uint256 publicValue2;           
        string description;             
        address creator;                
        uint256 timestamp;              
        uint32 decryptedScore;          
        bool isVerified;                
    }
    
    // Mapping to store skill data by skill ID
    mapping(string => SkillData) public skillData;
    
    // Array to store all skill IDs
    string[] public skillIds;
    
    // Events for skill data creation and decryption verification
    event SkillDataCreated(string indexed skillId, address indexed creator);
    event DecryptionVerified(string indexed skillId, uint32 decryptedScore);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create new skill data entry
    function createSkillData(
        string calldata skillId,
        string calldata name,
        externalEuint32 encryptedScore,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        // Check if skill data already exists
        require(bytes(skillData[skillId].skillId).length == 0, "Skill data already exists");
        
        // Validate encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedScore, inputProof)), "Invalid encrypted input");
        
        // Store skill data
        skillData[skillId] = SkillData({
            skillId: skillId,
            encryptedScore: FHE.fromExternal(encryptedScore, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedScore: 0,
            isVerified: false
        });
        
        // Allow this contract to use the encrypted value
        FHE.allowThis(skillData[skillId].encryptedScore);
        
        // Make the encrypted value publicly decryptable
        FHE.makePubliclyDecryptable(skillData[skillId].encryptedScore);
        
        // Add skill ID to array
        skillIds.push(skillId);
        
        // Emit event
        emit SkillDataCreated(skillId, msg.sender);
    }
    
    // Function to verify decryption of skill score
    function verifyDecryption(
        string calldata skillId, 
        bytes memory abiEncodedClearScore,
        bytes memory decryptionProof
    ) external {
        // Check if skill data exists
        require(bytes(skillData[skillId].skillId).length > 0, "Skill data does not exist");
        // Check if data is already verified
        require(!skillData[skillId].isVerified, "Data already verified");
        
        // Prepare ciphertexts array
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(skillData[skillId].encryptedScore);
        
        // Verify decryption proof
        FHE.checkSignatures(cts, abiEncodedClearScore, decryptionProof);
        
        // Decode clear score value
        uint32 decodedScore = abi.decode(abiEncodedClearScore, (uint32));
        
        // Update skill data
        skillData[skillId].decryptedScore = decodedScore;
        skillData[skillId].isVerified = true;
        
        // Emit event
        emit DecryptionVerified(skillId, decodedScore);
    }
    
    // Function to get encrypted skill score
    function getEncryptedScore(string calldata skillId) external view returns (euint32) {
        require(bytes(skillData[skillId].skillId).length > 0, "Skill data does not exist");
        return skillData[skillId].encryptedScore;
    }
    
    // Function to get skill data
    function getSkillData(string calldata skillId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedScore
    ) {
        require(bytes(skillData[skillId].skillId).length > 0, "Skill data does not exist");
        SkillData storage data = skillData[skillId];
        
        return (
            data.skillId,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedScore
        );
    }
    
    // Function to get all skill IDs
    function getAllSkillIds() external view returns (string[] memory) {
        return skillIds;
    }
    
    // Function to check contract availability
    function isAvailable() public pure returns (bool) {
        return true;
    }
}