"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useCallback, useRef } from "react";
import type { Camera, OrthographicCamera as ThreeOrtho } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

/** High isometric — shows full campus; orbit controls allow tilt and spin. */
export const CAMPUS_CAMERA_DEFAULT = {
  position: [11, 40, 11] as [number, number, number],
  target: [0, 0, 0.5] as [number, number, number],
  zoom: 28,
  minZoom: 16,
  maxZoom: 52,
  minPolarAngle: Math.PI / 8,
  maxPolarAngle: Math.PI / 2.15,
};

type Props = {
  zoom: number;
  resetToken: number;
  onZoomFromControls?: (zoom: number) => void;
  /** When set, the camera glides to keep this world point centred (orientation preserved). */
  followTarget?: [number, number, number] | null;
};

/** Imperative ortho setup on the render loop (safe for R3F / avoids controlled-camera re-render loops). */
export function CampusCameraInit() {
  const ready = useRef(false);

  useFrame((state) => {
    if (ready.current) {
      return;
    }
    const cam = state.camera as ThreeOrtho;
    const def = CAMPUS_CAMERA_DEFAULT;
    cam.position.set(...def.position);
    cam.lookAt(...def.target);
    cam.near = -60;
    cam.far = 140;
    cam.zoom = def.zoom;
    cam.updateProjectionMatrix();
    ready.current = true;
  });

  return null;
}

export function CampusCameraRig({
  zoom,
  resetToken,
  onZoomFromControls,
  followTarget,
}: Props) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const lastReported = useRef(zoom);
  const lastResetApplied = useRef(-1);
  const prevZoomProp = useRef(zoom);

  const reportZoom = useCallback(() => {
    const cam = controlsRef.current?.object as Camera | undefined;
    if (!onZoomFromControls || !cam) {
      return;
    }
    const z = (cam as ThreeOrtho).zoom;
    if (Math.abs(z - lastReported.current) > 0.08) {
      lastReported.current = z;
      onZoomFromControls(z);
    }
  }, [onZoomFromControls]);

  useFrame((state, delta) => {
    const cam = state.camera as ThreeOrtho;
    const def = CAMPUS_CAMERA_DEFAULT;

    if (resetToken !== lastResetApplied.current) {
      lastResetApplied.current = resetToken;
      cam.position.set(...def.position);
      cam.lookAt(...def.target);
      cam.zoom = def.zoom;
      cam.updateProjectionMatrix();
      const ctrl = controlsRef.current;
      if (ctrl) {
        ctrl.target.set(...def.target);
        ctrl.update();
      }
      lastReported.current = def.zoom;
      prevZoomProp.current = def.zoom;
      return;
    }

    if (zoom !== prevZoomProp.current) {
      prevZoomProp.current = zoom;
      cam.zoom = zoom;
      cam.updateProjectionMatrix();
      controlsRef.current?.update();
      lastReported.current = zoom;
    }

    const ctrl = controlsRef.current;
    if (followTarget && ctrl) {
      const k = Math.min(1, delta * 1.8);
      const dx = (followTarget[0] - ctrl.target.x) * k;
      const dy = (followTarget[1] - ctrl.target.y) * k;
      const dz = (followTarget[2] - ctrl.target.z) * k;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-4) {
        ctrl.target.set(ctrl.target.x + dx, ctrl.target.y + dy, ctrl.target.z + dz);
        cam.position.set(cam.position.x + dx, cam.position.y + dy, cam.position.z + dz);
        ctrl.update();
      }
    }
  });

  const def = CAMPUS_CAMERA_DEFAULT;

  return (
    <OrbitControls
      ref={controlsRef}
      enableRotate
      enablePan
      enableZoom
      enableDamping={false}
      minZoom={def.minZoom}
      maxZoom={def.maxZoom}
      minPolarAngle={def.minPolarAngle}
      maxPolarAngle={def.maxPolarAngle}
      rotateSpeed={0.65}
      screenSpacePanning
      panSpeed={0.85}
      zoomSpeed={0.9}
      mouseButtons={{ LEFT: 0, MIDDLE: 1, RIGHT: 2 }}
      target={def.target}
      onChange={reportZoom}
      onEnd={reportZoom}
    />
  );
}
