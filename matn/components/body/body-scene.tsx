"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Box3,
  Color,
  type DirectionalLight,
  type Group,
  Mesh,
  MeshStandardMaterial,
  type PerspectiveCamera,
  Raycaster,
  TOUCH,
  Vector2,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { MuscleId, Sex } from "@/lib/domain/types";
import { SLOW_FRAME_MS, type FallbackReason } from "./body-capability";
import { muscleState, type BodyColors, type BodySide, type BodyViewProps } from "./body-types";
import { isMuscleId } from "./muscle-names";

export interface BodySceneStats {
  triangles: number;
  drawCalls: number;
  loadMs: number;
}

export interface BodySceneProps extends BodyViewProps {
  colors: BodyColors;
  /** يتغير رقمه مع كل ضغطة على «أمام/خلف» حتى تتكرر الحركة لنفس الجهة. */
  viewRequest: { side: BodySide; nonce: number };
  label: string;
  reducedMotion: boolean;
  /** يُتخطى قياس السرعة التلقائي (عند الإجبار على الثلاثي). */
  skipSpeedCheck?: boolean;
  onReady?: (stats: BodySceneStats) => void;
  onFail: (reason: FallbackReason) => void;
  /** وسيط زمن الإطار أثناء الحركة (لعدّاد المعمل). */
  onFrameTime?: (ms: number) => void;
}

const MODEL_URL: Record<Sex, string> = { male: "/models/body-male.glb", female: "/models/body-female.glb" };
const FOV = 28;
const TAP_MAX_PX = 8;
const TAP_MAX_MS = 600;

interface LoadedModel {
  scene: Group;
  loadMs: number;
}

const cache = new Map<string, Promise<LoadedModel>>();

function loadModel(url: string): Promise<LoadedModel> {
  let pending = cache.get(url);
  if (!pending) {
    const started = performance.now();
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    pending = loader.loadAsync(url).then((gltf) => ({ scene: gltf.scene, loadMs: performance.now() - started }));
    pending.catch(() => cache.delete(url));
    cache.set(url, pending);
  }
  return pending;
}

function mix(a: Color, b: Color, t: number): Color {
  return a.clone().lerp(b, t);
}

interface FigureProps extends Omit<BodySceneProps, "label"> {
  model: LoadedModel;
}

function Figure({
  model,
  colors,
  highlight,
  selected,
  heat,
  onToggle,
  interactive = true,
  viewRequest,
  reducedMotion,
  skipSpeedCheck,
  onReady,
  onFail,
  onFrameTime,
}: FigureProps) {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useRef<OrbitControlsImpl | null>(null);
  const light = useRef<DirectionalLight | null>(null);
  const callbacks = useRef({ onToggle, onReady, onFail, onFrameTime });
  useEffect(() => {
    callbacks.current = { onToggle, onReady, onFail, onFrameTime };
  });

  // نسخة خاصة بهذا العارض من الشبكات، بمادة لكل مجموعة حتى تتلون منفردة.
  const figure = useMemo(() => {
    const root = model.scene.clone(true);
    const muscles = new Map<MuscleId, Mesh>();
    const base: Mesh[] = [];
    let triangles = 0;
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.material = new MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
      object.matrixAutoUpdate = false;
      triangles += (object.geometry.index?.count ?? 0) / 3;
      if (isMuscleId(object.name)) muscles.set(object.name, object);
      else base.push(object);
    });
    const box = new Box3().setFromObject(root);
    return { root, muscles, base, triangles, box };
  }, [model]);

  useEffect(
    () => () => {
      // الهندسة مشتركة مع النسخة المخزنة؛ نحرر المواد فقط.
      figure.root.traverse((object) => {
        if (object instanceof Mesh) (object.material as MeshStandardMaterial).dispose();
      });
    },
    [figure],
  );

  // الألوان حسب الحالة
  useEffect(() => {
    const idle = new Color(colors.idle);
    const palette = {
      selected: new Color(colors.selected),
      primary: new Color(colors.primary),
      secondary: new Color(colors.secondary),
      heat: new Color(colors.heat),
      base: new Color(colors.base),
    };
    for (const [id, mesh] of figure.muscles) {
      const material = mesh.material as MeshStandardMaterial;
      const state = muscleState(id, { highlight, selected, heat });
      if (state === "idle") material.color.copy(idle);
      else if (state === "heat") material.color.copy(mix(idle, palette.heat, Math.min(1, Math.max(0, heat?.[id] ?? 0))));
      else material.color.copy(palette[state]);
      // المختارة تتوهج قليلًا حتى تتميز عن «الأساسية» بغير اللون وحده.
      material.emissive.copy(state === "selected" ? mix(new Color(0x000000), palette.selected, 0.28) : new Color(0x000000));
    }
    for (const mesh of figure.base) {
      const material = mesh.material as MeshStandardMaterial;
      material.color.copy(mesh.name === "base_bone" ? mix(palette.base, idle, 0.25) : mix(palette.base, idle, 0.55));
    }
    invalidate();
  }, [figure, colors, highlight, selected, heat, invalidate]);

  // مسافة الكاميرا التي تُظهر الجسم كاملًا في أي نسبة أبعاد
  const frame = useMemo(() => {
    const height = figure.box.max.y - figure.box.min.y;
    const width = figure.box.max.x - figure.box.min.x;
    const centerY = (figure.box.max.y + figure.box.min.y) / 2;
    const tan = Math.tan((FOV * Math.PI) / 360);
    const aspect = size.width / Math.max(1, size.height);
    const distance = Math.max((height * 1.08) / 2 / tan, (width * 1.12) / 2 / (tan * aspect));
    return { centerY, distance, minY: figure.box.min.y + height * 0.12, maxY: figure.box.max.y - height * 0.08 };
  }, [figure, size.width, size.height]);

  const placeCamera = (azimuth: number, polar: number, distance: number, targetY: number) => {
    const sinP = Math.sin(polar);
    camera.position.set(Math.sin(azimuth) * sinP * distance, targetY + Math.cos(polar) * distance, Math.cos(azimuth) * sinP * distance);
    controls.current?.target.set(0, targetY, 0);
    camera.lookAt(0, targetY, 0);
    controls.current?.update();
    invalidate();
  };

  // أول وضع + عند تغير المقاس: نعيد الضبط على الجهة الحالية
  const firstFrame = useRef(true);
  useEffect(() => {
    const current = controls.current;
    const azimuth = firstFrame.current || !current ? (viewRequest.side === "back" ? Math.PI : 0) : current.getAzimuthalAngle();
    firstFrame.current = false;
    placeCamera(azimuth, Math.PI / 2 - 0.06, frame.distance, frame.centerY);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- نعيد الضبط عند تغير الإطار فقط؛ تغيّر الجهة له تأثيره الخاص تحت
  }, [frame]);

  // حركة «أمام/خلف»
  const lastNonce = useRef(viewRequest.nonce);
  useEffect(() => {
    if (lastNonce.current === viewRequest.nonce) return;
    lastNonce.current = viewRequest.nonce;
    const current = controls.current;
    if (!current) return;
    const fromAz = current.getAzimuthalAngle();
    const targetAz = viewRequest.side === "back" ? Math.PI : 0;
    // أقصر طريق حول الجسم
    let delta = targetAz - fromAz;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const fromPolar = current.getPolarAngle();
    const fromDist = current.getDistance();
    const fromY = current.target.y;
    const toPolar = Math.PI / 2 - 0.06;
    if (reducedMotion) {
      placeCamera(targetAz, toPolar, frame.distance, frame.centerY);
      return;
    }
    const started = performance.now();
    const duration = 520;
    let raf = 0;
    const wasEnabled = current.enabled;
    current.enabled = false;
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      placeCamera(fromAz + delta * e, fromPolar + (toPolar - fromPolar) * e, fromDist + (frame.distance - fromDist) * e, fromY + (frame.centerY - fromY) * e);
      if (t < 1) raf = requestAnimationFrame(step);
      else current.enabled = wasEnabled;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      current.enabled = wasEnabled;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- تُشغَّل بتغيّر رقم الطلب فقط
  }, [viewRequest.nonce]);

  // الضغط للاختيار، مع تمييزه عن السحب (التدوير لا يختار)
  useEffect(() => {
    if (!interactive) return;
    const element = gl.domElement;
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const active = new Set<number>();
    let down: { x: number; y: number; time: number; id: number; multi: boolean } | null = null;
    const targets = [...figure.muscles.values(), ...figure.base];

    const onDown = (event: PointerEvent) => {
      active.add(event.pointerId);
      if (active.size === 1) down = { x: event.clientX, y: event.clientY, time: performance.now(), id: event.pointerId, multi: false };
      else if (down) down.multi = true; // إصبعان = تقريب، ليس اختيارًا
    };
    const onUp = (event: PointerEvent) => {
      active.delete(event.pointerId);
      const start = down;
      if (!start || start.id !== event.pointerId) return;
      down = null;
      if (start.multi) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_MAX_PX) return;
      if (performance.now() - start.time > TAP_MAX_MS) return;
      const rect = element.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(targets, false)[0];
      // أول ما يصيبه الشعاع فقط: عضلة خلف عظم أو يد لا تُختار.
      if (hit && isMuscleId(hit.object.name)) callbacks.current.onToggle?.(hit.object.name);
    };
    const onCancel = (event: PointerEvent) => {
      active.delete(event.pointerId);
      if (down?.id === event.pointerId) down = null;
    };
    element.addEventListener("pointerdown", onDown);
    element.addEventListener("pointerup", onUp);
    element.addEventListener("pointercancel", onCancel);
    return () => {
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointerup", onUp);
      element.removeEventListener("pointercancel", onCancel);
    };
  }, [gl, camera, figure, interactive]);

  // فقدان سياق الرسم (الذاكرة امتلأت أو التبويب في الخلفية طويلًا) ← البديل
  useEffect(() => {
    const element = gl.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
      callbacks.current.onFail("context-lost");
    };
    element.addEventListener("webglcontextlost", onLost);
    return () => element.removeEventListener("webglcontextlost", onLost);
  }, [gl]);

  // بعد أول رسم: نبلّغ الجاهزية ثم نقيس سرعة الرسم بدفعة إطارات قصيرة.
  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    const times: number[] = [];
    let last = 0;
    const FRAMES = 24;
    const controlsNow = controls.current;
    const baseAzimuth = controlsNow?.getAzimuthalAngle() ?? 0;
    const step = (now: number) => {
      if (cancelled) return;
      if (last) times.push(now - last);
      last = now;
      if (times.length === 2) {
        callbacks.current.onReady?.({ triangles: figure.triangles, drawCalls: gl.info.render.calls, loadMs: model.loadMs });
      }
      if (skipSpeedCheck || times.length >= FRAMES) {
        if (!skipSpeedCheck) {
          // نتجاهل أول إطارات (رفع الشبكات وتجميع المظلّلات) ونأخذ الوسيط.
          const sorted = times.slice(6).sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
          callbacks.current.onFrameTime?.(median);
          if (median > SLOW_FRAME_MS) callbacks.current.onFail("slow");
        }
        return;
      }
      // رسم حقيقي في كل إطار: تمايل خفيف جدًا لا يُلاحظ ثم نعود لنفس الزاوية.
      if (controlsNow && !reducedMotion) {
        const wobble = Math.sin((times.length / FRAMES) * Math.PI) * 0.035;
        const distance = controlsNow.getDistance();
        const polar = controlsNow.getPolarAngle();
        const y = controlsNow.target.y;
        const sinP = Math.sin(polar);
        camera.position.set(Math.sin(baseAzimuth + wobble) * sinP * distance, y + Math.cos(polar) * distance, Math.cos(baseAzimuth + wobble) * sinP * distance);
        controlsNow.update();
      }
      invalidate();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- مرة واحدة لكل مجسم
  }, [figure]);

  // قياس مستمر أثناء الحركة (للمعمل فقط)
  const frameTimes = useRef<{ last: number; samples: number[] }>({ last: 0, samples: [] });
  const onControlsChange = () => {
    const current = controls.current;
    if (current) {
      // التحريك بإصبعين عمودي فقط: محور الدوران يبقى في منتصف الجسم.
      current.target.x = 0;
      current.target.z = 0;
      current.target.y = Math.min(frame.maxY, Math.max(frame.minY, current.target.y));
    }
    light.current?.position.copy(camera.position).add(new Vector3(0.6, 1.4, 0.4));
    if (callbacks.current.onFrameTime) {
      const now = performance.now();
      const store = frameTimes.current;
      if (store.last && now - store.last < 250) store.samples.push(now - store.last);
      store.last = now;
      if (store.samples.length >= 20) {
        const sorted = store.samples.sort((a, b) => a - b);
        callbacks.current.onFrameTime(sorted[10]);
        store.samples = [];
      }
    }
  };

  return (
    <>
      <hemisphereLight args={[0xffffff, 0x6f747c, 1.25]} />
      <directionalLight ref={light} intensity={2.1} position={[0.6, 2.4, 4]} />
      <primitive object={figure.root} />
      <OrbitControls
        ref={controls}
        enabled={interactive}
        enablePan
        enableDamping={!reducedMotion}
        dampingFactor={0.12}
        rotateSpeed={0.85}
        zoomSpeed={0.9}
        panSpeed={0.8}
        screenSpacePanning
        minPolarAngle={Math.PI * 0.22}
        maxPolarAngle={Math.PI * 0.78}
        minDistance={frame.distance * 0.28}
        maxDistance={frame.distance * 1.15}
        touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }}
        onChange={onControlsChange}
      />
    </>
  );
}

/** المشهد ثلاثي الأبعاد. يُحمَّل كسولًا من BodyViewer (three لا تدخل الحزمة الأولى). */
export default function BodyScene({ sex, label, onFail, ...rest }: BodySceneProps) {
  const [loaded, setLoaded] = useState<{ url: string; model: LoadedModel } | null>(null);
  const url = MODEL_URL[sex];
  const failRef = useRef(onFail);
  useEffect(() => {
    failRef.current = onFail;
  });

  useEffect(() => {
    let cancelled = false;
    loadModel(url).then(
      (model) => {
        if (!cancelled) setLoaded({ url, model });
      },
      () => {
        if (!cancelled) failRef.current("load-error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url]);

  // أثناء تبديل الجنس يبقى المجسم السابق ظاهرًا حتى يجهز الجديد (لا وميض).
  const model = loaded?.model ?? null;
  const interactive = rest.interactive ?? true;

  return (
    <Canvas
      frameloop="demand"
      flat
      dpr={[1, 2]}
      camera={{ fov: FOV, near: 0.1, far: 30, position: [0, 0.85, 4] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", stencil: false }}
      role="img"
      aria-label={label}
      data-body-model={loaded?.url === url ? sex : "loading"}
      style={{ touchAction: interactive ? "none" : "auto" }}
      fallback={null}
    >
      {model && <Figure key={loaded?.url} model={model} sex={sex} onFail={onFail} {...rest} />}
    </Canvas>
  );
}
