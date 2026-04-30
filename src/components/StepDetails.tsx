import type { AuthStep } from "./AuthStatus";
import styles from "./StepDetails.module.scss";

interface StepDetailsProps {
  step: AuthStep | null;
  onClose: () => void;
}

const StepDetails = ({ step, onClose }: StepDetailsProps) => {
  if (!step) {
    return (
      <div className={styles.stepDetails}>
        <p className={styles.placeholder}>
          Click on any step above to learn more about that part of the
          authentication flow
        </p>
      </div>
    );
  }

  return (
    <div className={styles.stepDetails}>
      <div>
        <div>
          <span>Step {step.id}</span>
          <h3>{step.title}</h3>
        </div>
        <button onClick={onClose}>✕</button>
      </div>
      <p>{step.detailedDescription}</p>
    </div>
  );
};

export default StepDetails;
