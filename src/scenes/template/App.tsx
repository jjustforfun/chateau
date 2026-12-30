import { useEffect, useRef, useState } from "react";
import { Engine } from "../../engine/Engine";
import { observeScroll } from "../../engine/ScrollController";
import { lake, type Place } from "./Scene";
import { chapters, panelShift } from "./camera";
import { shelter, stops } from "./content";

type Status = "loading" | "ready" | "reading";
const number = (n: number) => String(n).padStart(2, "0");

function Compass() {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M16.5 7.5 14 14l-6.5 2.5L10 10Z" /><path d="m10 10 4 4" />
  </svg>;
}

function Brand() {
  return <span className="brand">
    <svg viewBox="0 0 44 32" width="43" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 25 16 4l8 13 6-9 12 17H2Zm7 5h26M10 14l6 2 4-5m-1 14 5-8" />
      <circle cx="36" cy="4" r="3" fill="currentColor" stroke="none" />
    </svg>
    Carnets d’altitude
  </span>;
}

function Reading() {
  return <main className="reading">
    <Brand />
    <p className="eyebrow">Visite sans 3D</p>
    {stops.map(({ id, title, text, hour }, i) => <section key={id} id={id}>
      <small>{number(i + 1)} &nbsp; / &nbsp; {Math.floor(hour)} h {hour % 1 ? "30" : "00"}</small>
      {i === 0 ? <h1>{title}</h1> : <h2>{title}</h2>}
      <p>{text}</p>
      {id === "refuge" && <details><summary>{shelter.title}</summary><p>{shelter.text}</p></details>}
    </section>)}
    <a href="?leger=0">Essayer la visite en 3D</a>
  </main>;
}

export default function App() {
  const [status, setStatus] = useState<Status>(() => new URLSearchParams(location.search).get("leger") === "1" ? "reading" : "loading");
  const reading = status === "reading";
  const [step, setStep] = useState(0);
  const [free, setFree] = useState(false);
  const engine = useRef<Engine<Place> | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pin = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const current = stops[step];

  useEffect(() => {
    if (reading) return;
    const cancel = new AbortController();
    let stop: (() => void) | undefined;
    let world: Engine<Place> | undefined;
    const start = async () => {
      try {
        world = new Engine(canvas.current!, lake);
        const view = world;
        await view.initialize(cancel.signal);
        cancel.signal.throwIfAborted();
        engine.current = view;
        view.onContext = lost => { if (lost) setStatus("reading"); };
        view.onPick = () => dialog.current?.showModal();
        view.onPins = pins => {
          const button = pin.current, target = pins[0];
          if (!button) return;
          button.hidden = !target?.visible || target.y < 86;
          if (!button.hidden) button.style.transform = `translate(${target.x}px, ${target.y}px) translate(-50%, -50%)`;
        };
        let last = -1;
        view.onFrame = (hours, u) => {
          const index = Math.min(stops.length - 1, Math.round(u));
          if (index !== last) setStep(last = index);
          const minutes = Math.round(hours * 60);
          const value = `${number(Math.floor(minutes / 60))}:${number(minutes % 60)}`;
          if (clock.current && clock.current.textContent !== value) clock.current.textContent = value;
        };
        stop = observeScroll(chapters, (_, u) => view.setScroll(u));
        view.setShift(...panelShift(innerWidth, innerHeight, false));
        view.snap();
        view.start();
        setStatus("ready");
      } catch (error) {
        if (cancel.signal.aborted) return;
        console.warn("Visite 3D indisponible", error);
        setStatus("reading");
      }
    };
    const request = requestAnimationFrame(start);
    return () => {
      cancelAnimationFrame(request);
      cancel.abort();
      stop?.();
      world?.dispose();
      engine.current = null;
    };
  }, [reading]);

  useEffect(() => {
    const world = engine.current;
    if (!world || status !== "ready") return;
    const shift = () => world.setShift(...panelShift(innerWidth, innerHeight, free));
    shift();
    world.setExplore(free);
    if (free) document.documentElement.style.overflow = "hidden";
    const key = (event: KeyboardEvent) => {
      if (dialog.current?.open || !free) return;
      if (event.key === "Escape") {
        setFree(false);
        toggle.current?.focus({ preventScroll: true });
      } else if (event.key === "ArrowLeft") world.nudge(-0.12, 1);
      else if (event.key === "ArrowRight") world.nudge(0.12, 1);
      else if (event.key === "ArrowUp") world.nudge(0, 0.9);
      else if (event.key === "ArrowDown") world.nudge(0, 1.1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("resize", shift);
    return () => {
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", shift);
    };
  }, [free, status]);

  if (reading) return <Reading />;
  const go = (i: number) => {
    document.getElementById(stops[i].id)?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };
  return <main className={free ? "tour free" : "tour"}>
    <canvas ref={canvas} aria-label="Vue en trois dimensions du lac et du refuge" />
    <div className="shade" />
    <div className="track" aria-hidden="true">
      {stops.map(({ id }) => <div id={id} key={id}><div /></div>)}
    </div>
    <header>
      <Brand />
      <a href="?leger=1">Sans 3D</a>
      <button className="pill" ref={toggle} disabled={status !== "ready"} onClick={() => setFree(!free)}>
        <Compass />{free ? "Retour au récit" : "Explorer en 3D"}
      </button>
    </header>
    <button className="pin" hidden ref={pin} aria-label="Ouvrir la fiche du refuge" onClick={() => dialog.current?.showModal()}>+</button>
    {!free && <article aria-live="polite">
      <div className="eyebrow"><span /> Étape {number(step + 1)} &nbsp; / &nbsp; {number(stops.length)}</div>
      <h1>{current.title}</h1>
      <p>{current.text}</p>
      <button className="next" onClick={() => go((step + 1) % stops.length)}>
        {step === 0 ? "Suivre le sentier" : step === stops.length - 1 ? "Revenir au lac" : "Vers le ponton"}
        <span aria-hidden="true">{step === stops.length - 1 ? "↑" : "↓"}</span>
      </button>
    </article>}
    <footer>
      {free ? <div className="tools">
        <button onClick={() => engine.current?.resetView()}>Recentrer</button>
        <button onClick={() => engine.current?.focus("refuge")}>Viser le refuge</button>
        <span>Glissez pour tourner · Molette, pincement ou flèches pour naviguer · Échap pour revenir</span>
      </div> : <nav aria-label="Étapes de la visite">
        {stops.map(({ id, label }, i) => <button key={id} aria-current={step === i ? "step" : undefined} onClick={() => go(i)}>
          <span>{number(i + 1)}</span> {label}
        </button>)}
      </nav>}
      <div className="time"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>
      </svg><span ref={clock}>{status === "loading" ? "Chargement…" : ""}</span></div>
    </footer>
    <dialog ref={dialog} aria-labelledby="info-title">
      <div className="eyebrow">Le refuge</div>
      <h2 id="info-title">{shelter.title}</h2>
      <p>{shelter.text}</p>
      <form method="dialog"><button className="pill">Fermer</button></form>
    </dialog>
  </main>;
}
