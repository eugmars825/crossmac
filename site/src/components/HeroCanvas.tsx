import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import Ola from "ola";
import { PauseIcon, PlayIcon } from "./Icons";

interface HeroCanvasProps {
  theme: "dark" | "light";
  activeRouteKind: "native" | "flagged";
}

export function HeroCanvas({ theme, activeRouteKind }: HeroCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [webglFailed, setWebglFailed] = useState(false);

  const pausedRef = useRef(paused);
  const themeRef = useRef(theme);
  const routeKindRef = useRef(activeRouteKind);
  pausedRef.current = paused;
  themeRef.current = theme;
  routeKindRef.current = activeRouteKind;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const width = container.clientWidth || 480;
    const height = container.clientHeight || 380;
    renderer.setSize(width, height, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(0, 2.2, 8.8);
    camera.lookAt(0, 0, 0);

    const ambient = new THREE.AmbientLight(0xffffff, theme === "dark" ? 0.65 : 0.9);
    const key = new THREE.DirectionalLight(0x93c5fd, 1.35);
    key.position.set(5, 7, 6);
    const rim = new THREE.DirectionalLight(0x2563eb, 0.85);
    rim.position.set(-6, -2, 3);
    scene.add(ambient, key, rim);

    const rig = new THREE.Group();
    scene.add(rig);

    // Translucent .dmg source capsule
    const dmgGroup = new THREE.Group();
    dmgGroup.name = "dmgCapsule";
    dmgGroup.position.set(-2.35, 0.25, 0);
    const dmgShellMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      metalness: 0.25,
      roughness: 0.28,
      transparent: true,
      opacity: 0.42,
    });
    const dmgCoreMat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      metalness: 0.45,
      roughness: 0.3,
    });
    const dmgOuter = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.75, 0.52), dmgShellMat);
    const dmgInner = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.12, 0.26), dmgCoreMat);
    const dmgEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.48, 1.78, 0.54)),
      new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.65 })
    );
    dmgGroup.add(dmgOuter, dmgInner, dmgEdges);
    rig.add(dmgGroup);

    // Windows Bottle target frame (right upper)
    const bottleGroup = new THREE.Group();
    bottleGroup.name = "bottleTarget";
    bottleGroup.position.set(2.35, 0.55, 0);
    const bottleMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      metalness: 0.3,
      roughness: 0.32,
      transparent: true,
      opacity: 0.28,
    });
    const bottleBody = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.25, 0.62), bottleMat);
    const bottleFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.74, 1.28, 0.64)),
      new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85 })
    );
    const bottleBar = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.2, 0.63),
      new THREE.MeshStandardMaterial({ color: 0x1e40af, metalness: 0.3, roughness: 0.4 })
    );
    bottleBar.position.set(0, 0.54, 0);
    bottleGroup.add(bottleBody, bottleFrame, bottleBar);
    rig.add(bottleGroup);

    // Flagged Mach-O lane (right lower)
    const flaggedGroup = new THREE.Group();
    flaggedGroup.name = "flaggedLane";
    flaggedGroup.position.set(2.35, -1.05, 0.15);
    const flaggedMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.35,
      roughness: 0.35,
      transparent: true,
      opacity: 0.36,
    });
    const flaggedBox = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.5), flaggedMat);
    const flaggedEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.53, 0.68, 0.52)),
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
    );
    flaggedGroup.add(flaggedBox, flaggedEdges);
    rig.add(flaggedGroup);

    // Conduit guide rails
    const nativeCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-1.6, 0.3, 0),
      new THREE.Vector3(0.0, 0.95, 0.35),
      new THREE.Vector3(1.5, 0.55, 0)
    );
    const flaggedCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-1.6, -0.1, 0),
      new THREE.Vector3(0.0, -0.55, 0.3),
      new THREE.Vector3(1.6, -1.05, 0.15)
    );
    const railMatNative = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.55 });
    const railMatFlag = new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.5 });
    rig.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(nativeCurve.getPoints(32)), railMatNative),
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(flaggedCurve.getPoints(32)), railMatFlag)
    );

    // Animated packets routed along curves via AnimationMixer
    const packetNative = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.32, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.4, roughness: 0.25 })
    );
    packetNative.name = "packetNative";
    const packetNative2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x34d399, metalness: 0.35, roughness: 0.28 })
    );
    packetNative2.name = "packetNative2";
    const packetFlag = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.45, roughness: 0.3 })
    );
    packetFlag.name = "packetFlag";
    rig.add(packetNative, packetNative2, packetFlag);

    // Build KeyframeTracks
    const makeCurveTrack = (name: string, curve: THREE.QuadraticBezierCurve3, count: number, offset = 0) => {
      const times: number[] = [];
      const positions: number[] = [];
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const p = curve.getPoint((u + offset) % 1);
        times.push(u * 4);
        positions.push(p.x, p.y, p.z);
      }
      const track = new THREE.VectorKeyframeTrack(name, times, positions);
      track.setInterpolation(THREE.InterpolateSmooth);
      return track;
    };

    const p1Track = makeCurveTrack("packetNative.position", nativeCurve, 16, 0);
    const p2Track = makeCurveTrack("packetNative2.position", nativeCurve, 16, 0.5);
    const pfTrack = makeCurveTrack("packetFlag.position", flaggedCurve, 16, 0.2);

    const dmgPosTrack = new THREE.VectorKeyframeTrack(
      "dmgCapsule.position",
      [0, 2, 4],
      [-2.35, 0.25, 0, -2.35, 0.48, 0, -2.35, 0.25, 0]
    );
    dmgPosTrack.setInterpolation(THREE.InterpolateSmooth);

    const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, -0.25, 0));
    const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.06, 0.25, 0.04));
    const dmgRotTrack = new THREE.QuaternionKeyframeTrack(
      "dmgCapsule.quaternion",
      [0, 2, 4],
      [qA.x, qA.y, qA.z, qA.w, qB.x, qB.y, qB.z, qB.w, qA.x, qA.y, qA.z, qA.w]
    );

    const clip = new THREE.AnimationClip("crossmac-route", 4, [
      p1Track,
      p2Track,
      pfTrack,
      dmgPosTrack,
      dmgRotTrack,
    ]);

    const mixer = new THREE.AnimationMixer(rig);
    const action = mixer.clipAction(clip);
    action.play();
    mixer.update(0.6);

    const pointer = Ola({ x: 0, y: 0 }, 240);
    const handlePointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      pointer.x = Math.max(-1, Math.min(1, nx));
      pointer.y = Math.max(-1, Math.min(1, ny));
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    let inView = true;
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const clock = new THREE.Clock();

    const applyDynamicVisuals = () => {
      const isDark = themeRef.current === "dark";
      ambient.intensity = isDark ? 0.65 : 1.05;
      bottleMat.opacity = routeKindRef.current === "native" ? (isDark ? 0.34 : 0.42) : 0.14;
      flaggedMat.opacity = routeKindRef.current === "flagged" ? (isDark ? 0.56 : 0.65) : 0.22;
      railMatNative.opacity = routeKindRef.current === "native" ? 0.9 : 0.28;
      railMatFlag.opacity = routeKindRef.current === "flagged" ? 0.95 : 0.3;
    };

    const renderFrame = () => {
      const delta = Math.min(clock.getDelta(), 0.05);
      applyDynamicVisuals();
      if (!pausedRef.current && inView && !document.hidden) {
        mixer.update(delta);
        rig.rotation.y = pointer.x * 0.18;
        rig.rotation.x = pointer.y * -0.1;
      }
      renderer.render(scene, camera);
    };

    // Draw initial crisp frame immediately
    applyDynamicVisuals();
    renderer.render(scene, camera);

    const startLoop = () => {
      if (document.hidden) {
        renderer.setAnimationLoop(null);
      } else {
        renderer.setAnimationLoop(renderFrame);
      }
    };
    startLoop();

    const handleVisibility = () => {
      if (document.hidden) {
        renderer.setAnimationLoop(null);
      } else {
        clock.getDelta();
        renderer.setAnimationLoop(renderFrame);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    const fitCamera = (cw: number, ch: number) => {
      const aspect = cw / Math.max(ch, 1);
      camera.aspect = aspect;
      camera.position.z = aspect < 1.35 ? 8.8 * (1.35 / Math.max(aspect, 0.82)) : 8.8;
      camera.position.y = aspect < 1.35 ? 1.8 : 2.2;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch, false);
    };
    fitCamera(width, height);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 480;
      const h = container.clientHeight || 380;
      fitCamera(w, h);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    return () => {
      renderer.setAnimationLoop(null);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pointermove", handlePointerMove);
      io.disconnect();
      resizeObserver.disconnect();
      mixer.stopAllAction();
      renderer.dispose();
    };
  }, []);

  return (
    <div ref={containerRef} className="scene-stage" aria-label="Interactive 3D diagram showing macOS .dmg packages routing into a Windows bottle or flagged Mach-O lane">
      {webglFailed ? (
        <div className="scene-fallback">
          <p>3D preview unavailable in this browser context. Use the routing matrix below to inspect package flows.</p>
        </div>
      ) : (
        <canvas ref={canvasRef} className="scene-canvas" />
      )}
      <div className="scene-controls">
        <span className="scene-legend">
          <span className="legend-dot legend-native" aria-hidden="true" />
          Native bottle
          <span className="legend-dot legend-flagged" aria-hidden="true" />
          Mach-O flagged
        </span>
        <button
          type="button"
          className="scene-toggle-btn"
          data-scene-toggle
          aria-pressed={paused}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
          <span>{paused ? "Play 3D scene" : "Pause 3D scene"}</span>
        </button>
      </div>
    </div>
  );
}
