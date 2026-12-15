"use client";
import * as React from "react";
import { Eraser, PenLine, Trash2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/primitives";
import { Textarea } from "@/components/ui/input";
import type { ScratchpadData, Stroke } from "@/lib/exam/types";

const W = 600, H = 400;
const COLORS = ["#2a1a14", "#9a3b2e", "#1d4ed8", "#15803d"];
const WIDTHS = [2, 4, 8];

function draw(ctx: CanvasRenderingContext2D, strokes: Stroke[]) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#fffdf7";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#eadfc8";
  ctx.lineWidth = 1;
  for (let y = 25; y < H; y += 25) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (const s of strokes) {
    if (!s.points.length) continue;
    ctx.save();
    ctx.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.erase ? s.width * 3 : s.width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s.points[0]![0], s.points[0]![1]);
    for (const [x, y] of s.points.slice(1)) ctx.lineTo(x, y);
    if (s.points.length === 1) ctx.lineTo(s.points[0]![0] + 0.1, s.points[0]![1]);
    ctx.stroke();
    ctx.restore();
  }
}

/** Scratchpad side panel: drawing canvas (pen/eraser/colour/clear/undo) + text notes. Serialised as strokes + notes. */
export function Scratchpad({ value, onChange }: { value: ScratchpadData; onChange: (patch: Partial<ScratchpadData>) => void }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const strokesRef = React.useRef<Stroke[]>(value.strokes);
  const [tool, setTool] = React.useState<"pen" | "eraser">("pen");
  const [color, setColor] = React.useState(COLORS[0]!);
  const [width, setWidth] = React.useState(WIDTHS[1]!);
  const drawing = React.useRef(false);

  React.useEffect(() => {
    strokesRef.current = value.strokes;
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) draw(ctx, value.strokes);
  }, [value.strokes]);

  function pos(e: React.PointerEvent<HTMLCanvasElement>): [number, number] {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    strokesRef.current = [...strokesRef.current, { color, width, erase: tool === "eraser", points: [pos(e)] }];
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) draw(ctx, strokesRef.current);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const last = strokesRef.current[strokesRef.current.length - 1];
    if (!last) return;
    last.points.push(pos(e));
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) draw(ctx, strokesRef.current);
  }
  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    onChange({ strokes: strokesRef.current.slice(-800) });
  }

  return (
    <div className="ssu-card p-3">
      <Tabs defaultValue="draw">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-sm font-semibold">Scratchpad</div>
          <TabsList className="h-8">
            <TabsTrigger value="draw" className="h-7 px-2 text-xs">Draw</TabsTrigger>
            <TabsTrigger value="notes" className="h-7 px-2 text-xs">Notes</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="draw" className="mt-0">
          <div className="mb-2 flex flex-wrap items-center gap-1">
            <button type="button" aria-label="Pen" onClick={() => setTool("pen")} className={cn("rounded-md border p-1.5", tool === "pen" ? "bg-primary text-white" : "bg-card")}><PenLine className="h-4 w-4" /></button>
            <button type="button" aria-label="Eraser" onClick={() => setTool("eraser")} className={cn("rounded-md border p-1.5", tool === "eraser" ? "bg-primary text-white" : "bg-card")}><Eraser className="h-4 w-4" /></button>
            <span className="mx-1 h-5 w-px bg-border" />
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => { setColor(c); setTool("pen"); }} className={cn("h-6 w-6 rounded-full border-2", color === c && tool === "pen" ? "border-gold scale-110" : "border-transparent")} style={{ background: c }} />
            ))}
            <span className="mx-1 h-5 w-px bg-border" />
            {WIDTHS.map((w) => (
              <button key={w} type="button" aria-label={`Width ${w}`} onClick={() => setWidth(w)} className={cn("flex h-6 w-6 items-center justify-center rounded-md border", width === w ? "bg-muted" : "")}><span className="rounded-full bg-ink" style={{ width: w + 2, height: w + 2 }} /></button>
            ))}
            <span className="flex-1" />
            <button type="button" aria-label="Undo" onClick={() => onChange({ strokes: value.strokes.slice(0, -1) })} className="rounded-md border p-1.5 bg-card"><Undo2 className="h-4 w-4" /></button>
            <button type="button" aria-label="Clear" onClick={() => onChange({ strokes: [] })} className="rounded-md border p-1.5 bg-card text-destructive"><Trash2 className="h-4 w-4" /></button>
          </div>
          <canvas
            ref={canvasRef}
            width={W}
            height={H}
            className="aspect-[3/2] w-full touch-none rounded-lg border bg-[#fffdf7]"
            style={{ cursor: tool === "eraser" ? "cell" : "crosshair" }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerLeave={up}
            onPointerCancel={up}
            aria-label="Drawing scratchpad"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">Rough work only. Saved with your attempt; not graded.</p>
        </TabsContent>
        <TabsContent value="notes" className="mt-0">
          <Textarea value={value.notes} onChange={(e) => onChange({ notes: e.target.value.slice(0, 20000) })} placeholder="Jot down formulas, outlines, points to revisit…" className="min-h-[200px] bg-[#fffdf7] font-mono text-xs" aria-label="Notes scratchpad" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
