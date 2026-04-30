import { useState, useEffect } from "react";
import axios from "axios";
import styles from "./SettingsModal.module.scss";

type Environment = "local" | "dev" | "test" | "sandbox" | "prod";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SettingsModal = ({ isOpen, onClose }: SettingsModalProps) => {
  const [clientId, setClientId] = useState("");
  const [additionalScopes, setAdditionalScopes] = useState("");
  const [environment, setEnvironment] = useState<Environment>("sandbox");
  const [baseUrl, setBaseUrl] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      axios.get("/settings").then(({ data }) => {
        setClientId(data.clientId || "");
        setAdditionalScopes(data.additionalScopes || "");
        setEnvironment(data.environment || "sandbox");
        setBaseUrl(data.baseUrl || "");
        setSaved(false);
      });
    }
  }, [isOpen]);

  const handleSave = async () => {
    await axios.post("/settings", {
      clientId,
      environment,
      additionalScopes,
      baseUrl,
    });
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 1500);
  };

  const handleClear = async () => {
    if (confirm("Are you sure you want to clear all settings?")) {
      await axios.post("/settings", {
        clientId: "",
        environment: "sandbox",
        additionalScopes: "",
        baseUrl: "",
      });
      setClientId("");
      setAdditionalScopes("");
      setEnvironment("sandbox");
      setBaseUrl("");
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2>easyAML Settings</h2>
          <button className={styles.closeButton} onClick={onClose}>
            ×
          </button>
        </div>

        <div className={styles.modalBody}>
          <div className={styles.formGroup}>
            <label htmlFor="environment">
              Environment <span className={styles.required}>*</span>
            </label>
            <select
              id="environment"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as Environment)}
              className={styles.select}
            >
              <option value="local">Local</option>
              <option value="dev">Development</option>
              <option value="test">Test</option>
              <option value="sandbox">Sandbox</option>
              <option value="prod">Production</option>
            </select>
            <small>
              Select the environment to connect to
            </small>
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="clientId">
              Client ID <span className={styles.required}>*</span>
            </label>
            <input
              id="clientId"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="my-client"
              required
            />
            <small>Your easyAML client ID</small>
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="additionalScopes">Additional Scopes</label>
            <input
              id="additionalScopes"
              type="text"
              value={additionalScopes}
              onChange={(e) => setAdditionalScopes(e.target.value)}
              placeholder="offline_access roles"
            />
            <small>
              Space-separated. Default scopes (openid, profile, email) are
              always included
            </small>
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="baseUrl">Base URL (for ngrok/tunnels)</label>
            <input
              id="baseUrl"
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://your-subdomain.ngrok-free.dev"
            />
            <small>
              Set this to your public tunnel URL so OAuth redirects work correctly
            </small>
          </div>

          {saved && (
            <div className={styles.successMessage}>
              ✓ Settings saved successfully!
            </div>
          )}
        </div>

        <div className={styles.modalFooter}>
          <button
            className="btn btn-secondary"
            onClick={handleClear}
            type="button"
          >
            Clear Settings
          </button>
          <div className={styles.buttonGroup}>
            <button
              className={`btn ${styles.btnLight}`}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="btn btn-primary"
              onClick={handleSave}
              disabled={!clientId.trim()}
              type="button"
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
