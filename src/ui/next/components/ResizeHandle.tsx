import {useRef,useState} from 'react';

export function ResizeHandle({
  onDelta,
  label,
}: {
  onDelta: (deltaX: number) => void;
  label: string;
}) {
  const [dragging, setDragging] = useState(false);
  const startX = useRef(0);

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      data-dragging={dragging ? 'true' : undefined}
      className="yz-resizer"
      onPointerDown={event => {
        event.preventDefault();
        startX.current = event.clientX;
        setDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (!dragging) return;
        const dx = event.clientX - startX.current;
        if (dx !== 0) {
          startX.current = event.clientX;
          onDelta(dx);
        }
      }}
      onPointerUp={event => {
        if (!dragging) return;
        setDragging(false);
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          // Ignore if pointer capture already released.
        }
      }}
      onPointerCancel={() => setDragging(false)}
    />
  );
}
