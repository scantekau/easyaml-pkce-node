import { useState, useEffect, useRef } from "react";
import styles from "./WebhookLog.module.scss";

type SignatureStatus = "unsigned" | "valid" | "invalid" | "no-secret" | "error";

interface SignatureResult {
  status: SignatureStatus;
  detail?: string;
}

interface WebhookDelivery {
  id: string;
  receivedAt: string;
  headers: Record<string, string>;
  body: unknown;
  signature?: SignatureResult;
}

const SIGNATURE_BADGE: Record<
  SignatureStatus,
  { label: string; className: string }
> = {
  valid: { label: "✓ Verified", className: "valid" },
  invalid: { label: "✗ Invalid", className: "invalid" },
  "no-secret": { label: "⚠ No secret", className: "warning" },
  error: { label: "⚠ Sig error", className: "warning" },
  unsigned: { label: "Unsigned", className: "unsigned" },
};

const WebhookLog = () => {
  const [webhookUrl, setWebhookUrl] = useState("");
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Fetch webhook URL
  useEffect(() => {
    fetch("/webhooks/url")
      .then((r) => r.json())
      .then((data) => setWebhookUrl(data.url))
      .catch(() => setWebhookUrl("(unable to detect)"));
  }, []);

  // Fetch existing deliveries
  useEffect(() => {
    fetch("/webhooks/deliveries")
      .then((r) => r.json())
      .then((data) => setDeliveries(data))
      .catch(() => {});
  }, []);

  // SSE stream for live updates
  useEffect(() => {
    const es = new EventSource("/webhooks/stream");
    eventSourceRef.current = es;

    es.onopen = () => setConnected(true);
    es.onmessage = (event) => {
      const delivery = JSON.parse(event.data) as WebhookDelivery;
      setDeliveries((prev) => [delivery, ...prev].slice(0, 50));
    };
    es.onerror = () => setConnected(false);

    return () => {
      es.close();
      setConnected(false);
    };
  }, []);

  const handleCopy = async () => {
    if (!webhookUrl) return;
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  const getEventType = (delivery: WebhookDelivery): string => {
    const body = delivery.body as Record<string, unknown> | undefined;
    if (body && typeof body === "object") {
      if (typeof body.event_type === "string") return body.event_type;
      if (typeof body.type === "string") return body.type;
      if (typeof body.event === "string") return body.event;
    }
    return "unknown";
  };

  return (
    <div className={styles.webhookLog}>
      <div className={styles.header}>
        <h3>🔔 Webhook Receiver</h3>
        <span className={`${styles.status} ${connected ? styles.connected : styles.disconnected}`}>
          {connected ? "● Live" : "○ Connecting..."}
        </span>
      </div>

      <p className={styles.description}>
        Register this URL as a webhook endpoint in your easyAML portal to see
        deliveries appear here in real time.
      </p>

      <div className={styles.urlSection}>
        <code className={styles.url}>{webhookUrl || "Loading..."}</code>
        <button
          onClick={handleCopy}
          className={styles.copyBtn}
          disabled={!webhookUrl}
          title={copied ? "Copied!" : "Copy URL"}
        >
          {copied ? "✓ Copied" : "📋 Copy"}
        </button>
      </div>

      <div className={styles.deliveriesList}>
        {deliveries.length === 0 ? (
          <div className={styles.empty}>
            <p>No webhook deliveries yet.</p>
            <p className={styles.hint}>
              Waiting for incoming webhooks...
            </p>
          </div>
        ) : (
          deliveries.map((d) => (
            <div
              key={d.id}
              className={`${styles.delivery} ${expanded === d.id ? styles.expanded : ""}`}
              onClick={() => setExpanded(expanded === d.id ? null : d.id)}
            >
              <div className={styles.deliverySummary}>
                <div className={styles.summaryLeft}>
                  <span className={styles.eventType}>{getEventType(d)}</span>
                  {d.signature && (
                    <span
                      className={`${styles.sigBadge} ${styles[SIGNATURE_BADGE[d.signature.status].className]}`}
                      title={d.signature.detail}
                    >
                      {SIGNATURE_BADGE[d.signature.status].label}
                    </span>
                  )}
                </div>
                <span className={styles.time}>{formatTime(d.receivedAt)}</span>
              </div>
              {expanded === d.id && (
                <>
                  {d.signature && (
                    <div className={styles.sigDetail}>
                      Signature: <strong>{d.signature.status}</strong>
                      {d.signature.detail ? ` — ${d.signature.detail}` : ""}
                    </div>
                  )}
                  <pre className={styles.payload}>
                    {JSON.stringify(d.body, null, 2)}
                  </pre>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default WebhookLog;
