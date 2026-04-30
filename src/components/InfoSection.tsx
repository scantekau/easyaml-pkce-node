import { useState } from "react";
import Card from "./Card";
import styles from "./InfoSection.module.scss";

interface InfoSectionProps {
  title: string;
  items: string[];
  listType?: "ul" | "ol";
  initiallyExpanded?: boolean;
}

const InfoSection = ({
  title,
  items,
  listType = "ul",
  initiallyExpanded = true,
}: InfoSectionProps) => {
  const [isExpanded, setIsExpanded] = useState(initiallyExpanded);

  const renderItemWithLinks = (text: string) => {
    // Match URLs in the format [text](url)
    const parts = text.split(/(\[.*?\]\(.*?\))/g);

    return parts.map((part, index) => {
      const linkMatch = part.match(/\[(.*?)\]\((.*?)\)/);
      if (linkMatch) {
        const [, linkText, url] = linkMatch;
        return (
          <a
            key={index}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            {linkText}
          </a>
        );
      }
      return <span key={index}>{part}</span>;
    });
  };

  const toggleExpanded = () => {
    setIsExpanded(!isExpanded);
  };

  return (
    <Card>
      <div className={styles.titleSection} onClick={toggleExpanded}>
        <h3 className={styles.title}>{title}</h3>
        <span
          className={`${styles.arrow} ${isExpanded ? styles.arrowUp : styles.arrowDown}`}
        >
          ▼
        </span>
      </div>
      <div
        className={`${styles.content} ${isExpanded ? styles.expanded : styles.collapsed}`}
      >
        {listType === "ol" ? (
          <ol className={styles.orderedList}>
            {items.map((item, index) => (
              <li key={index}>{renderItemWithLinks(item)}</li>
            ))}
          </ol>
        ) : (
          <ul className={styles.list}>
            {items.map((item, index) => (
              <li key={index}>{renderItemWithLinks(item)}</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
};

export default InfoSection;
