import * as THREE from 'three';
import * as xb from 'xrblocks';

import type {QreeConduitSpec} from '../data/qreeArchitecture';
import type {FabricNodeMesh} from './FabricNodeMesh';

interface ConduitRuntime {
  spec: QreeConduitSpec;
  curve: THREE.CatmullRomCurve3;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  p3: THREE.Vector3;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  active: boolean;
}

const PACKETS_PER_CONDUIT = 3;
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();
const _color = new THREE.Color();

/**
 * Renders curved 3D conduits between QREE-X architectural layers and animates
 * instanced data packets flowing along active execution paths.
 */
export class SignalFlowSystem extends xb.Script {
  private readonly conduits: ConduitRuntime[] = [];
  private readonly nodeMap = new Map<string, FabricNodeMesh>();
  private readonly packetGeometry: THREE.OctahedronGeometry;
  private readonly packetMaterial: THREE.MeshBasicMaterial;
  private readonly packetsMesh: THREE.InstancedMesh;
  private readonly lastStartPos = new Map<string, THREE.Vector3>();
  private phase = 0;

  constructor(
    specs: QreeConduitSpec[],
    nodes: FabricNodeMesh[]
  ) {
    super();
    this.name = 'QREE-X Signal Flow Conduits';

    for (const node of nodes) {
      this.nodeMap.set(node.spec.id, node);
    }

    for (const spec of specs) {
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      const p2 = new THREE.Vector3();
      const p3 = new THREE.Vector3();
      const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
      const material = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.12,
        transparent: true,
        opacity: 0.32,
        roughness: 0.3,
        metalness: 0.4,
      });
      const geometry = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.xb = {pointerEvents: 'none'};
      this.add(mesh);

      const runtime: ConduitRuntime = {
        spec,
        curve,
        p0,
        p1,
        p2,
        p3,
        mesh,
        material,
        active: false,
      };
      this.conduits.push(runtime);
      this.rebuildConduitGeometry(runtime, true);
    }

    // Instanced telemetry pulse packets
    const totalPackets = specs.length * PACKETS_PER_CONDUIT;
    this.packetGeometry = new THREE.OctahedronGeometry(0.011, 0);
    this.packetMaterial = new THREE.MeshBasicMaterial({color: 0xffffff});
    this.packetsMesh = new THREE.InstancedMesh(
      this.packetGeometry,
      this.packetMaterial,
      totalPackets
    );
    this.packetsMesh.frustumCulled = false;
    this.packetsMesh.xb = {pointerEvents: 'none'};
    for (let i = 0; i < totalPackets; i++) {
      _mat.makeScale(0, 0, 0);
      this.packetsMesh.setMatrixAt(i, _mat);
      this.packetsMesh.setColorAt(i, _color.setHex(0x38bdf8));
    }
    this.packetsMesh.instanceMatrix.needsUpdate = true;
    if (this.packetsMesh.instanceColor) {
      this.packetsMesh.instanceColor.needsUpdate = true;
    }
    this.add(this.packetsMesh);
  }

  setActiveConduits(activeIds: Set<string>, accentHex = 0x38bdf8): void {
    for (const conduit of this.conduits) {
      const isActive = activeIds.has(conduit.spec.id);
      conduit.active = isActive;
      if (isActive) {
        conduit.material.color.setHex(accentHex);
        conduit.material.emissive.setHex(accentHex);
        conduit.material.emissiveIntensity = 1.1;
        conduit.material.opacity = 0.88;
      } else {
        conduit.material.color.setHex(0x334155);
        conduit.material.emissive.setHex(0x1e293b);
        conduit.material.emissiveIntensity = 0.14;
        conduit.material.opacity = 0.28;
      }
    }
  }

  private rebuildConduitGeometry(conduit: ConduitRuntime, force = false): void {
    const fromNode = this.nodeMap.get(conduit.spec.from);
    const toNode = this.nodeMap.get(conduit.spec.to);
    if (!fromNode || !toNode) return;

    const prevKey = `${conduit.spec.id}_from`;
    const prevPos = this.lastStartPos.get(prevKey);
    const toKey = `${conduit.spec.id}_to`;
    const prevTo = this.lastStartPos.get(toKey);

    if (
      !force &&
      prevPos &&
      prevTo &&
      prevPos.distanceToSquared(fromNode.position) < 1e-6 &&
      prevTo.distanceToSquared(toNode.position) < 1e-6
    ) {
      return;
    }

    if (!prevPos) this.lastStartPos.set(prevKey, fromNode.position.clone());
    else prevPos.copy(fromNode.position);

    if (!prevTo) this.lastStartPos.set(toKey, toNode.position.clone());
    else prevTo.copy(toNode.position);

    conduit.p0.copy(fromNode.position);
    conduit.p0.y -= 0.032;
    conduit.p3.copy(toNode.position);
    conduit.p3.y += 0.042;

    const midY = (conduit.p0.y + conduit.p3.y) * 0.5;
    conduit.p1.set(
      THREE.MathUtils.lerp(conduit.p0.x, conduit.p3.x, 0.25),
      THREE.MathUtils.lerp(conduit.p0.y, midY, 0.75),
      THREE.MathUtils.lerp(conduit.p0.z, conduit.p3.z, 0.25)
    );
    conduit.p2.set(
      THREE.MathUtils.lerp(conduit.p0.x, conduit.p3.x, 0.75),
      THREE.MathUtils.lerp(midY, conduit.p3.y, 0.25),
      THREE.MathUtils.lerp(conduit.p0.z, conduit.p3.z, 0.75)
    );

    const newGeo = new THREE.TubeGeometry(conduit.curve, 18, 0.0038, 6, false);
    conduit.mesh.geometry.dispose();
    conduit.mesh.geometry = newGeo;
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    this.phase = (this.phase + dt * 0.72) % 1;

    let instanceIdx = 0;
    for (let c = 0; c < this.conduits.length; c++) {
      const conduit = this.conduits[c];
      this.rebuildConduitGeometry(conduit);

      const fromNode = this.nodeMap.get(conduit.spec.from);
      const packetColorHex = fromNode ? fromNode.spec.accentColor : 0x38bdf8;
      _color.setHex(packetColorHex);

      for (let p = 0; p < PACKETS_PER_CONDUIT; p++) {
        if (conduit.active) {
          const t = (this.phase + p / PACKETS_PER_CONDUIT + c * 0.07) % 1;
          conduit.curve.getPointAt(t, _pos);
          const pulse = 0.85 + Math.sin(t * Math.PI) * 0.45;
          _scale.setScalar(pulse);
          _quat.setFromAxisAngle(
            THREE.Object3D.DEFAULT_UP,
            (this.phase + p) * Math.PI * 2
          );
          _mat.compose(_pos, _quat, _scale);
          this.packetsMesh.setColorAt(instanceIdx, _color);
        } else {
          _scale.setScalar(0);
          _mat.compose(_pos, _quat, _scale);
        }
        this.packetsMesh.setMatrixAt(instanceIdx, _mat);
        instanceIdx++;
      }
    }

    this.packetsMesh.instanceMatrix.needsUpdate = true;
    if (this.packetsMesh.instanceColor) {
      this.packetsMesh.instanceColor.needsUpdate = true;
    }
  }

  override dispose(): void {
    super.dispose();
    for (const conduit of this.conduits) {
      conduit.mesh.geometry.dispose();
      conduit.material.dispose();
    }
    this.packetGeometry.dispose();
    this.packetMaterial.dispose();
  }
}
