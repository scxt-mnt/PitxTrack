import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PEEK } from "./MapView";

// Draggable bottom sheet with three stops: peek / half / full.
export default function BusSheet({ header, children, onHeight }: { header: ReactNode; children: ReactNode; onHeight: (h: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [H, setH] = useState(720);
  const [vis, setVis] = useState(PEEK);
  const [dragging, setDragging] = useState(false);
  const d = useRef<{ y: number; v: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!.parentElement!;
    const ro = new ResizeObserver(() => setH(el.clientHeight)); ro.observe(el); setH(el.clientHeight);
    return () => ro.disconnect();
  }, []);
  const snaps = [PEEK, Math.round(H * 0.52), Math.round(H * 0.88)];
  useEffect(() => { onHeight(vis); }, [vis]);

  const nearest = (v: number) => snaps.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  const next = () => snaps[(snaps.indexOf(nearest(vis)) + 1) % snaps.length];

  return (
    <div ref={ref} className="absolute inset-x-0 bottom-0 z-20 flex flex-col bg-white rounded-t-[28px] shadow-[0_-6px_24px_rgba(15,23,42,.14)]"
      style={{ height: vis, transition: dragging ? "none" : "height .28s cubic-bezier(.2,.8,.2,1)" }}>
      <div className="shrink-0 touch-none select-none"
        onPointerDown={e => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); d.current = { y: e.clientY, v: vis, moved: false }; }}
        onPointerMove={e => {
          if (!d.current) return;
          const dy = d.current.y - e.clientY;
          if (!d.current.moved && Math.abs(dy) < 4) return;
          d.current.moved = true; setDragging(true);
          setVis(Math.max(PEEK - 30, Math.min(snaps[2], d.current.v + dy)));
        }}
        onPointerUp={() => { const m = d.current?.moved; d.current = null; setDragging(false); setVis(m ? nearest(vis) : next()); }}
        onPointerCancel={() => { d.current = null; setDragging(false); setVis(nearest(vis)); }}>
        <button aria-label="Resize bus list" className="block w-full pt-2.5 pb-2" onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setVis(next()); } }}>
          <span className="block mx-auto w-10 h-1.5 rounded-full bg-slate-300" />
        </button>
        {header}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">{children}</div>
    </div>
  );
}
