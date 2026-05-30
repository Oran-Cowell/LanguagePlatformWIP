import React from "react";
import { Spinner } from "react-bootstrap";

/**
 * Covers children with a semi-transparent layer + spinner while words load or translate.
 */
export function GameWithBusyOverlay({ children, show, message = "Loading…" }) {
  return (
    <div style={{ position: "relative", width: "100%" }}>
      {children}
      {show ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(255, 255, 255, 0.9)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            zIndex: 20,
            borderRadius: 8,
          }}
          aria-busy="true"
          aria-live="polite"
        >
          <Spinner animation="border" role="status" />
          <span style={{ marginTop: 12, fontSize: 15, color: "#333", textAlign: "center", padding: "0 16px" }}>
            {message}
          </span>
        </div>
      ) : null}
    </div>
  );
}
