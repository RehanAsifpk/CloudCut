import { useGLTF } from "@react-three/drei";
import { LoadingManager } from "three";
import type { GLTFLoader } from "three-stdlib";

import { KENNEY_BASE } from "./kenney-models";

const KENNEY_COLORMAP = `${KENNEY_BASE}/textures/colormap.png`;

const kenneyLoadingManager = new LoadingManager();
kenneyLoadingManager.setURLModifier((url) => {
  const path = url.replace(/\\/g, "/");
  if (
    path.endsWith("colormap.png") ||
    path.includes("/Textures/colormap.png") ||
    path.includes("Textures%2Fcolormap.png")
  ) {
    return KENNEY_COLORMAP;
  }
  return url;
});

/** Kenney GLBs reference `Textures/colormap.png` next to each .glb; we host one shared atlas. */
export function configureKenneyGltfLoader(loader: GLTFLoader): void {
  loader.manager = kenneyLoadingManager;
}

export function useKenneyGltf(url: string) {
  return useGLTF(url, undefined, undefined, configureKenneyGltfLoader);
}

export function preloadKenneyGltf(url: string): void {
  useGLTF.preload(url, undefined, undefined, configureKenneyGltfLoader);
}