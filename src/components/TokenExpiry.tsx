import { useEffect, useState } from "react";
import Card from "./Card";
import styles from "./TokenExpiry.module.scss";

interface TokenExpiryProps {
  timeRemaining: string;
  expiryTimestamp?: number; // Unix timestamp in seconds
  issuedTimestamp?: number; // Unix timestamp in seconds
}

const TokenExpiry = ({
  timeRemaining,
  expiryTimestamp,
  issuedTimestamp,
}: TokenExpiryProps) => {
  const [progressPercentage, setProgressPercentage] = useState(100);

  useEffect(() => {
    if (!expiryTimestamp || !issuedTimestamp) {
      setProgressPercentage(100);
      return;
    }

    const calculateProgress = () => {
      const now = Date.now();
      const expiryTime = expiryTimestamp * 1000;
      const issuedTime = issuedTimestamp * 1000;
      const totalDuration = expiryTime - issuedTime;
      const timeLeft = expiryTime - now;

      if (timeLeft <= 0) {
        setProgressPercentage(0);
        return;
      }

      const percentage = (timeLeft / totalDuration) * 100;
      setProgressPercentage(Math.max(0, Math.min(100, percentage)));
    };

    calculateProgress();
    const interval = setInterval(calculateProgress, 100);

    return () => clearInterval(interval);
  }, [expiryTimestamp, issuedTimestamp]);

  return (
    <Card className={styles.expiryCard}>
      <h3>Token Expiry</h3>
      <div>
        <div style={{ width: `${progressPercentage}%` }} />
        <span className={timeRemaining === "Expired" ? styles.expired : ""}>
          {timeRemaining}
        </span>
      </div>
    </Card>
  );
};

export default TokenExpiry;
