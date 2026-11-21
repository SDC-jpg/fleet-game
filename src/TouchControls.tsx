// On-screen controls for touch screens (see engine/touch.ts):
// - a Move field (bottom left, out to the screen's left and bottom edges): put a finger
//   down anywhere in it and drag the way you want to fly (no drawn thumbstick);
// - an Attack field (right, above the buttons): drag the way you want to aim; holding it
//   fires (like holding left click) and the ship faces the aim, so you can fly one way
//   and shoot another;
// - Defend (like right click), Dash and Boost buttons, bottom right; a pause button.
// The two fields are invisible except on your first run, where each shows its outline and
// label until you first use it (remembered in this browser: TOUCH_HINTS_SETTING).
// Settings → Left-handed controls mirrors the layout. Each finger is followed separately.
// Drawn with CSS and inline SVG for now (.touch-* in index.css), so art can replace them.

import { useRef, useState } from 'react';
import type { Game } from './game/Game';
import { loadSetting } from './engine/settings';
import { TOUCH_HINTS_SETTING } from './engine/touch';

/** How far a finger must drag from where it landed for full speed / a firm aim, in CSS pixels (or a share of the screen's height on small screens). */
const fullDrag = () => Math.min(110, window.innerHeight * 0.18);

/** Four arrows (Move). */
function MoveIcon() {
  return (
    <svg viewBox="0 0 40 40" className="touch-icon" aria-hidden="true">
      <path d="M20 3 L26 10 H22 V18 H30 V14 L37 20 L30 26 V22 H22 V30 H26 L20 37 L14 30 H18 V22 H10 V26 L3 20 L10 14 V18 H18 V10 H14 Z" />
    </svg>
  );
}

/** A targeting reticle with a dashed arc behind it (Attack). */
function AttackIcon() {
  return (
    <svg viewBox="0 0 40 40" className="touch-icon" aria-hidden="true">
      <path className="arc" d="M5 28 A17 17 0 0 1 35 28" />
      <circle cx="20" cy="22" r="9" />
      <path d="M20 9 V16 M20 28 V35 M7 22 H14 M26 22 H33" />
      <circle className="dot" cx="20" cy="22" r="1.6" />
    </svg>
  );
}

/**
 * A field that follows one finger: where it lands is the middle, and how far and which way
 * it's dragged (-1..1 each way, capped) goes to `onDrag`. `onHold` = finger down / up.
 */
function DragField({
  className,
  label,
  icon,
  hint,
  onDrag,
  onHold,
}: {
  className: string;
  label: string;
  icon: React.ReactNode;
  /** Show the outline and label (first run, until first used). */
  hint: boolean;
  onDrag: (x: number, y: number) => void;
  onHold?: (down: boolean) => void;
}) {
  const finger = useRef<number | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const [used, setUsed] = useState(false);
  const move = (clientX: number, clientY: number) => {
    const R = fullDrag();
    let dx = (clientX - start.current.x) / R;
    let dy = (clientY - start.current.y) / R;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      dx /= d;
      dy /= d;
    }
    onDrag(dx, dy);
  };
  const release = () => {
    finger.current = null;
    onDrag(0, 0);
    onHold?.(false);
  };
  return (
    <div
      className={'touch-field ' + className + (hint && !used ? ' hint' : '')}
      onPointerDown={(e) => {
        if (finger.current !== null) return;
        finger.current = e.pointerId;
        start.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
        setUsed(true);
        onHold?.(true);
        onDrag(0, 0);
      }}
      onPointerMove={(e) => e.pointerId === finger.current && move(e.clientX, e.clientY)}
      onPointerUp={(e) => e.pointerId === finger.current && release()}
      onPointerCancel={(e) => e.pointerId === finger.current && release()}
    >
      {hint && !used && (
        <span className="touch-field-label">
          {label}
          {icon}
        </span>
      )}
    </div>
  );
}

/** A button that's "held" while a finger is on it. `onPress` runs once per press. */
function HoldButton({ className, label, onChange, onPress }: { className: string; label: string; onChange?: (down: boolean) => void; onPress?: () => void }) {
  const [down, setDown] = useState(false);
  const set = (d: boolean) => {
    setDown(d);
    onChange?.(d);
  };
  return (
    <button
      className={'touch-button ' + className + (down ? ' down' : '')}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        set(true);
        onPress?.();
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
    >
      {label}
    </button>
  );
}

/** `leftHanded`: the layout mirrored (Move on the right, Attack and the buttons on the left; labels unchanged). */
export function TouchControls({ game, leftHanded }: { game: Game; leftHanded: boolean }) {
  const t = game.touch;
  // Read once when the controls appear: the outlines and labels are for the first run only.
  const [hint] = useState(() => loadSetting(TOUCH_HINTS_SETTING) !== '1');
  return (
    <div className={'touch-controls' + (leftHanded ? ' left-handed' : '')}>
      <DragField
        className="move"
        label="Move"
        icon={<MoveIcon />}
        hint={hint}
        onDrag={(x, y) => {
          t.stickX = x;
          t.stickY = y;
        }}
      />
      <DragField
        className="attack"
        label="Attack"
        icon={<AttackIcon />}
        hint={hint}
        onDrag={(x, y) => {
          t.aimX = x;
          t.aimY = y;
        }}
        onHold={(d) => (t.attack = d)}
      />
      <div className="touch-buttons">
        <div className="touch-row">
          <HoldButton className="big defend" label="Defend" onChange={(d) => (t.defend = d)} onPress={() => t.defendPresses++} />
        </div>
        <div className="touch-row">
          <HoldButton className="small" label="Dash" onPress={() => t.dashPresses++} />
          <HoldButton className="small" label="Boost" onChange={(d) => (t.boost = d)} />
        </div>
      </div>
      <button className="touch-pause" onClick={() => game.setPaused(true)} aria-label="Pause">
        ❚❚
      </button>
    </div>
  );
}
