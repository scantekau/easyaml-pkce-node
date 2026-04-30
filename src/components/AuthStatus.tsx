import { useEffect, useState, useRef } from "react";
import styles from "./AuthStatus.module.scss";

interface AuthStatusProps {
  isAuthenticated: boolean;
  onStepClick?: (step: AuthStep | null) => void;
}

export interface AuthStep {
  id: number;
  title: string;
  description: string;
  status: "pending" | "in-progress" | "completed" | "error";
  detailedDescription?: string;
}

const AUTH_STEPS: Omit<AuthStep, "status">[] = [
  {
    id: 1,
    title: "Generate PKCE Parameters",
    description: "Creating code verifier, challenge, and state",
  },
  {
    id: 2,
    title: "Redirect to Authorization",
    description: "Redirecting to easyAML login page",
  },
  {
    id: 3,
    title: "User Authentication",
    description: "User logs in with credentials",
  },
  {
    id: 4,
    title: "Handle Callback",
    description: "Validating state and extracting authorization code",
  },
  {
    id: 5,
    title: "Exchange Code for Tokens",
    description: "Trading authorization code for access tokens",
  },
  {
    id: 6,
    title: "Store Tokens",
    description: "Saving tokens securely in cookies",
  },
  {
    id: 7,
    title: "Authentication Complete",
    description: "Ready to make authenticated API requests",
  },
];

const DETAILED_DESCRIPTIONS: Record<number, string> = {
  1: "Generates a random code verifier (43-128 character random string), creates a state parameter to prevent CSRF attacks, and generates a code challenge by SHA-256 hashing the code verifier. These values are stored in sessionStorage for later use during the token exchange.",
  2: "Constructs the authorization URL with all required parameters including client ID, redirect URI, response type, scopes, code challenge, and state. The user is then redirected to the easyAML login page where they will authenticate with their username and password.",
  3: "User authenticates with easyAML using their credentials. Upon successful authentication, easyAML redirects back to the application with an authorization code and state parameter in the callback URL.",
  4: "Extracts the authorization code and state from the callback URL. Retrieves the stored state and code verifier from sessionStorage. Validates that the state parameter matches to prevent CSRF attacks. If validation fails, the authentication process is aborted.",
  5: "Sends a POST request to the easyAML token endpoint with the authorization code and code verifier. easyAML verifies that the code verifier matches the original code challenge. Upon successful verification, easyAML returns an access token, refresh token, and ID token.",
  6: "Stores the received tokens (access token, refresh token, and ID token) securely in HTTP-only cookies via the TokenStorage utility. Clears the temporary PKCE parameters (code verifier and state) from sessionStorage as they are no longer needed.",
  7: "Authentication flow is complete. The access token is now available and will be automatically included as a Bearer token in all API requests. The refresh token can be used to obtain new access tokens when they expire.",
};

const AuthStatus = ({ isAuthenticated, onStepClick }: AuthStatusProps) => {
  const isInitialMount = useRef(true);
  const previousAuthState = useRef(isAuthenticated);

  const [steps, setSteps] = useState<AuthStep[]>(() => {
    // Try to restore steps from sessionStorage
    const saved = sessionStorage.getItem("auth_steps");
    if (saved) {
      try {
        const parsedSteps = JSON.parse(saved);
        return parsedSteps;
      } catch {
        // Fall through to default
      }
    }
    return AUTH_STEPS.map((step) => ({ ...step, status: "pending" as const }));
  });

  // Check if all steps are completed
  const hasActiveSteps = steps.some((step) => step.status === "in-progress");

  // Get current or most recent step for display
  const currentStep =
    steps.find((step) => step.status === "in-progress") ||
    steps.filter((step) => step.status === "completed").pop() ||
    steps[0];

  const handleStepClick = (step: AuthStep) => {
    if (onStepClick) {
      onStepClick({
        ...step,
        detailedDescription: DETAILED_DESCRIPTIONS[step.id],
      });
    }
  };

  useEffect(() => {
    // Save steps to sessionStorage whenever they change
    sessionStorage.setItem("auth_steps", JSON.stringify(steps));
  }, [steps]);

  useEffect(() => {
    // Skip on initial mount
    if (isInitialMount.current) {
      isInitialMount.current = false;
      previousAuthState.current = isAuthenticated;
      return;
    }

    // Only reset when user actually logs out (transition from true to false)
    if (previousAuthState.current && !isAuthenticated) {
      setSteps(
        AUTH_STEPS.map((step) => ({ ...step, status: "pending" as const })),
      );
      sessionStorage.removeItem("auth_steps");
    }

    previousAuthState.current = isAuthenticated;
  }, [isAuthenticated]);

  useEffect(() => {
    // Listen for auth flow events
    const handleAuthStep = (event: CustomEvent<{ step: number }>) => {
      const stepNumber = event.detail.step;

      setSteps((prevSteps) =>
        prevSteps.map((step) => {
          if (step.id < stepNumber) {
            return { ...step, status: "completed" };
          } else if (step.id === stepNumber) {
            return { ...step, status: "in-progress" };
          }
          return step;
        }),
      );
    };

    const handleAuthComplete = () => {
      setSteps((prevSteps) =>
        prevSteps.map((step) => ({ ...step, status: "completed" })),
      );
    };

    const handleAuthError = () => {
      setSteps((prevSteps) =>
        prevSteps.map((step) => {
          if (step.status === "in-progress") {
            return { ...step, status: "error" };
          }
          return step;
        }),
      );
    };

    window.addEventListener("auth:step", handleAuthStep as EventListener);
    window.addEventListener("auth:complete", handleAuthComplete);
    window.addEventListener("auth:error", handleAuthError);

    return () => {
      window.removeEventListener("auth:step", handleAuthStep as EventListener);
      window.removeEventListener("auth:complete", handleAuthComplete);
      window.removeEventListener("auth:error", handleAuthError);
    };
  }, []);

  return (
    <div className={styles.authStatus}>
      <h2>Authentication Flow</h2>
      {hasActiveSteps ? (
        <h3 className={styles.currentStepTitle}>{currentStep.title}</h3>
      ) : isAuthenticated ? (
        <h3 className={styles.statusAuthenticated}>✓ Authenticated</h3>
      ) : null}
      <div>
        {steps.map((step, index) => (
          <div key={step.id}>
            <div>
              <div
                className={styles[step.status]}
                title={`${step.title}: ${step.description}`}
                onClick={() => handleStepClick(step)}
              >
                {step.status === "completed" && isAuthenticated ? (
                  <span>{step.id}</span>
                ) : step.status === "completed" ? (
                  <span className={styles.checkmark}>✓</span>
                ) : step.status === "error" ? (
                  <span className={styles.error}>✗</span>
                ) : step.status === "in-progress" ? (
                  <span className={styles.spinner} />
                ) : (
                  <span>{step.id}</span>
                )}
              </div>
              {index < steps.length - 1 && (
                <div
                  className={`${styles.stepLine} ${
                    step.status === "completed" ? styles.completed : ""
                  }`}
                />
              )}
            </div>
            <div>
              <h4>{step.title}</h4>
              <p>{step.description}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AuthStatus;
