import * as THREE from 'three';

/**
 * Grounded studio architectural plinth and holographic projection dais
 * placed below the QREE-X 3D stack at floor level (y = 0).
 */
export class HolographicPlinth extends THREE.Group {
  private readonly disposables: Array<{dispose: () => void}> = [];
  private outerRing: THREE.Mesh;
  private innerRing: THREE.Mesh;

  constructor(centerX = 0, centerZ = -1.65) {
    super();
    this.name = 'QREE-X Holographic Plinth';
    this.position.set(centerX, 0, centerZ);

    // 1. Soft radial contact shadow on the floor
    const shadowTexture = this.createRadialTexture(
      'rgba(4, 10, 24, 0.72)',
      'rgba(4, 10, 24, 0.0)'
    );
    const shadowGeo = new THREE.PlaneGeometry(1.95, 1.95);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    shadowPlane.xb = {pointerEvents: 'none'};
    this.add(shadowPlane);
    this.disposables.push(shadowTexture, shadowGeo, shadowMat);

    // 2. Stepped lathe pedestal anchored flush at y = 0
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.76, 0.0),
      new THREE.Vector2(0.76, 0.03),
      new THREE.Vector2(0.71, 0.05),
      new THREE.Vector2(0.64, 0.05),
      new THREE.Vector2(0.62, 0.11),
      new THREE.Vector2(0.50, 0.11),
      new THREE.Vector2(0.47, 0.16),
      new THREE.Vector2(0.0, 0.16),
    ];
    const plinthGeo = new THREE.LatheGeometry(profile, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x101828,
      metalness: 0.78,
      roughness: 0.28,
    });
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.receiveShadow = true;
    plinthMesh.castShadow = true;
    plinthMesh.xb = {pointerEvents: 'none'};
    this.add(plinthMesh);
    this.disposables.push(plinthGeo, plinthMat);

    // 3. Calibration dial plate with procedural radial tick texture
    const dialTex = this.createCalibrationDialTexture();
    const dialGeo = new THREE.CircleGeometry(0.46, 48);
    const dialMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: 0.42,
      metalness: 0.35,
      emissive: 0x0ea5e9,
      emissiveMap: dialTex,
      emissiveIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const dialMesh = new THREE.Mesh(dialGeo, dialMat);
    dialMesh.rotation.x = -Math.PI / 2;
    dialMesh.position.y = 0.162;
    dialMesh.xb = {pointerEvents: 'none'};
    this.add(dialMesh);
    this.disposables.push(dialTex, dialGeo, dialMat);

    // 4. Outer rotating calibration ring
    const outerRingGeo = new THREE.RingGeometry(0.56, 0.59, 64);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    this.outerRing.rotation.x = -Math.PI / 2;
    this.outerRing.position.y = 0.18;
    this.outerRing.xb = {pointerEvents: 'none'};
    this.add(this.outerRing);
    this.disposables.push(outerRingGeo, outerRingMat);

    // 5. Inner counter-rotating ring
    const innerRingGeo = new THREE.TorusGeometry(0.36, 0.006, 12, 64);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.8,
    });
    this.innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    this.innerRing.rotation.x = Math.PI / 2;
    this.innerRing.position.y = 0.24;
    this.innerRing.xb = {pointerEvents: 'none'};
    this.add(this.innerRing);
    this.disposables.push(innerRingGeo, innerRingMat);

    // 6. Subtle projection cone glow
    const beamGeo = new THREE.CylinderGeometry(0.46, 0.34, 0.38, 32, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = 0.36;
    beamMesh.xb = {pointerEvents: 'none'};
    this.add(beamMesh);
    this.disposables.push(beamGeo, beamMat);
  }

  update(dt: number): void {
    this.outerRing.rotation.z += dt * 0.18;
    this.innerRing.rotation.z -= dt * 0.26;
  }

  private createRadialTexture(innerColor: string, outerColor: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createCalibrationDialTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#09111f';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    for (const r of [64, 124, 184, 232]) {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const major = i % 4 === 0;
      const r1 = major ? 196 : 210;
      const r2 = 228;
      ctx.strokeStyle = major
        ? 'rgba(34, 211, 238, 0.78)'
        : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = major ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(angle) * r1, 256 + Math.sin(angle) * r1);
      ctx.lineTo(256 + Math.cos(angle) * r2, 256 + Math.sin(angle) * r2);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  dispose(): void {
    for (const item of this.disposables) {
      item.dispose();
    }
  }
}
