"use client";

import { useEffect, useRef, useState } from "react";
import type { Object3D, Vector3 } from "three";
import { cx } from "@/components/ui/cx";

/**
 * idle: breathes, blinks, glances around (and at the pointer on a computer).
 * watch: looks down at the field being typed in, following the text (`look`).
 * shy: password being typed: ducks down behind the card with its eyes shut.
 * fly: signed in: takes off and flies off the top of the screen, then calls `onGone`.
 */
export type DinoMood = "idle" | "watch" | "shy" | "fly";

export interface DinoCues {
  mood: DinoMood;
  /** Where to look, -1 (far left of the dino) … 1 (far right). Used while watching. */
  look: number;
  /** Goes up by one on every failed sign-in; each step shakes the head "no". */
  errors: number;
}

const MODEL = "/login/dragon.glb";
/** A frame rendered from the 3D view, so the swap from picture to 3D is seamless. */
const STILL = "/login/dragon-pose.webp";
/** Where the eyes end up while ducking, in canvas units (-1 bottom … 1 top). The card's top edge is ≈ -0.65. */
const DUCK_EYES_AT = -0.42;

/**
 * A little 3D dragon peeking over the login card.
 * The canvas sits behind the card, so only the head and plates show above its top edge.
 * Falls back to a still picture with reduced motion, without WebGL, or if the model fails.
 */
export function DinoMascot({ cues, onGone, className }: { cues: DinoCues; onGone?: () => void; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const live = useRef(cues);
  const gone = useRef(onGone);
  const leaving = useRef(false);
  const [ready, setReady] = useState(false);
  const [still, setStill] = useState(false);

  useEffect(() => {
    live.current = cues;
    gone.current = onGone;
  }, [cues, onGone]);

  // Signed in before the 3D is up (or there is no 3D): the picture flies off instead.
  useEffect(() => {
    if (cues.mood !== "fly" || (ready && !still)) return;
    leaving.current = true;
    const img = picture.current;
    if (!img || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gone.current?.();
      return;
    }
    const flight = img.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: "translate(45%, -150%) rotate(-12deg) scale(0.8)", opacity: 0 },
      ],
      { duration: 700, easing: "cubic-bezier(0.55, 0, 0.9, 0.6)", fill: "forwards" },
    );
    flight.onfinish = () => gone.current?.();
    return () => flight.cancel();
  }, [cues.mood, ready, still]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let stopped = false;
    let cleanup = () => {};

    (async () => {
      try {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) throw new Error("reduced motion");
        const THREE = await import("three");
        const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
        const gltf = await new GLTFLoader().loadAsync(MODEL);
        if (stopped || leaving.current) return;

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.domElement.className = "absolute";
        el.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
        scene.add(new THREE.HemisphereLight(0xfff4dc, 0x5a6b45, 2.1));
        const key = new THREE.DirectionalLight(0xffffff, 2.3);
        key.position.set(1.6, 3.2, 4);
        const rim = new THREE.DirectionalLight(0xffe2b8, 1.3);
        rim.position.set(-3, 2.5, -3);
        scene.add(key, rim);

        // Same set-up as the dino game: the rig starts standing, and the lids only show while closing.
        const root = gltf.scene;
        const rig = root.getObjectByName("DragonRig");
        rig?.position.set(0, 0, 0);
        rig?.quaternion.identity();
        root.traverse((o) => {
          if (o instanceof THREE.Mesh) o.frustumCulled = false;
        });
        scene.add(root);
        const lids: { o: Object3D; sz: number }[] = [];
        root.traverse((o) => {
          if (/Lid[LR]$/.test(o.name)) lids.push({ o, sz: typeof o.userData.sz === "number" ? o.userData.sz : o.scale.y });
        });
        const neck = root.getObjectByName("neck1");
        const head = root.getObjectByName("head");
        const hips = root.getObjectByName("hips");

        const mixer = new THREE.AnimationMixer(root);
        const act = (name: string) => {
          const c = gltf.animations.find((a) => a.name === name);
          return c ? mixer.clipAction(c) : null;
        };
        // Its own moves, made in Blender:
        // Take Off ends exactly on the first frame of the Fly loop.
        const idle = act("Idle");
        const takeOff = act("Take Off");
        const fly = act("Fly");
        idle?.play();
        if (takeOff) {
          takeOff.setLoop(THREE.LoopOnce, 1);
          takeOff.clampWhenFinished = true;
          takeOff.timeScale = 2;
          mixer.addEventListener("finished", (e) => {
            if (e.action === takeOff && fly) takeOff.crossFadeTo(fly.reset().play(), 0.2, false);
          });
        }

        // Face the camera (which looks down -Z) with a slight three-quarter turn, then frame the
        // head low in the picture so the plates rise behind it and the card hides the feet.
        const wp = (o: Object3D | undefined) => (o ? o.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3());
        mixer.update(0);
        root.updateMatrixWorld(true);
        const facing = wp(head).sub(wp(hips));
        root.rotation.y = -Math.atan2(facing.x, facing.z) + 0.38;
        const baseYaw = root.rotation.y;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const headPos = wp(head);
        const span = size.y * 1.3; // world height the canvas shows at the head
        const aim = new THREE.Vector3(headPos.x * 0.6 + box.getCenter(new THREE.Vector3()).x * 0.4, headPos.y + span * 0.1, headPos.z);
        const dist = span / (2 * Math.tan((camera.fov * Math.PI) / 360));
        camera.position.set(aim.x, aim.y + dist * 0.12, aim.z + dist);
        camera.lookAt(aim);
        camera.aspect = (el.clientWidth || 1) / (el.clientHeight || 1);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();

        // Shy: its arms are too short to cover its eyes, so it ducks down behind the card instead.
        // Work out how far to drop so the shut eyes sit just above the card's top edge.
        const eyeAt = lids.reduce((v, { o }) => v.add(wp(o)), new THREE.Vector3()).divideScalar(Math.max(1, lids.length));
        const duckBy = Math.max(0, (eyeAt.project(camera).y - DUCK_EYES_AT) * (span / 2));

        // The framing is set by the box, but the canvas reaches up to the top of the window and
        // across its full width, so the dragon can fly off without being cut at the box's edges.
        let shape = "";
        const fit = () => {
          const r = el.getBoundingClientRect();
          const w = r.width || 1;
          const h = r.height || 1;
          const left = -r.left;
          const top = -Math.max(0, r.top);
          const cw = document.documentElement.clientWidth || w;
          const ch = h - top;
          const next = [w, h, left, top, cw].join();
          if (next === shape) return;
          shape = next;
          const css = renderer.domElement.style;
          css.left = `${left}px`;
          css.top = `${top}px`;
          css.width = `${cw}px`;
          css.height = `${ch}px`;
          renderer.setSize(cw, ch, false);
          camera.aspect = w / h;
          camera.setViewOffset(w, h, left, top, cw, ch);
        };
        fit();
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        ro.observe(document.documentElement);
        window.addEventListener("scroll", fit, { passive: true });

        // On a computer the dino glances at the pointer while nothing is being typed.
        let pointer = 0;
        const onMove = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          pointer = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / 360));
        };
        window.addEventListener("pointermove", onMove);

        const up = new THREE.Vector3(0, 1, 0);
        const side = new THREE.Vector3();
        const axis = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const pq = new THREE.Quaternion();
        // Rotate a bone about a world axis, on top of what the animation set this frame.
        const turn = (bone: Object3D | undefined, worldAxis: Vector3, angle: number) => {
          if (!bone?.parent || angle === 0) return;
          bone.parent.getWorldQuaternion(pq).invert();
          axis.copy(worldAxis).applyQuaternion(pq).normalize();
          bone.quaternion.premultiply(q.setFromAxisAngle(axis, angle));
        };
        const probe = new THREE.Vector3();
        const reach = new THREE.Vector3();
        const camUp = new THREE.Vector3();
        const radius = size.length() * 0.55;
        // Has the whole dragon left the canvas (top, or either side)?
        const outOfSight = () => {
          hips?.getWorldPosition(probe);
          camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
          reach.copy(probe).addScaledVector(camUp, radius).project(camera);
          probe.project(camera);
          const r = Math.abs(reach.y - probe.y) * 1.1;
          return probe.y - r > 1 || probe.x - r > 1 || probe.x + r < -1;
        };

        const timer = new THREE.Timer();
        let yaw = 0;
        let pitch = 0;
        let lid = 0;
        let duck = 0;
        let blinkIn = 1.5;
        let blinkT = 9;
        let shakeT = 9;
        let seenErrors = live.current.errors;
        let flyAt = -1;
        let reported = false;
        let raf = 0;

        const frame = (now: number) => {
          raf = requestAnimationFrame(frame);
          timer.update(now);
          // Small steps keep the idle moves smooth after a pause; the flight keeps to the clock even
          // on a slow phone, so the app never waits on a dragon that is still on its way out.
          const raw = timer.getDelta();
          const dt = Math.min(raw, flyAt >= 0 ? 0.25 : 0.05);
          const t = timer.getElapsed();
          const c = live.current;
          if (c.errors !== seenErrors) {
            seenErrors = c.errors;
            shakeT = 0;
          }
          if (c.mood === "fly" && flyAt < 0) {
            flyAt = now;
            if (takeOff && idle) idle.crossFadeTo(takeOff.reset().play(), 0.2, false);
          }

          mixer.update(dt);

          let ty = Math.sin(t * 0.45) * 0.16 + pointer * 0.35;
          let tp = 0.06;
          if (c.mood === "watch") {
            ty = c.look * 0.55;
            tp = 0.3;
          } else if (c.mood === "shy") {
            ty = 0.12;
            tp = 0.04;
          } else if (c.mood === "fly") {
            ty = 0;
            tp = 0;
          }
          const ease = 1 - Math.exp(-dt * 6);
          yaw += (ty - yaw) * ease;
          pitch += (tp - pitch) * ease;
          let shake = 0;
          if (shakeT < 1.2) {
            shakeT += dt;
            shake = 0.45 * Math.sin(shakeT * 21) * Math.exp(-shakeT * 3.2);
          }
          side.set(1, 0, 0).applyQuaternion(camera.quaternion);
          turn(neck, up, (yaw + shake) * 0.4);
          turn(neck, side, pitch * 0.45);
          turn(head, up, (yaw + shake) * 0.6);
          turn(head, side, pitch * 0.55);

          // Shy: sink behind the card; showing the password (watch) brings it back up to peek.
          duck += ((c.mood === "shy" ? 1 : 0) - duck) * (1 - Math.exp(-dt * 7));
          root.position.set(0, -duckBy * duck, 0);

          // Signed in: turn toward the right while the wings open, then lift off faster and faster
          // up and away. The app opens as soon as it is out of sight.
          const flyT = flyAt < 0 ? -1 : (now - flyAt) / 1000;
          if (flyT >= 0) {
            const turnIn = Math.min(1, flyT / 0.7);
            root.rotation.y = baseYaw + 1.0 * turnIn * turnIn * (3 - 2 * turnIn);
            const e = Math.max(0, flyT - 0.3);
            const k = e * e * 1.6;
            root.position.x += span * 0.9 * k;
            root.position.y += span * 1.9 * k;
            root.position.z -= span * 0.25 * k;
          }

          // Blink every few seconds; keep the eyes shut while shy.
          blinkIn -= dt;
          blinkT += dt;
          if (blinkIn <= 0) {
            blinkT = 0;
            blinkIn = 2.5 + Math.random() * 3.5;
          }
          const blink = blinkT < 0.1 ? blinkT / 0.1 : blinkT < 0.17 ? 1 : Math.max(0, 1 - (blinkT - 0.17) / 0.16);
          const shut = c.mood === "shy";
          lid += ((shut ? 1 : 0) - lid) * (1 - Math.exp(-dt * 14));
          const k = shut ? lid : Math.max(lid, blink);
          for (const { o, sz } of lids) {
            o.scale.y = sz * k;
            o.visible = k > 0.08;
          }
          renderer.render(scene, camera);
          if (flyT > 0.4 && !reported && (flyT > 2.2 || outOfSight())) {
            reported = true;
            gone.current?.();
          }
        };
        raf = requestAnimationFrame(frame);
        setReady(true);

        cleanup = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          window.removeEventListener("scroll", fit);
          window.removeEventListener("pointermove", onMove);
          mixer.stopAllAction();
          root.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.dispose();
            for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
              for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
              m.dispose();
            }
          });
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch {
        if (!stopped) setStill(true);
      }
    })();

    return () => {
      stopped = true;
      cleanup();
    };
  }, []);

  return (
    <div ref={host} className={cx("pointer-events-none", className)} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed local still; next/image adds nothing here */}
      <img
        ref={picture}
        src={STILL}
        alt=""
        className={cx(
          "absolute inset-0 size-full object-contain transition-opacity duration-200",
          ready && !still ? "opacity-0" : "opacity-100",
        )}
      />
    </div>
  );
}
