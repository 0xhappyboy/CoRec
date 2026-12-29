import React, { useRef, useEffect } from "react";
export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  divider?: boolean;
}
interface MediaContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}
export const MediaContextMenu: React.FC<MediaContextMenuProps> = ({ x, y, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const isClosingRef = useRef(false);
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (isClosingRef.current) return;
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        isClosingRef.current = true;
        onClose();
        setTimeout(() => {
          isClosingRef.current = false;
        }, 50);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        isClosingRef.current = true;
        onClose();
        setTimeout(() => {
          isClosingRef.current = false;
        }, 50);
      }
    };
    document.addEventListener("mousedown", handleClickOutside, true);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside, true);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [onClose]);
  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
  };
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const getMenuPosition = () => {
    const menuWidth = 200;
    const menuHeight = items.length * 32 + 12;
    const padding = 8;
    let left = Math.min(x, window.innerWidth - menuWidth - padding);
    let top = Math.min(y, window.innerHeight - menuHeight - padding);
    left = Math.max(padding, left);
    top = Math.max(padding, top);
    return { left, top };
  };
  const position = getMenuPosition();
  const menuStyle: React.CSSProperties = {
    position: "fixed",
    left: position.left,
    top: position.top,
    zIndex: 10000,
    background: "var(--bg-secondary)",
    border: "1px solid var(--border-color)",
    borderRadius: "6px",
    boxShadow: "0 6px 24px rgba(0,0,0,0.25)",
    minWidth: "180px",
    padding: "4px 0",
    overflow: "hidden",
  };
  const itemStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 14px",
    fontSize: "12px",
    color: "var(--text-primary)",
    cursor: "pointer",
    background: "transparent",
    border: "none",
    width: "100%",
    textAlign: "left",
    lineHeight: 1.4,
  };
  const dividerStyle: React.CSSProperties = {
    height: "1px",
    background: "var(--border-color)",
    margin: "3px 10px",
  };
  const iconStyle: React.CSSProperties = {
    flexShrink: 0,
    color: "var(--text-secondary)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "16px",
    height: "16px",
  };
  const disabledItemStyle: React.CSSProperties = {
    opacity: 0.35,
    cursor: "not-allowed",
  };
  return (
    <div ref={menuRef} style={menuStyle} onClick={handleMenuClick} onContextMenu={handleContextMenu}>
      {items.map((item, index) => {
        if (item.divider) {
          return <div key={`divider-${index}`} style={dividerStyle} />;
        }
        const isDisabled = item.disabled || false;
        return (
          <button
            key={item.id}
            style={{
              ...itemStyle,
              ...(isDisabled ? disabledItemStyle : {}),
            }}
            onClick={() => {
              if (!isDisabled && !isClosingRef.current) {
                isClosingRef.current = true;
                item.onClick();
                onClose();
                setTimeout(() => {
                  isClosingRef.current = false;
                }, 50);
              }
            }}
            onMouseEnter={(e) => {
              if (!isDisabled) {
                e.currentTarget.style.background = "var(--hover-bg)";
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
            disabled={isDisabled}
          >
            {item.icon && <span style={iconStyle}>{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};
