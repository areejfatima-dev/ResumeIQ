import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordToggle({ visible, onToggle }) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const label = visible ? "Hide password" : "Show password";

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      aria-label={label}
      aria-pressed={visible}
      title={label}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        ...styles.button,
        color: focused || hovered ? "#5EEAD4" : "#7C8A96",
        boxShadow: focused ? "0 0 0 2px #5EEAD455" : "none",
      }}
    >
      <span style={styles.icon}>
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </span>
    </button>
  );
}

const styles = {
  button: {
    position: "absolute",
    right: 10,
    top: "50%",
    transform: "translateY(-50%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 36,
    height: 36,
    padding: 0,
    borderRadius: 8,
    border: "none",
    background: "transparent",
    cursor: "pointer",
    outline: "none",
    zIndex: 5,
    pointerEvents: "auto",
    WebkitTapHighlightColor: "transparent",
  },
  icon: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
};
