import * as THREE from 'three';
import * as xb from 'xrblocks';

import type {QreeNodeSpec} from '../data/qreeArchitecture';

/**
 * Interactive composite procedural 3D architectural node representing one
 * subsystem of the QREE-X ∞ Agent Fabric.
 */
export class FabricNodeMesh extends xb.Script {
  readonly spec: QreeNodeSpec;
  private readonly onNodeSelect: (nodeId: string) => void;

  private readonly assemblyGroup = new THREE.Group();
  private readonly chassisMat: THREE.MeshStandardMaterial;
  private readonly collarMat: THREE.MeshStandardMaterial;
  private readonly coreMat: THREE.MeshPhysicalMaterial;
  private readonly ringMat: THREE.MeshStandardMaterial;

  private readonly coreAccent: THREE.Object3D;
  private readonly orbitRing: THREE.Mesh;
  private readonly labelCard: xb.UICard;
  private readonly labelText: xb.UIText;
  private readonly badgeDot: xb.UIPanel;

  private readonly disposables: Array<{dispose: () => void}> = [];

  private basePos = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private hovered = false;
  private selected = false;
  private activeInPipeline = false;
  private animScale = 1;
  private glowStrength = 0.25;
  private spinPhase = Math.random() * Math.PI * 2;

  constructor(spec: QreeNodeSpec, onNodeSelect: (nodeId: string) => void) {
    super();
    this.spec = spec;
    this.onNodeSelect = onNodeSelect;
    this.name = `QREE Node: ${spec.title}`;

    this.basePos.set(...spec.basePosition);
    this.targetPos.copy(this.basePos);
    this.position.copy(this.basePos);

    // Materials with distinct PBR roughness/metalness contrast across parts
    this.chassisMat = new THREE.MeshStandardMaterial({
      color: 0x162033,
      metalness: 0.72,
      roughness: 0.34,
    });
    this.collarMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.88,
      roughness: 0.18,
    });
    this.coreMat = new THREE.MeshPhysicalMaterial({
      color: spec.accentColor,
      emissive: spec.accentColor,
      emissiveIntensity: 0.45,
      metalness: 0.15,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    this.ringMat = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      emissive: spec.accentColor,
      emissiveIntensity: 0.35,
      metalness: 0.55,
      roughness: 0.28,
    });
    this.disposables.push(
      this.chassisMat,
      this.collarMat,
      this.coreMat,
      this.ringMat
    );

    // 1. Primary silhouette: beveled hexagonal/octagonal architectural housing
    const sides =
      spec.geometryStyle === 'apex'
        ? 8
        : spec.geometryStyle === 'shield'
          ? 6
          : 6;
    const widthScale =
      spec.geometryStyle === 'compiler' ||
      spec.geometryStyle === 'swarm' ||
      spec.geometryStyle === 'gate'
        ? 1.24
        : 1.0;

    const hexShape = this.createPolygonShape(0.088 * widthScale, sides);
    const chassisGeo = new THREE.ExtrudeGeometry(hexShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    chassisGeo.center();
    chassisGeo.rotateX(Math.PI / 2);
    const chassisMesh = new THREE.Mesh(chassisGeo, this.chassisMat);
    chassisMesh.castShadow = true;
    chassisMesh.receiveShadow = true;
    this.assemblyGroup.add(chassisMesh);
    this.disposables.push(chassisGeo);

    // 2. Secondary machined metallic collar rim
    const collarGeo = new THREE.CylinderGeometry(
      0.068 * widthScale,
      0.074 * widthScale,
      0.016,
      sides * 2
    );
    const collarMesh = new THREE.Mesh(collarGeo, this.collarMat);
    collarMesh.position.y = 0.026;
    collarMesh.castShadow = true;
    this.assemblyGroup.add(collarMesh);
    this.disposables.push(collarGeo);

    // 3. Top and bottom conduit socket ports
    const portGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.02, 16);
    const topPort = new THREE.Mesh(portGeo, this.collarMat);
    topPort.position.y = 0.042;
    const bottomPort = new THREE.Mesh(portGeo, this.collarMat);
    bottomPort.position.y = -0.032;
    this.assemblyGroup.add(topPort, bottomPort);
    this.disposables.push(portGeo);

    // 4. Accent quantum core geometry tailored to subsystem role
    this.coreAccent = this.createAccentCore(spec.geometryStyle);
    this.coreAccent.position.y = 0.056;
    this.assemblyGroup.add(this.coreAccent);

    // 5. Orbiting perimeter telemetry ring
    const ringGeo = new THREE.TorusGeometry(0.112 * widthScale, 0.0045, 10, 48);
    this.orbitRing = new THREE.Mesh(ringGeo, this.ringMat);
    this.orbitRing.rotation.x = Math.PI / 2;
    this.orbitRing.position.y = 0.004;
    this.assemblyGroup.add(this.orbitRing);
    this.disposables.push(ringGeo);

    this.add(this.assemblyGroup);

    // 6. Floating Semantic Spatial Label (pass-through so clicks hit the 3D node cleanly)
    this.badgeDot = new xb.UIPanel({
      pointerEvents: 'none',
      style: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: spec.accentHex,
        flexShrink: 0,
      },
    });
    this.labelText = new xb.UIText({
      text: spec.shortLabel,
      pointerEvents: 'none',
      style: {
        fontSize: 22,
        fontWeight: 'bold',
        color: '#f8fafc',
        textAlign: 'center',
      },
    });
    this.labelCard = new xb.UICard({
      size: {width: 0.25, height: 'auto'},
      pointerEvents: 'none',
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 8,
        paddingLeft: 12,
        paddingRight: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(11, 18, 32, 0.86)',
        borderWidth: 1.5,
        borderColor: 'rgba(148, 163, 184, 0.35)',
      },
      children: [this.badgeDot, this.labelText],
    });
    this.labelCard.position.set(0, 0.118, 0.03);
    this.labelCard.add(new xb.FaceCamera({mode: 'spherical', smoothing: 0.2}));
    this.add(this.labelCard);
  }

  private createPolygonShape(radius: number, sides: number): THREE.Shape {
    const shape = new THREE.Shape();
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2 + Math.PI / sides;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }

  private createAccentCore(style: QreeNodeSpec['geometryStyle']): THREE.Object3D {
    const group = new THREE.Group();

    if (style === 'apex') {
      const icoGeo = new THREE.IcosahedronGeometry(0.034, 0);
      const ico = new THREE.Mesh(icoGeo, this.coreMat);
      const haloGeo = new THREE.TorusGeometry(0.052, 0.004, 8, 32);
      const halo = new THREE.Mesh(haloGeo, this.ringMat);
      halo.rotation.x = Math.PI / 3;
      group.add(ico, halo);
      this.disposables.push(icoGeo, haloGeo);
    } else if (style === 'compiler') {
      const knotGeo = new THREE.TorusKnotGeometry(0.024, 0.006, 48, 8, 2, 3);
      const knot = new THREE.Mesh(knotGeo, this.coreMat);
      group.add(knot);
      this.disposables.push(knotGeo);
    } else if (style === 'cluster') {
      const prismGeo = new THREE.OctahedronGeometry(0.017, 0);
      this.disposables.push(prismGeo);
      for (let i = 0; i < 3; i++) {
        const angle = (i / 3) * Math.PI * 2;
        const m = new THREE.Mesh(prismGeo, this.coreMat);
        m.position.set(Math.cos(angle) * 0.028, 0, Math.sin(angle) * 0.028);
        group.add(m);
      }
    } else if (style === 'swarm') {
      const centerGeo = new THREE.DodecahedronGeometry(0.026, 0);
      const satGeo = new THREE.SphereGeometry(0.009, 12, 12);
      group.add(new THREE.Mesh(centerGeo, this.coreMat));
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2;
        const sat = new THREE.Mesh(satGeo, this.ringMat);
        sat.position.set(Math.cos(angle) * 0.044, 0.005, Math.sin(angle) * 0.044);
        group.add(sat);
      }
      this.disposables.push(centerGeo, satGeo);
    } else if (style === 'shield') {
      const shieldGeo = new THREE.CylinderGeometry(0.032, 0.022, 0.034, 6);
      const shield = new THREE.Mesh(shieldGeo, this.coreMat);
      group.add(shield);
      this.disposables.push(shieldGeo);
    } else if (style === 'gate') {
      const archGeo = new THREE.TorusGeometry(0.03, 0.007, 10, 28, Math.PI);
      const arch = new THREE.Mesh(archGeo, this.coreMat);
      arch.position.y = -0.01;
      const keyGeo = new THREE.OctahedronGeometry(0.014, 0);
      const key = new THREE.Mesh(keyGeo, this.ringMat);
      key.position.y = 0.008;
      group.add(arch, key);
      this.disposables.push(archGeo, keyGeo);
    } else {
      const octGeo = new THREE.OctahedronGeometry(0.028, 0);
      const oct = new THREE.Mesh(octGeo, this.coreMat);
      group.add(oct);
      this.disposables.push(octGeo);
    }

    return group;
  }

  setExplodeFactor(explode: number): void {
    // Tier 3 is vertical midpoint; spread tiers cleanly around y = 1.38
    const tierOffset = (3 - this.spec.tierIndex) * 0.085 * explode;
    const xSpread = Math.sign(this.spec.basePosition[0]) * 0.08 * explode;
    this.targetPos.set(
      this.basePos.x + xSpread,
      this.basePos.y + tierOffset,
      this.basePos.z
    );
  }

  setVisualState(options: {selected: boolean; active: boolean}): void {
    this.selected = options.selected;
    this.activeInPipeline = options.active;

    if (this.selected) {
      this.labelCard.style.borderColor = '#ffffff';
      this.labelCard.style.backgroundColor = 'rgba(15, 23, 42, 0.96)';
    } else if (this.activeInPipeline) {
      this.labelCard.style.borderColor = this.spec.accentHex;
      this.labelCard.style.backgroundColor = 'rgba(15, 23, 42, 0.92)';
    } else {
      this.labelCard.style.borderColor = 'rgba(148, 163, 184, 0.35)';
      this.labelCard.style.backgroundColor = 'rgba(11, 18, 32, 0.84)';
    }
  }

  onHoverEnter(event: xb.HoverEvent): void {
    this.hovered = true;
    event.stopPropagation();
  }

  onHoverExit(event: xb.HoverEvent): void {
    this.hovered = false;
    event.stopPropagation();
  }

  onObjectSelectStart(event: xb.SelectEvent): void {
    event.stopPropagation();
    event.stopGlobalPropagation();
    this.onNodeSelect(this.spec.id);
  }

  onObjectTouchStart(event: xb.ObjectTouchStartEvent): void {
    event.stopPropagation();
    this.onNodeSelect(this.spec.id);
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    this.spinPhase += dt;

    // Smoothly interpolate position for exploded-view slider
    const posLerp = 1 - Math.exp(-10 * dt);
    this.position.lerp(this.targetPos, posLerp);

    // Smooth scale & emissive energy
    const targetScale = this.selected
      ? 1.18
      : this.activeInPipeline
        ? 1.1
        : this.hovered
          ? 1.08
          : 1.0;
    this.animScale = THREE.MathUtils.damp(this.animScale, targetScale, 12, dt);
    this.assemblyGroup.scale.setScalar(this.animScale);

    const targetGlow = this.activeInPipeline
      ? 1.35 + Math.sin(this.spinPhase * 4.5) * 0.35
      : this.selected
        ? 1.1
        : this.hovered
          ? 0.8
          : 0.32;
    this.glowStrength = THREE.MathUtils.damp(
      this.glowStrength,
      targetGlow,
      10,
      dt
    );
    this.coreMat.emissiveIntensity = this.glowStrength;
    this.ringMat.emissiveIntensity = this.glowStrength * 0.75;

    // Subtle rotation of core & orbital ring
    const spinSpeed = this.activeInPipeline ? 1.8 : 0.45;
    this.coreAccent.rotation.y += dt * spinSpeed;
    this.orbitRing.rotation.z -= dt * (this.activeInPipeline ? 1.2 : 0.25);
  }

  override dispose(): void {
    super.dispose();
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
