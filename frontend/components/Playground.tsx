"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  DEFAULT_OPTIONS,
  EXAMPLE_TARGET,
  MAX_SIZE,
  defaultAngles,
  defaultSize,
  effectiveHelmet,
  helmetOptions,
  imageUrl,
  publicUrl,
  renderParts,
  renderPath,
  supportsAngles,
  targetOfPath,
  textureSize,
  type Family,
  type Helmet,
  type Projection,
  type RenderOptions,
  type Side,
} from "@/lib/api";
import { useDebounced, useOrigin } from "@/lib/hooks";
import { ROUTE_FAMILIES, type RouteFamily } from "@/lib/routes";
import { classifyTarget, describeTarget } from "@/lib/target";
import { CopyButton } from "./CopyButton";
import { Field, Segmented, Slider, Toggle } from "./Controls";
import { PLAYGROUND_ID, usePlayground, wrapYaw } from "./PlaygroundContext";
import { ViewBall } from "./ViewBall";

/** Flat renders, then 3D renders, then the rest. */
const FAMILIES: Family[] = ["head", "bust", "body", "skull", "player", "chibi", "mini", "texture"];

const FAMILY_INFO = Object.fromEntries(ROUTE_FAMILIES.map((f) => [f.id, f])) as Record<Family, RouteFamily>;

const HELMETS: Record<Helmet, { label: string; hint: string }> = {
  none: { label: "None", hint: "Just the base skin layer." },
  overlay: { label: "Overlay", hint: "The helmet layer drawn flat over the head." },
  helm: { label: "Helm", hint: "The helmet layer scaled up around the head, like in-game." },
};

const SIDES: { value: Side; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];

const PROJECTIONS: { value: Projection; label: string }[] = [
  { value: "oblique", label: "Oblique" },
  { value: "isometric", label: "Isometric" },
];

/** Usernames of notable Minecraft YouTubers, checked against Mojang; the playground shows a random few. */
const CREATORS = [
  "Technoblade",
  "Ph1LzA",
  "WilburSoot",
  "Ranboo",
  "Quackity",
  "Skeppy",
  "BadBoyHalo",
  "KarlJacobs",
  "Fundy",
  "jschlatt",
  "fruitberries",
  "CaptainPuffy",
  "Punz",
  "Purpled",
  "awesamdude",
  "Antfrost",
  "Nihachu",
  "Eret",
  "HBomb94",
  "Grian",
  "MumboJumbo",
  "xisumavoid",
  "EthosLab",
  "GoodTimeWithScar",
  "iskall85",
  "BdoubleO100",
  "TangoTek",
  "ImpulseSV",
  "Keralis",
  "Rendog",
  "Welsknight",
  "Zedaph",
  "JoeHills",
  "VintageBeef",
  "Docm77",
  "cubfan135",
  "falsesymmetry",
  "ZombieCleo",
  "Stressmonster101",
  "PearlescentMoon",
  "GeminiTay",
  "hypnotizd",
  "xBCrafted",
  "Jevin",
  "Xephos",
  "Honeydew",
  "Lalna",
  "Sjin",
  "Sips_",
  "Rythian",
  "hannahxxrose",
  "BebopVox",
  "Nilesy",
  "Strippin",
  "Pedguin",
  "InTheLittleWood",
  "Smallishbeans",
  "Smajor1995",
  "SolidarityGaming",
  "Pixlriffs",
  "ilmango",
  "SethBling",
  "CaptainSparklez",
  "AntVenom",
  "LDShadowLady",
  "shubble",
  "Aphmau",
  "Thinknoodles",
  "popularmmos",
  "SSundee",
  "JeromeASF",
  "BajanCanadian",
  "Huahwi",
  "kenadian",
  "deadlox",
  "stampylonghead",
  "IballisticSquid",
  "Vikkstar123",
  "Lachlan",
  "Woofless",
  "PrestonPlayz",
  "paulsoaresjr",
  "CavemanFilms",
  "Graser10",
  "Mithzan",
  "Biffa2001",
  "Syndicate",
  "Bashur",
];

const CREATOR_COUNT = 12;

/** A random pick of creators, chosen after mounting since the page is prerendered; null until then. */
function useRandomCreators(): string[] | null {
  const [creators, setCreators] = useState<string[] | null>(null);
  useEffect(() => {
    const pool = [...CREATORS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setCreators(pool.slice(0, CREATOR_COUNT));
  }, []);
  return creators;
}

type Background = "dark" | "light" | "checker";
/** Padding around the image in fit mode; matches .preview-fit img. */
const FIT_PADDING = 32;
type Fit = "fit" | "actual";

const SPIN_STEP = 10;
/** Minimum time per spin frame, so frames from the browser cache don't spin at render speed. */
const SPIN_FRAME_MS = 50;

export function Playground() {
  const { target, setTarget, options, setOptions, exampleTarget, setExampleTarget } = usePlayground();
  const origin = useOrigin();
  const creators = useRandomCreators();
  const [background, setBackground] = useState<Background>("checker");
  const [fit, setFit] = useState<Fit>("actual");
  const [spinning, setSpinning] = useState(false);

  const set = (patch: Partial<RenderOptions>) => setOptions((o) => ({ ...o, ...patch }));

  const trimmed = target.trim();
  const kind = classifyTarget(trimmed);
  /** Types whose side can be picked. */
  const sided = supportsAngles(options.family);
  /** The oblique skull is a fixed projection; angles would turn it into the isometric one. */
  const angled = sided && !(options.family === "skull" && options.projection === "oblique");
  const helmets = helmetOptions(options.family);
  const helmet = effectiveHelmet(options);
  const angles = defaultAngles(options);
  const yaw = options.yaw ?? angles.yaw;
  const pitch = options.pitch ?? angles.pitch;
  const size = options.size ?? defaultSize(options.family);

  const parts = renderParts(trimmed || EXAMPLE_TARGET, angled ? options : { ...options, yaw: null, pitch: null });
  const path = parts.target + parts.route + parts.size + parts.query;
  const url = publicUrl(path, origin);
  const spinFast = spinning && angled;
  const debouncedPath = useDebounced(trimmed ? path : "", spinFast ? 0 : 200);

  // Stop spinning when switching to a type without camera angles
  useEffect(() => {
    if (!angled) setSpinning(false);
  }, [angled]);

  const spinTimer = useRef<number | undefined>(undefined);
  const lastSpinStep = useRef(0);
  useEffect(() => {
    if (spinFast) return () => clearTimeout(spinTimer.current);
  }, [spinFast]);

  const spinStep = () => {
    lastSpinStep.current = performance.now();
    setOptions((o) => ({ ...o, yaw: wrapYaw((o.yaw ?? defaultAngles(o).yaw) + SPIN_STEP) }));
  };
  // Each step waits for the previous frame to load, so spinning never queues up requests
  const onLoaded = (loadedPath: string) => {
    // A target that renders is valid, so the examples elsewhere on the page switch to it
    setExampleTarget(targetOfPath(loadedPath));
    if (spinFast) {
      const wait = Math.max(0, SPIN_FRAME_MS - (performance.now() - lastSpinStep.current));
      spinTimer.current = window.setTimeout(spinStep, wait);
    }
  };

  // Picking a side returns yaw to that side's default, so it shows as unpicked while yaw is custom
  const sidePicker = (
    <Segmented
      label="Side"
      value={angled && options.yaw !== null ? null : options.side}
      options={SIDES}
      onChange={(side) => {
        setSpinning(false);
        set({ side, yaw: null });
      }}
    />
  );

  return (
    <section id={PLAYGROUND_ID} className="section section-playground">
      <div className="section-heading">
        <h2>Try it yourself</h2>
        <p>Pick a player and play with every render type and parameter. The URL updates as you go.</p>
      </div>

      <div className="playground">
        <div className="panel playground-controls">
          <Field label="Target" hint={describeTarget(kind)}>
            <input
              className="text-input"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Username, UUID or texture ID"
              spellCheck={false}
              autoComplete="off"
            />
            <div className="picker picker-players" role="radiogroup" aria-label="Example players">
              {creators
                ? creators.map((creator) => (
                    <button
                      key={creator}
                      type="button"
                      role="radio"
                      aria-checked={creator.toLowerCase() === trimmed.toLowerCase()}
                      className={creator.toLowerCase() === trimmed.toLowerCase() ? "active" : undefined}
                      title={creator}
                      onClick={() => setTarget(creator)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageUrl(renderPath(creator, { ...DEFAULT_OPTIONS, family: "player", size: 64 }))} alt="" loading="lazy" />
                      <span>{creator}</span>
                    </button>
                  ))
                : Array.from({ length: CREATOR_COUNT }, (_, i) => <span key={i} className="picker-placeholder" aria-hidden />)}
            </div>
          </Field>

          <Field label="Type" hint={FAMILY_INFO[options.family].description}>
            <div className="picker" role="radiogroup" aria-label="Type">
              {FAMILIES.map((family) => (
                <button
                  key={family}
                  type="button"
                  role="radio"
                  aria-checked={family === options.family}
                  className={family === options.family ? "active" : undefined}
                  onClick={() => set({ family })}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imageUrl(renderPath(exampleTarget, { ...DEFAULT_OPTIONS, family, size: 64 }))} alt="" loading="lazy" />
                  {FAMILY_INFO[family].title}
                </button>
              ))}
            </div>
          </Field>

          {helmets.length > 0 && (
            <Field label="Helmet layer" hint={HELMETS[helmet].hint}>
              <Segmented
                label="Helmet layer"
                value={helmet}
                options={helmets.map((value) => ({ value, label: HELMETS[value].label }))}
                onChange={(helmet) => set({ helmet })}
              />
            </Field>
          )}

          <Slider
            label="Size"
            value={size}
            min={8}
            max={MAX_SIZE}
            unit="px"
            isDefault={options.size === null}
            onChange={(v) => set({ size: Math.round(v) })}
            onReset={() => set({ size: null })}
            hint={
              options.family === "texture"
                ? `Textures are scaled by whole multiples of 64, so this renders at ${textureSize(size)} px.`
                : "Width of the image."
            }
          />

        </div>

        <div className="panel playground-controls">
          <div className="field-header">
            <span className="field-label">View</span>
            {angled && (
              <Toggle
                checked={spinning}
                onChange={(spin) => {
                  setSpinning(spin);
                  if (spin) spinStep();
                }}
                label="Spin"
              />
            )}
          </div>
          {sided ? (
            <>
              {options.family === "skull" && (
                <Field
                  label="Projection"
                  hint={
                    options.projection === "oblique"
                      ? "The front is drawn flat with the top and side receding diagonally. It's a fixed projection, so it has no camera angles."
                      : "The top, front and side are drawn as identical rhombi."
                  }
                >
                  <Segmented
                    label="Projection"
                    value={options.projection}
                    options={PROJECTIONS}
                    onChange={(projection) => set({ projection })}
                  />
                </Field>
              )}
              {angled ? (
                <>
                  <ViewBall
                    yaw={yaw}
                    pitch={pitch}
                    onChange={(yaw, pitch) => {
                      setSpinning(false);
                      set({ yaw, pitch });
                    }}
                  />
                  <Slider
                    label="Yaw"
                    value={yaw}
                    min={-180}
                    max={180}
                    unit="°"
                    isDefault={options.yaw === null}
                    onChange={(v) => set({ yaw: v })}
                    onReset={() => set({ yaw: null })}
                    resetControl={sidePicker}
                    hint={`Left and Right are the default angles, ${defaultAngles({ family: options.family, side: "left" }).yaw}° and ${defaultAngles({ family: options.family, side: "right" }).yaw}°.`}
                  />
                  <Slider
                    label="Pitch"
                    value={pitch}
                    min={-90}
                    max={90}
                    step={0.5}
                    unit="°"
                    isDefault={options.pitch === null}
                    onChange={(v) => set({ pitch: v })}
                    onReset={() => set({ pitch: null })}
                  />
                </>
              ) : (
                <Field label="Side" hint="Which of the player's sides the skull shows.">
                  {sidePicker}
                </Field>
              )}
            </>
          ) : (
            <p className="field-hint">
              {FAMILY_INFO[options.family].title} renders have a fixed view. Skull, Player and Chibi can be rendered from any angle.
            </p>
          )}
          <button
            type="button"
            className="button button-ghost playground-reset"
            onClick={() => {
              setSpinning(false);
              setOptions({ ...DEFAULT_OPTIONS, family: options.family });
            }}
          >
            Reset parameters
          </button>
        </div>

        <div className="playground-output">
          <div className="panel preview-panel">
            <div className="preview-toolbar">
              <Segmented
                label="Background"
                value={background}
                options={[
                  { value: "checker", label: "Checker" },
                  { value: "dark", label: "Dark" },
                  { value: "light", label: "Light" },
                ]}
                onChange={setBackground}
              />
              <Segmented
                label="Zoom"
                value={fit}
                options={[
                  { value: "fit", label: "Fit" },
                  { value: "actual", label: "1:1" },
                ]}
                onChange={setFit}
              />
            </div>
            <Preview path={debouncedPath} background={background} fit={fit} onLoaded={onLoaded} onError={() => setSpinning(false)} />
          </div>

          <div className="panel url-panel">
            <div className="field-header">
              <span className="field-label">URL</span>
              <span className="url-actions">
                <CopyButton text={url} />
                <a className="button button-small" href={url} target="_blank" rel="noreferrer">
                  Open
                </a>
              </span>
            </div>
            <code className="url">
              <span className="url-origin">{url.slice(0, url.length - path.length)}</span>
              <span className="url-target">{parts.target}</span>
              <span className="url-route">{parts.route}</span>
              <span className="url-size">{parts.size}</span>
              <span className="url-query">{parts.query}</span>
            </code>
            <div className="snippets">
              <CopyButton label="Copy Markdown" text={`![${trimmed}](${url})`} />
              <CopyButton label="Copy HTML" text={`<img src="${url}" alt="${trimmed}">`} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded" }
  | { status: "error"; message: string };

/**
 * Shows the render at `path`, keeping the previous image on screen until the next one has loaded
 * so that dragging sliders doesn't flicker.
 */
function Preview({
  path,
  background,
  fit,
  onLoaded,
  onError,
}: {
  path: string;
  background: Background;
  fit: Fit;
  onLoaded: (path: string) => void;
  onError: () => void;
}) {
  const [shown, setShown] = useState<{ src: string; width: number; height: number } | null>(null);
  const [state, setState] = useState<PreviewState>({ status: "idle" });
  const loaded = useEffectEvent(onLoaded);
  const failed = useEffectEvent(onError);
  const box = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setBoxSize(entry.contentRect));
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  // Enlarged renders keep sharp pixels, but shrinking them that way would reintroduce stairstepped edges
  const displayScale =
    shown && boxSize && fit === "fit"
      ? Math.min((boxSize.width - 2 * FIT_PADDING) / shown.width, (boxSize.height - 2 * FIT_PADDING) / shown.height)
      : 1;

  useEffect(() => {
    if (!path) {
      setShown(null);
      setState({ status: "idle" });
      return;
    }
    const src = imageUrl(path);
    const image = new Image();
    const abort = new AbortController();
    setState({ status: "loading" });
    image.onload = () => {
      setShown({ src, width: image.naturalWidth, height: image.naturalHeight });
      setState({ status: "loaded" });
      loaded(path);
    };
    image.onerror = async () => {
      // Images don't expose why they failed, so ask again for the error message (only readable same-origin)
      let message = "The render couldn't be loaded.";
      try {
        const response = await fetch(src, { signal: abort.signal });
        if (!response.ok) message = `${response.status} ${(await response.text()).slice(0, 200) || response.statusText}`;
      } catch {
        if (abort.signal.aborted) return;
      }
      setState({ status: "error", message });
      failed();
    };
    image.src = src;
    return () => {
      abort.abort();
      image.onload = null;
      image.onerror = null;
    };
  }, [path]);

  return (
    <div ref={box} className={`preview preview-${background} preview-${fit}`}>
      {shown && state.status !== "error" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={shown.src}
          alt="Render preview"
          width={shown.width}
          height={shown.height}
          style={{ imageRendering: displayScale >= 1 ? "pixelated" : "auto" }}
        />
      )}
      {state.status === "idle" && <p className="preview-message">Enter a target to render.</p>}
      {state.status === "error" && <p className="preview-message preview-error">{state.message}</p>}
      {state.status === "loading" && <span className="spinner" aria-label="Loading" />}
      {shown && state.status !== "error" && (
        <span className="preview-dimensions">
          {shown.width} × {shown.height} px
        </span>
      )}
    </div>
  );
}
