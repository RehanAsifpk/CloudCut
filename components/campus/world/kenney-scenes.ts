import type { Object3D } from "three";
import type * as THREE from "three";

type SceneKind = "default" | "road";

/** Clone GLTF scene and enable shadow / optional emissive boost. */
export function prepareKenneyScene(
  root: Object3D,
  active?: boolean,
  kind: SceneKind = "default",
): Object3D {
  const cloned = root.clone(true);
  cloned.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) {
      return;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) {
        continue;
      }
      if (kind === "road") {
        std.color.multiplyScalar(0.72);
        std.roughness = 0.96;
      }
      if (active) {
        std.emissive = std.emissive ?? std.color.clone();
        std.emissiveIntensity = 0.22;
      }
    }
  });
  return cloned;
}