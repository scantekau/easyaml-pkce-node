import type { ReactNode } from "react";
import styles from "./Card.module.scss";

interface CardProps {
  children: ReactNode;
  className?: string;
}

const Card = ({ children, className = "" }: CardProps) => {
  return <div className={`${styles.card} ${className}`.trim()}>{children}</div>;
};

export default Card;
