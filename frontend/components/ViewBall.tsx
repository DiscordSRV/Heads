"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ISOMETRIC_PITCH } from "@/lib/api";
import { wrapYaw } from "./PlaygroundContext";

type Vec = [number, number, number];

interface Region {
  id: string;
  name: string;
  /** Where clicking the region puts the camera. */
  yaw: number;
  pitch: number;
  /** The patch of the sphere the region covers, in degrees. */
  yawRange: [number, number];
  pitchRange: [number, number];
  /** Shown on the ball for the six faces. */
  label?: string;
}

const RADIUS = 80;
const PADDING = 4;
const BAND = 22.5;
const STEPS = 8;
/** Pointer travel before a press becomes a drag instead of a click. */
const DRAG_THRESHOLD = 3;
/** Dragging across the whole ball turns it half way round. */
const DEGREES_PER_PIXEL = 180 / (2 * RADIUS);

const YAW_NAMES = ["Front", "Front-left", "Left", "Back-left", "Back", "Back-right", "Right", "Front-right"];

/**
 * The 26 views of a CAD view cube, as patches of a sphere: a ring of eight around the equator,
 * a ring of eight above and below, and a cap at each pole. Edge patches look straight along an edge
 * at 45°; corner patches look along the cube's diagonal, the isometric angle.
 */
const REGIONS: Region[] = [
  ...YAW_NAMES.flatMap((name, i): Region[] => {
    const yaw = i * 45;
    const yawRange: [number, number] = [yaw - BAND, yaw + BAND];
    const diagonal = i % 2 === 1;
    const raised = diagonal ? ISOMETRIC_PITCH : 45;
    return [
      { id: `${i}-level`, name, yaw, pitch: 0, yawRange, pitchRange: [-BAND, BAND], label: diagonal ? undefined : name },
      { id: `${i}-above`, name: `${name}, above`, yaw, pitch: raised, yawRange, pitchRange: [BAND, 90 - BAND] },
      { id: `${i}-below`, name: `${name}, below`, yaw, pitch: -raised, yawRange, pitchRange: [-90 + BAND, -BAND] },
    ];
  }),
  { id: "top", name: "Top", yaw: 0, pitch: 90, yawRange: [0, 360], pitchRange: [90 - BAND, 90], label: "Top" },
  { id: "bottom", name: "Bottom", yaw: 0, pitch: -90, yawRange: [0, 360], pitchRange: [-90, -90 + BAND], label: "Bottom" },
];

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Direction from the player to a camera at the given angles; +x is the player's left, +y up, +z their front. */
function direction(yaw: number, pitch: number): Vec {
  const cp = Math.cos(rad(pitch));
  return [Math.sin(rad(yaw)) * cp, Math.sin(rad(pitch)), Math.cos(rad(yaw)) * cp];
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Screen axes for a camera at the given angles. */
function view(yaw: number, pitch: number) {
  const forward = direction(yaw, pitch);
  const right: Vec = [Math.cos(rad(yaw)), 0, -Math.sin(rad(yaw))];
  // up = right × look, where look = -forward
  const up: Vec = [
    -(right[1] * forward[2] - right[2] * forward[1]),
    -(right[2] * forward[0] - right[0] * forward[2]),
    -(right[0] * forward[1] - right[1] * forward[0]),
  ];
  return { forward, right, up };
}

type View = ReturnType<typeof view>;

/** Projects a point of the unit sphere, flattening the hidden half onto the outline. */
function project(p: Vec, v: View): { x: number; y: number } {
  const depth = dot(p, v.forward);
  let x = dot(p, v.right);
  let y = dot(p, v.up);
  if (depth < 0) {
    const length = Math.hypot(x, y) || 1;
    x /= length;
    y /= length;
  }
  return { x: x * RADIUS, y: -y * RADIUS };
}

function outline(region: Region): Vec[] {
  const [y0, y1] = region.yawRange;
  const [p0, p1] = region.pitchRange;
  const points: Vec[] = [];
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  if (y1 - y0 >= 360) {
    const pitch = p0 === -90 ? p1 : p0;
    for (let i = 0; i < STEPS * 8; i++) points.push(direction((i / (STEPS * 8)) * 360, pitch));
    return points;
  }
  for (let i = 0; i < STEPS; i++) points.push(direction(lerp(y0, y1, i / STEPS), p0));
  for (let i = 0; i < STEPS; i++) points.push(direction(y1, lerp(p0, p1, i / STEPS)));
  for (let i = 0; i < STEPS; i++) points.push(direction(lerp(y1, y0, i / STEPS), p1));
  for (let i = 0; i < STEPS; i++) points.push(direction(y0, lerp(p1, p0, i / STEPS)));
  return points;
}

const OUTLINES = new Map(REGIONS.map((region) => [region.id, outline(region)]));

function sameAngle(a: number, b: number): boolean {
  return Math.abs(wrapYaw(a - b)) < 0.01;
}

/**
 * A ball showing the camera's view of the player, split into regions that each jump the camera to
 * the view from that direction. The ball turns with the camera, so the region facing you is the current view.
 */
export function ViewBall({ yaw, pitch, onChange }: { yaw: number; pitch: number; onChange: (yaw: number, pitch: number) => void }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  /** Set when a drag ends, so it isn't also taken as a click on the region under the pointer. */
  const dragged = useRef(false);
  const drag = useRef<{ pointer: number; x: number; y: number; yaw: number; pitch: number; moved: boolean } | null>(null);

  // Dragging turns the ball like a trackball: the surface follows the pointer, in whole degrees
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragged.current = false;
    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch, moved: false };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      // Capturing only now keeps plain clicks on the region they started on
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      setHovered(null);
    }
    const nextYaw = wrapYaw(Math.round(d.yaw - dx * DEGREES_PER_PIXEL));
    const nextPitch = Math.min(90, Math.max(-90, Math.round(d.pitch + dy * DEGREES_PER_PIXEL)));
    if (nextYaw !== yaw || nextPitch !== pitch) onChange(nextYaw, nextPitch);
  };
  const onPointerEnd = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current?.pointer !== e.pointerId) return;
    dragged.current = drag.current.moved;
    drag.current = null;
    setDragging(false);
  };
  const v = view(yaw, pitch);
  const size = 2 * (RADIUS + PADDING);

  const isCurrent = (region: Region) =>
    Math.abs(region.pitch - pitch) < 0.01 && (Math.abs(region.pitch) === 90 || sameAngle(region.yaw, yaw));

  return (
    <svg
      className={dragging ? "view-ball dragging" : "view-ball"}
      viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
      width={size}
      height={size}
      role="group"
      aria-label="Camera direction"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <defs>
        <radialGradient id="view-ball-shine" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.14} />
          <stop offset="60%" stopColor="#fff" stopOpacity={0} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.35} />
        </radialGradient>
      </defs>
      <circle r={RADIUS} className="view-ball-base" />
      {REGIONS.map((region) => {
        const points = OUTLINES.get(region.id)!;
        if (!points.some((p) => dot(p, v.forward) > 0.02)) return null;
        const d = points.map((p, i) => {
          const { x, y } = project(p, v);
          return `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
        });
        const facing = Math.max(0, dot(direction(region.yaw, region.pitch), v.forward));
        const current = isCurrent(region);
        const go = () => {
          if (!dragged.current) onChange(wrapYaw(region.yaw), region.pitch);
        };
        return (
          <path
            key={region.id}
            d={`${d.join("")}Z`}
            className={["view-ball-region", current && "current", hovered === region.id && "hovered"].filter(Boolean).join(" ")}
            style={{ "--facing": facing } as CSSProperties}
            role="button"
            tabIndex={0}
            aria-label={region.name}
            aria-pressed={current}
            onClick={go}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onChange(wrapYaw(region.yaw), region.pitch);
              }
            }}
            onPointerEnter={() => !dragging && setHovered(region.id)}
            onPointerLeave={() => setHovered((h) => (h === region.id ? null : h))}
          >
            <title>{`${region.name} (yaw ${Math.round(wrapYaw(region.yaw) * 100) / 100}°, pitch ${Math.round(region.pitch * 100) / 100}°)`}</title>
          </path>
        );
      })}
      <circle r={RADIUS} fill="url(#view-ball-shine)" pointerEvents="none" />
      {REGIONS.map((region) => {
        if (!region.label) return null;
        const p = direction(region.yaw, region.pitch);
        const facing = dot(p, v.forward);
        if (facing < 0.35) return null;
        const { x, y } = project(p, v);
        return (
          <text key={region.id} x={x} y={y} className="view-ball-label" style={{ opacity: Math.min(1, (facing - 0.35) * 2.5) }}>
            {region.label}
          </text>
        );
      })}
    </svg>
  );
}
