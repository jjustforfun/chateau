import { Box3, InstancedMesh, Matrix4, Mesh, Object3D, Ray, Vector3 } from "three";

interface Obstacle {
  bounds: Box3;
  owner: Mesh;
  roof: boolean;
}

/** Volumes en coordonnées monde, partagés par la caméra et les repères. */
export class Obstacles {
  constructor(private readonly margins = { floor: 6, surface: 0.6, roof: 4, other: 2 }) {}
  private objects: Obstacle[] = [];
  private moving: Obstacle[] = [];
  private ray = new Ray();
  private hit = new Vector3();
  private lift = 0;

  add(mesh: Mesh, roof = true) {
    mesh.updateWorldMatrix(true, false);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    const register = (matrix: Matrix4) => {
      const bounds = box.clone().applyMatrix4(matrix);
      bounds.max.y += this.margins.surface;
      this.objects.push({ bounds, owner: mesh, roof });
    };
    if (mesh instanceof InstancedMesh) {
      const matrix = new Matrix4();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        register(matrix.premultiply(mesh.matrixWorld));
      }
    } else register(mesh.matrixWorld);
    return mesh;
  }

  resetLift() {
    this.lift = 0;
  }

  addMoving(owner: Mesh) {
    const obstacle = { bounds: new Box3(), owner, roof: false };
    this.objects.push(obstacle);
    this.moving.push(obstacle);
  }

  blocked(from: Vector3, to: Vector3, target?: Object3D) {
    this.ray.origin.copy(from);
    this.ray.direction.subVectors(to, from).normalize();
    const distance = from.distanceToSquared(to);
    for (const { bounds, owner, roof } of this.objects) {
      if (!roof || owner === target || !owner.visible) continue;
      if (this.ray.intersectBox(bounds, this.hit) && from.distanceToSquared(this.hit) < distance) return true;
    }
    return false;
  }

  /** L’orbite demandée reste indépendante de la caméra affichée. La pente de
   * dégagement commence avant le toit. Au retour, seule la descente est amortie. */
  protect(position: Vector3, target: Vector3, dt: number, exploring: boolean) {
    for (const { owner, bounds } of this.moving) bounds.setFromObject(owner);
    let floor = this.margins.floor;
    const dx = position.x - target.x;
    const dz = position.z - target.z;
    const distanceToTarget = Math.hypot(dx, dz);
    const start = Math.max(0.35, 1 - 95 / Math.max(1, distanceToTarget));
    for (const { bounds: box, owner, roof } of this.objects) {
      if (!owner.visible) continue;
      const clearance = roof && exploring ? this.margins.roof : this.margins.other;
      const top = box.max.y + clearance;
      if (position.y >= top && (!exploring || !roof)) continue;
      const gapX = Math.max(box.min.x - position.x, position.x - box.max.x, 0);
      const gapZ = Math.max(box.min.z - position.z, position.z - box.max.z, 0);
      const gap = Math.hypot(gapX, gapZ);
      const slope = exploring ? 0.95 : 5;
      floor = Math.max(floor, top - Math.max(0, gap - 1.25) * slope);
      if (!exploring || !roof || top <= target.y) continue;
      // Échantillonnage du segment avec marge latérale, sans test par voxel.
      // L'objet visé peut contenir la cible (comptoir, clocher, sapin).
      if (box.containsPoint(target)) continue;
      if (gap > 95 + top || position.y > top + 20) continue;
      for (let t = start; t < 1; t += 0.075) {
        const x = target.x + dx * t;
        const z = target.z + dz * t;
        const distance = Math.max(box.min.x - x, x - box.max.x, box.min.z - z, z - box.max.z, 0);
        const required = Math.min(top + 20, target.y + (top - target.y) / t);
        floor = Math.max(floor, required - distance * 1.15);
      }
    }
    const requiredLift = Math.max(0, floor - position.y);
    this.lift = Math.max(requiredLift, this.lift * Math.exp(-dt * 5));
    position.y += this.lift;
  }
}
