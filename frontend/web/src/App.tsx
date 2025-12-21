import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface SkillData {
  id: number;
  name: string;
  encryptedScore: string;
  publicLevel: number;
  publicExp: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified?: boolean;
  decryptedValue?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [skills, setSkills] = useState<SkillData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingSkill, setCreatingSkill] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newSkillData, setNewSkillData] = useState({ name: "", score: "", level: "", exp: "", description: "" });
  const [selectedSkill, setSelectedSkill] = useState<SkillData | null>(null);
  const [decryptedScore, setDecryptedScore] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("timestamp");
  const [showCharts, setShowCharts] = useState(true);
  const [showLogs, setShowLogs] = useState(false);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setSkills([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const skillsList: SkillData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          skillsList.push({
            id: parseInt(businessId.replace('skill-', '')) || Date.now(),
            name: businessData.name,
            encryptedScore: businessId,
            publicLevel: Number(businessData.publicValue1) || 0,
            publicExp: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setSkills(skillsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setSkills([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createSkill = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingSkill(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const scoreValue = parseInt(newSkillData.score) || 0;
      const businessId = `skill-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, scoreValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newSkillData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newSkillData.level) || 0,
        parseInt(newSkillData.exp) || 0,
        newSkillData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Skill created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewSkillData({ name: "", score: "", level: "", exp: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingSkill(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailability = async () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const filteredSkills = skills.filter(skill => 
    skill.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    skill.description.toLowerCase().includes(searchTerm.toLowerCase())
  ).sort((a, b) => {
    if (sortBy === "timestamp") return b.timestamp - a.timestamp;
    if (sortBy === "level") return b.publicLevel - a.publicLevel;
    if (sortBy === "exp") return b.publicExp - a.publicExp;
    return 0;
  });

  const stats = {
    total: skills.length,
    verified: skills.filter(s => s.isVerified).length,
    avgLevel: skills.length > 0 ? skills.reduce((sum, s) => sum + s.publicLevel, 0) / skills.length : 0,
    avgExp: skills.length > 0 ? skills.reduce((sum, s) => sum + s.publicExp, 0) / skills.length : 0
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading SkillElite...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>SkillElite FHE</h1>
          <p>Private On-chain Identity Proof of Skill</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability} 
            className="check-btn"
          >
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Skill
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE SDK
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Required</h3>
              <p>Connect wallet for FHE operations</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Use button in top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM auto-initializes</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Interact</h4>
                    <p>Create or decrypt skills</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-dashboard">
        <div className="dashboard-sidebar">
          <div className="sidebar-section">
            <h3>Dashboard</h3>
            <div className="sidebar-menu">
              <button className="menu-item active">Skills</button>
              <button className="menu-item" onClick={() => setShowCharts(!showCharts)}>Charts</button>
              <button className="menu-item" onClick={() => setShowLogs(!showLogs)}>Logs</button>
            </div>
          </div>
          
          <div className="sidebar-section">
            <h3>Stats</h3>
            <div className="stats-panel">
              <div className="stat-item">
                <div className="stat-label">Total Skills</div>
                <div className="stat-value">{stats.total}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Verified</div>
                <div className="stat-value">{stats.verified}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Avg Level</div>
                <div className="stat-value">{stats.avgLevel.toFixed(1)}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Avg Exp</div>
                <div className="stat-value">{stats.avgExp.toFixed(1)}</div>
              </div>
            </div>
          </div>
          
          <div className="sidebar-section">
            <h3>Leaderboard</h3>
            <div className="leaderboard">
              {skills.slice(0, 5).sort((a, b) => b.publicLevel - a.publicLevel).map((skill, index) => (
                <div className="leaderboard-item" key={skill.id}>
                  <div className="rank">{index + 1}</div>
                  <div className="leaderboard-name">{skill.name}</div>
                  <div className="leaderboard-level">Lv.{skill.publicLevel}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
        
        <div className="dashboard-main">
          {showCharts && (
            <div className="charts-section">
              <div className="chart-panel">
                <h3>Skill Distribution</h3>
                <div className="chart-bars">
                  {[1, 2, 3, 4, 5].map(level => {
                    const count = skills.filter(s => s.publicLevel === level).length;
                    const max = Math.max(...[1,2,3,4,5].map(l => skills.filter(s => s.publicLevel === l).length));
                    return (
                      <div className="chart-bar-row" key={level}>
                        <div className="bar-label">Lv.{level}</div>
                        <div className="bar-container">
                          <div 
                            className="bar-fill" 
                            style={{ width: max > 0 ? `${(count / max) * 100}%` : '0%' }}
                          ></div>
                        </div>
                        <div className="bar-value">{count}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
              
              <div className="chart-panel">
                <h3>Verification Status</h3>
                <div className="verification-chart">
                  <div className="verification-item">
                    <div className="verification-label">Verified</div>
                    <div className="verification-bar">
                      <div 
                        className="verified-fill" 
                        style={{ width: skills.length > 0 ? `${(stats.verified / stats.total) * 100}%` : '0%' }}
                      ></div>
                    </div>
                    <div className="verification-count">{stats.verified}</div>
                  </div>
                  <div className="verification-item">
                    <div className="verification-label">Unverified</div>
                    <div className="verification-bar">
                      <div 
                        className="unverified-fill" 
                        style={{ width: skills.length > 0 ? `${((stats.total - stats.verified) / stats.total) * 100}%` : '0%' }}
                      ></div>
                    </div>
                    <div className="verification-count">{stats.total - stats.verified}</div>
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {showLogs && (
            <div className="logs-section">
              <h3>Recent Activity</h3>
              <div className="logs-list">
                {skills.slice(0, 10).map(skill => (
                  <div className="log-item" key={skill.id}>
                    <div className="log-time">{new Date(skill.timestamp * 1000).toLocaleString()}</div>
                    <div className="log-text">
                      <strong>{skill.name}</strong> created by {skill.creator.substring(0, 6)}...{skill.creator.substring(38)}
                    </div>
                    <div className={`log-status ${skill.isVerified ? 'verified' : 'pending'}`}>
                      {skill.isVerified ? 'Verified' : 'Pending'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          <div className="skills-section">
            <div className="section-header">
              <h2>Skills</h2>
              <div className="controls">
                <div className="search-box">
                  <input 
                    type="text" 
                    placeholder="Search..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <select 
                  className="sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="timestamp">Newest</option>
                  <option value="level">Level</option>
                  <option value="exp">Experience</option>
                </select>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">👀</div>
                <div className="notice-content">
                  <h4>View Only</h4>
                  <p>Connect wallet for FHE operations</p>
                </div>
              </div>
            )}
            
            <div className="skills-grid">
              {filteredSkills.length === 0 ? (
                <div className="no-skills">
                  <p>No skills found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect Wallet" : "Create First Skill"}
                  </button>
                </div>
              ) : filteredSkills.map((skill) => (
                <div 
                  className={`skill-card ${skill.isVerified ? "verified" : ""}`} 
                  key={skill.id}
                  onClick={() => setSelectedSkill(skill)}
                >
                  <div className="skill-header">
                    <div className="skill-name">{skill.name}</div>
                    <div className="skill-level">Lv.{skill.publicLevel}</div>
                  </div>
                  <div className="skill-description">{skill.description}</div>
                  <div className="skill-meta">
                    <div className="meta-item">
                      <span>Exp:</span>
                      <strong>{skill.publicExp}</strong>
                    </div>
                    <div className="meta-item">
                      <span>Creator:</span>
                      <strong>{skill.creator.substring(0, 6)}...{skill.creator.substring(38)}</strong>
                    </div>
                  </div>
                  <div className="skill-status">
                    {skill.isVerified ? (
                      <div className="status-verified">✅ Verified Score: {skill.decryptedValue}</div>
                    ) : (
                      <div className="status-pending">🔒 Encrypted</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateSkill 
          onSubmit={createSkill} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingSkill} 
          skillData={newSkillData} 
          setSkillData={setNewSkillData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedSkill && (
        <SkillDetailModal 
          skill={selectedSkill} 
          onClose={() => { 
            setSelectedSkill(null); 
            setDecryptedScore(null); 
          }} 
          decryptedScore={decryptedScore} 
          setDecryptedScore={setDecryptedScore} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedSkill.encryptedScore)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-section">
            <h4>SkillElite FHE</h4>
            <p>Private On-chain Identity Proof of Skill</p>
          </div>
          <div className="footer-section">
            <p>© 2024 SkillElite. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
};

const ModalCreateSkill: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  skillData: any;
  setSkillData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, skillData, setSkillData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'score' || name === 'level' || name === 'exp') {
      const intValue = value.replace(/[^\d]/g, '');
      setSkillData({ ...skillData, [name]: intValue });
    } else {
      setSkillData({ ...skillData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-skill-modal">
        <div className="modal-header">
          <h2>New Skill Proof</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Skill score encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Skill Name *</label>
            <input 
              type="text" 
              name="name" 
              value={skillData.name} 
              onChange={handleChange} 
              placeholder="Enter skill name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Score (Integer) *</label>
            <input 
              type="number" 
              name="score" 
              value={skillData.score} 
              onChange={handleChange} 
              placeholder="Enter score..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Level (1-10) *</label>
            <input 
              type="number" 
              min="1" 
              max="10" 
              name="level" 
              value={skillData.level} 
              onChange={handleChange} 
              placeholder="Enter level..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Experience *</label>
            <input 
              type="number" 
              name="exp" 
              value={skillData.exp} 
              onChange={handleChange} 
              placeholder="Enter experience..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Description</label>
            <textarea 
              name="description" 
              value={skillData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !skillData.name || !skillData.score || !skillData.level || !skillData.exp} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Skill"}
          </button>
        </div>
      </div>
    </div>
  );
};

const SkillDetailModal: React.FC<{
  skill: SkillData;
  onClose: () => void;
  decryptedScore: number | null;
  setDecryptedScore: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ skill, onClose, decryptedScore, setDecryptedScore, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedScore !== null) { 
      setDecryptedScore(null); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedScore(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="skill-detail-modal">
        <div className="modal-header">
          <h2>Skill Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="skill-info">
            <div className="info-item">
              <span>Skill Name:</span>
              <strong>{skill.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{skill.creator.substring(0, 6)}...{skill.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date:</span>
              <strong>{new Date(skill.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Level:</span>
              <strong>{skill.publicLevel}/10</strong>
            </div>
            <div className="info-item">
              <span>Experience:</span>
              <strong>{skill.publicExp}</strong>
            </div>
          </div>
          
          <div className="description-box">
            <h3>Description</h3>
            <p>{skill.description}</p>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Score</h3>
            
            <div className="data-row">
              <div className="data-label">Skill Score:</div>
              <div className="data-value">
                {skill.isVerified && skill.decryptedValue ? 
                  `${skill.decryptedValue} (Verified)` : 
                  decryptedScore !== null ? 
                  `${decryptedScore} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(skill.isVerified || decryptedScore !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : skill.isVerified ? (
                    "✅ Verified"
                  ) : decryptedScore !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Process</strong>
                <p>1. Encrypt integer score 2. Store on-chain 3. Decrypt offline 4. Verify with proof</p>
              </div>
            </div>
          </div>
          
          {(skill.isVerified || decryptedScore !== null) && (
            <div className="analysis-section">
              <h3>Skill Analysis</h3>
              <div className="skill-metrics">
                <div className="metric">
                  <div className="metric-label">Score</div>
                  <div className="metric-value">
                    {skill.isVerified ? skill.decryptedValue : decryptedScore}
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-label">Level</div>
                  <div className="metric-value">{skill.publicLevel}</div>
                </div>
                <div className="metric">
                  <div className="metric-label">Experience</div>
                  <div className="metric-value">{skill.publicExp}</div>
                </div>
                <div className="metric">
                  <div className="metric-label">Status</div>
                  <div className="metric-value">{skill.isVerified ? 'Verified' : 'Local'}</div>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!skill.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;