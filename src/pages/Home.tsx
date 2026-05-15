import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { easyamlApi } from "../services/api.service";
import SettingsModal from "../components/SettingsModal";
import InfoSection from "../components/InfoSection";
import TokenExpiry from "../components/TokenExpiry";
import UserInfo from "../components/UserInfo";
import AuthStatus from "../components/AuthStatus";
import StepDetails from "../components/StepDetails";
import WebhookLog from "../components/WebhookLog";
import type { AuthStep } from "../components/AuthStatus";
import { jwtDecode } from "jwt-decode";
import type { JwtPayload } from "jwt-decode";
import styles from "./Home.module.scss";

interface TokenPayload extends JwtPayload {
  name?: string;
  user_account?: string;
  user_role?: string;
  scope?: string;
}

interface UserProfile {
  name?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
}

const Home = () => {
  const { authState, loading: authLoading, login, logout, refreshAuth } = useAuth();
  const [apiResponse, setApiResponse] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [decodedToken, setDecodedToken] = useState<TokenPayload | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedRefresh, setCopiedRefresh] = useState(false);
  const [apiUrl, setApiUrl] = useState("/individuals");
  const [timeRemaining, setTimeRemaining] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [httpMethod, setHttpMethod] = useState<"GET" | "POST" | "PUT" | "PATCH" | "DELETE">("GET");
  const [requestBody, setRequestBody] = useState("{}");
  const [selectedStep, setSelectedStep] = useState<AuthStep | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userProfileLoading, setUserProfileLoading] = useState(false);
  const [individualEmail, setIndividualEmail] = useState("");
  const [creatingIndividual, setCreatingIndividual] = useState(false);
  const [individualResult, setIndividualResult] = useState<string>("");
  const [hasSettings, setHasSettings] = useState(false);

  const { authenticated } = authState;
  const accessToken = authState.accessToken;
  const refreshTokenValue = authState.refreshToken;

  // Check for settings on load
  useEffect(() => {
    fetch("/settings")
      .then((r) => r.json())
      .then((data) => setHasSettings(!!data.clientId))
      .catch(() => setHasSettings(false));
  }, [isSettingsOpen]);

  const handleCopyToken = async () => {
    if (accessToken) {
      try {
        await navigator.clipboard.writeText(accessToken);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.error("Failed to copy token:", err);
      }
    }
  };

  const handleCopyRefreshToken = async () => {
    if (refreshTokenValue) {
      try {
        await navigator.clipboard.writeText(refreshTokenValue);
        setCopiedRefresh(true);
        setTimeout(() => setCopiedRefresh(false), 2000);
      } catch (err) {
        console.error("Failed to copy refresh token:", err);
      }
    }
  };

  const handleRefreshToken = async () => {
    setRefreshing(true);
    setError("");
    try {
      await refreshAuth();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh token");
    } finally {
      setRefreshing(false);
    }
  };

  // Calculate time remaining until token expiry
  useEffect(() => {
    if (!decodedToken?.exp) {
      setTimeRemaining("");
      return;
    }

    const calculateTimeRemaining = () => {
      const expiryTime = decodedToken.exp! * 1000;
      const now = Date.now();
      const diff = expiryTime - now;

      if (diff <= 0) {
        setTimeRemaining("Expired");
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      const parts = [];
      if (days > 0) parts.push(`${days}d`);
      if (hours > 0) parts.push(`${hours}h`);
      if (minutes > 0) parts.push(`${minutes}m`);
      parts.push(`${seconds}s`);

      setTimeRemaining(parts.join(" "));
    };

    calculateTimeRemaining();
    const interval = setInterval(calculateTimeRemaining, 1000);
    return () => clearInterval(interval);
  }, [decodedToken]);

  // Decode the access token when it changes
  useEffect(() => {
    if (accessToken) {
      try {
        const decoded = jwtDecode<TokenPayload>(accessToken);
        setDecodedToken(decoded);
      } catch (error) {
        console.error("Failed to decode JWT:", error);
        setDecodedToken(null);
      }
    } else {
      setDecodedToken(null);
    }
  }, [accessToken]);

  // Fetch user profile from easyAML API when authenticated
  const [userProfileError, setUserProfileError] = useState(false);
  useEffect(() => {
    if (authenticated && !userProfile && !userProfileLoading && !userProfileError) {
      setUserProfileLoading(true);
      const api = easyamlApi();
      api
        .get("/user/profile")
        .then((response) => {
          setUserProfile(response.data as UserProfile);
        })
        .catch((err) => {
          console.error("Failed to fetch user profile:", err);
          setUserProfileError(true);
        })
        .finally(() => {
          setUserProfileLoading(false);
        });
    }
  }, [authenticated, userProfile, userProfileLoading, userProfileError]);

  const handleCreateIndividual = async () => {
    if (!individualEmail.trim()) {
      setError("Please enter an email address for the verification request");
      return;
    }

    setCreatingIndividual(true);
    setError("");
    setIndividualResult("");

    try {
      const api = easyamlApi();
      const response = await api.post("/individuals", {
        firstName: "Test",
        lastName: "Person",
        email: individualEmail.trim(),
        verify: true,
      });
      setIndividualResult(JSON.stringify(response.data, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create individual");
    } finally {
      setCreatingIndividual(false);
    }
  };

  const handleTestApiCall = async () => {
    if (!apiUrl.trim()) {
      setError("Please enter an API URL");
      return;
    }

    setLoading(true);
    setError("");
    setApiResponse("");

    try {
      const api = easyamlApi();
      let response;
      const hasBody = ["POST", "PUT", "PATCH"].includes(httpMethod);
      let parsedBody = {};
      if (hasBody && requestBody.trim()) {
        try {
          parsedBody = JSON.parse(requestBody);
        } catch {
          setError("Invalid JSON in request payload");
          setLoading(false);
          return;
        }
      }
      switch (httpMethod) {
        case "GET":
          response = await api.get(apiUrl);
          break;
        case "POST":
          response = await api.post(apiUrl, parsedBody);
          break;
        case "PUT":
          response = await api.put(apiUrl, parsedBody);
          break;
        case "PATCH":
          response = await api.patch(apiUrl, parsedBody);
          break;
        case "DELETE":
          response = await api.delete(apiUrl);
          break;
        default:
          response = await api.get(apiUrl);
      }
      setApiResponse(JSON.stringify(response.data, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "API call failed");
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className={styles.home}>
        <div className={styles.container}>
          <h1>Loading...</h1>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.home}>
      <aside className={`${styles.sidebar} ${styles.sidebarLeft}`}>
        <InfoSection
          title="How To"
          items={[
            "Sign in to easyAML as a user with App permissions",
            "Navigate to Integrations > My Integrations",
            "Create an App, then select it in the table",
            "On the App's detail page, click 'Add OAuth Client' in the OAuth Clients section",
            "Fill the form. For Scope, select 'User-scoped'",
            `Enter the server's callback URL as the Redirect URI (e.g. http://localhost:3001/auth/callback)`,
            "Submit the form, then open the Settings here and save the client ID",
            "Note: easyAML currently grants all default scopes automatically. Additional scopes (e.g. 'offline_access') can be specified for forward-compatibility.",
          ]}
          listType="ol"
          initiallyExpanded={!authenticated}
        />

        <InfoSection
          title="Features"
          items={[
            "✓ PKCE (Proof Key for Code Exchange) flow",
            "✓ Node.js backend — no CORS issues",
            "✓ Server-side token exchange",
            "✓ Runtime configuration via UI",
            "✓ Forward-compatible additional scopes support",
            "✓ Tokens stored in server session (not browser)",
            "✓ Automatic Bearer token via server proxy",
            "✓ Fetch user profile from easyAML API",
            "✓ Create individual with verification",
            "✓ Webhook receiver with live delivery log",
          ]}
        />
      </aside>

      <div className={styles.container}>
        <div className={styles.headerWithSettings}>
          <h1>easyAML PKCE Demo (Node Backend)</h1>
          <div className={styles.headerButtons}>
            <button
              onClick={() => setIsSettingsOpen(true)}
              className={`btn ${styles.btnSettings}`}
              title="Configure Client Settings"
            >
              ⚙️ Settings
            </button>
            {authenticated && (
              <button
                onClick={logout}
                className={`btn ${styles.btnDanger} ${styles.btnLogout}`}
              >
                Logout
              </button>
            )}
          </div>
        </div>

        {!hasSettings && (
          <div className={styles.warningMessage}>
            <p>
              ⚠️ No client credentials configured. Click Settings to configure
              your easyAML client.
            </p>
          </div>
        )}

        <AuthStatus
          isAuthenticated={authenticated}
          onStepClick={setSelectedStep}
        />

        <StepDetails
          step={selectedStep}
          onClose={() => setSelectedStep(null)}
        />

        <div className={styles.actions}>
          {!authenticated && (
            <button
              onClick={login}
              className={`btn ${styles.btnPrimary}`}
              disabled={!hasSettings}
            >
              Login with easyAML
            </button>
          )}
        </div>

        {authenticated && userProfile && (
          <div className={styles.tokenInfo}>
            <h3>Logged in as: {userProfile.name || userProfile.email || "Unknown"}</h3>
          </div>
        )}

        {authenticated && accessToken && (
          <div className={styles.tokenInfo}>
            <div className={styles.tokenSectionHeader}>
              <h3>Tokens</h3>
              <button
                onClick={handleRefreshToken}
                className={`btn ${styles.btnRefresh}`}
                disabled={refreshing}
                title="Request new tokens using refresh token"
              >
                {refreshing ? "🔄 Refreshing..." : "🔄 Refresh Tokens"}
              </button>
            </div>

            <div className={styles.tokenDisplay}>
              <div className={styles.tokenHeader}>
                <strong>Access Token:</strong>
                <button
                  onClick={handleCopyToken}
                  className={styles.copyButton}
                  title={copied ? "Copied!" : "Copy token"}
                >
                  {copied ? "✓ Copied" : "📋 Copy"}
                </button>
              </div>
              <code>
                {accessToken.substring(0, 50)}...
                {accessToken.substring(accessToken.length - 20)}
              </code>
            </div>

            {refreshTokenValue && (
              <div className={styles.tokenDisplay}>
                <div className={styles.tokenHeader}>
                  <strong>Refresh Token:</strong>
                  <button
                    onClick={handleCopyRefreshToken}
                    className={styles.copyButton}
                    title={copiedRefresh ? "Copied!" : "Copy refresh token"}
                  >
                    {copiedRefresh ? "✓ Copied" : "📋 Copy"}
                  </button>
                </div>
                <code>
                  {refreshTokenValue.substring(0, 50)}...
                  {refreshTokenValue.substring(refreshTokenValue.length - 20)}
                </code>
              </div>
            )}

            <p className={styles.tokenNote}>
              Tokens are stored server-side. API requests are proxied through the Node backend with the Bearer token attached automatically.
            </p>
          </div>
        )}

        {authenticated && <WebhookLog />}

        {authenticated && (
          <div className={styles.tokenInfo}>
            <h3>Create Test Individual</h3>
            <p style={{ marginBottom: "1rem", fontSize: "0.9rem" }}>
              Creates an individual named "Test Person" and sends a verification
              request to the email address below.
            </p>
            <div className={styles.actions}>
              <div className={styles.apiTestSection}>
                <input
                  type="email"
                  value={individualEmail}
                  onChange={(e) => setIndividualEmail(e.target.value)}
                  placeholder="Email for verification request"
                  className={styles.apiUrlInput}
                />
                <button
                  onClick={handleCreateIndividual}
                  className={`btn ${styles.btnPrimary}`}
                  disabled={creatingIndividual || !individualEmail.trim()}
                >
                  {creatingIndividual ? "Creating..." : "Create & Verify"}
                </button>
              </div>
            </div>
            {individualResult && (
              <pre
                style={{
                  background: "#f8f9fa",
                  padding: "1rem",
                  borderRadius: "8px",
                  marginTop: "1rem",
                  overflow: "auto",
                  maxHeight: "20vh",
                  fontSize: "0.8rem",
                }}
              >
                {individualResult}
              </pre>
            )}
          </div>
        )}

        {authenticated && (
          <div className={styles.tokenInfo}>
            <h3>Test API Call</h3>
            <div className={styles.actions}>
              <select
                value={httpMethod}
                onChange={(e) =>
                  setHttpMethod(e.target.value as "GET" | "POST" | "PUT" | "PATCH" | "DELETE")
                }
                className={styles.httpMethodSelect}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
            </div>
            {["POST", "PUT", "PATCH"].includes(httpMethod) && (
              <div className={styles.requestPayload}>
                <label>Request Payload</label>
                <textarea
                  value={requestBody}
                  onChange={(e) => setRequestBody(e.target.value)}
                  placeholder='{"key": "value"}'
                  className={styles.requestPayloadInput}
                  rows={5}
                />
              </div>
            )}
            <div className={styles.actions}>
              <div className={styles.apiTestSection}>
                <input
                  type="text"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="Enter API path (e.g., /individuals)"
                  className={styles.apiUrlInput}
                />
                <button
                  onClick={handleTestApiCall}
                  className={`btn ${styles.btnPrimary}`}
                  disabled={loading || !apiUrl.trim()}
                >
                  {loading ? "Loading..." : "Send"}
                </button>
              </div>
            </div>
            {apiResponse && (
              <pre
                style={{
                  background: "#f8f9fa",
                  padding: "1rem",
                  borderRadius: "8px",
                  marginTop: "1rem",
                  overflow: "auto",
                  maxHeight: "20vh",
                  fontSize: "0.8rem",
                }}
              >
                {apiResponse}
              </pre>
            )}
            {error && (
              <p style={{ color: "#ec0677", marginTop: "1rem", fontWeight: 500 }}>
                {error}
              </p>
            )}
          </div>
        )}
      </div>

      {authenticated && decodedToken && (
        <aside className={`${styles.sidebar} ${styles.sidebarRight}`}>
          <UserInfo
            name={decodedToken.name}
            userAccount={decodedToken.user_account}
            userRole={decodedToken.user_role}
            scopes={
              decodedToken.scope
                ?.split(" ")
                .filter((s) => s.startsWith("easyaml."))
                .map((s) => s.replace("easyaml.", ""))
                .sort() || []
            }
          />

          {timeRemaining && (
            <TokenExpiry
              timeRemaining={timeRemaining}
              expiryTimestamp={decodedToken?.exp}
              issuedTimestamp={decodedToken?.iat}
            />
          )}
        </aside>
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
};

export default Home;
