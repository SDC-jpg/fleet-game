// One item square (equipment slots, inventory, merge slots) and the hover
// tooltip it shows. Shared by the equipment screen and the merge drawer.
// Mouse: press to drag, right-click for the quick action. Finger (2026-11-21): drag starts
// once it moves a little; a double tap is the quick action (equip / take off / merge).

import { useRef } from 'react';
import type { Game, ItemInfo } from './game/Game';
import { SpriteIcon } from './CardScreen';
import { borderLook } from './rarityLook';
import type { Tip } from './itemTip';

/** A finger must move this far (CSS pixels) before a press becomes a drag. */
const TOUCH_DRAG_FROM = 8;
/** Two taps within this many milliseconds are a double tap. */
const DOUBLE_TAP_MS = 350;

/**
 * One square: an item icon with a rarity-coloured border, an empty slot, or a
 * locked one. Without onDown/onRight it can't be dragged or clicked (locked).
 */
export function Tile({
  item,
  game,
  className,
  slot,
  mergeSlot,
  onDown,
  onRight,
  onTip,
  tip,
}: {
  item: ItemInfo | null;
  game: Game | null;
  className: string;
  /** Equipment slot number (a drop target). */
  slot?: number;
  /** Merge slot number (a drop target while the merge drawer is open). */
  mergeSlot?: number;
  onDown?: () => void;
  onRight?: () => void;
  onTip: (t: Tip | null) => void;
  tip: Tip | null;
}) {
  const look = item ? borderLook(item) : null;
  /** A finger pressing here that hasn't moved enough to be a drag yet. */
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const lastTap = useRef(0);
  const lastPointer = useRef('mouse');
  return (
    <div
      className={`tile ${className} ${look?.className ?? ''}`}
      data-slot={slot}
      data-merge-slot={mergeSlot}
      style={look?.style}
      onPointerDown={(e) => {
        lastPointer.current = e.pointerType;
        if (e.pointerType === 'mouse') {
          if (e.button === 0 && item && onDown) {
            e.preventDefault(); // no text selection while dragging
            onDown();
          }
        } else press.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) < TOUCH_DRAG_FROM) return;
        press.current = null;
        lastTap.current = 0;
        if (item && onDown) onDown();
      }}
      onPointerUp={(e) => {
        const p = press.current;
        press.current = null;
        if (!p || p.id !== e.pointerId) return;
        // A tap: the second one soon after the first is a double tap.
        const now = performance.now();
        if (now - lastTap.current < DOUBLE_TAP_MS) {
          lastTap.current = 0;
          onRight?.();
        } else lastTap.current = now;
      }}
      onPointerCancel={() => (press.current = null)}
      onContextMenu={(e) => {
        e.preventDefault();
        // (A long press on a touch screen also sends this: only a real right click counts.)
        if (lastPointer.current === 'mouse') onRight?.();
      }}
      onMouseEnter={() => onTip(tip)}
      onMouseLeave={() => onTip(null)}
    >
      {item && <SpriteIcon game={game} name={item.icon} size={32} />}
      {item && item.plus > 0 && <span className="plus">+{item.plus}</span>}
    </div>
  );
}
