import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';

import {
  QREE_CONDUITS,
  QREE_LIVE_MISSIONS,
  QREE_NODES,
  type QreeEvalSuiteResult,
  type QreeHealthStatus,
  type QreeLiveMission,
  type QreeLiveRunSummary,
  type QreeMemoryRecord,
  type QreeNodeSpec,
  type QreeStageSnapshot,
} from '../data/qreeArchitecture';
import {
  fetchQreeHealth,
  fetchQreeMemory,
  runDeterministicEvalGate,
  runLiveEvalGate,
  runQreeMissionStream,
  submitHitlDecision,
} from '../services/qreeClient';
import {QreeCommandDeck, type InspectorTab} from '../ui/QreeCommandDeck';
import {FabricNodeMesh} from './FabricNodeMesh';
import {HolographicPlinth} from './HolographicPlinth';
import {SignalFlowSystem} from './SignalFlowSystem';

/**
 * Root XR Blocks application script for the QREE-X ∞ Operational Agent OS.
 * Connects the 3D 7-tier agent fabric and Spatial UI decks directly to the
 * real server-side Gemini multi-model kernel, vector memory, node:vm sandbox,
 * HITL approval gate, and live regression evaluation suite.
 */
export class QreeSpatialLab extends xb.Script {
  private readonly nodeMeshes = new Map<string, FabricNodeMesh>();
  private readonly plinth: HolographicPlinth;
  private readonly signalFlow: SignalFlowSystem;
  private readonly commandDeck: QreeCommandDeck;

  private envTexture: THREE.Texture | null = null;
  private audioCtx: AudioContext | null = null;
  private activeAbortController: AbortController | null = null;

  private health: QreeHealthStatus | null = null;
  private memories: QreeMemoryRecord[] = [];
  private liveRun: QreeLiveRunSummary | null = null;
  private activeStage: QreeStageSnapshot | null = null;
  private evalResult: QreeEvalSuiteResult | null = null;
  private evalRunning = false;

  private selectedNodeId = 'qree-core';
  private explodeFactor = 0.2;
  private routerBias = 0.7;
  private strictHitl = false;
  private muted = false;
  private validatedUiOnce = false;

  constructor() {
    super();
    this.name = 'QREE-X Operational Lab';

    // 1. Grounded holographic plinth at floor level
    this.plinth = new HolographicPlinth(0, -1.65);
    this.add(this.plinth);

    // 2. Build all 11 composite 3D architectural nodes
    const nodesList: FabricNodeMesh[] = [];
    for (const spec of QREE_NODES) {
      const nodeMesh = new FabricNodeMesh(spec, (id) =>
        this.handleNodeSelect(id)
      );
      nodeMesh.setExplodeFactor(this.explodeFactor);
      this.nodeMeshes.set(spec.id, nodeMesh);
      nodesList.push(nodeMesh);
      this.add(nodeMesh);
    }

    // 3. Build curved 3D conduits & instanced telemetry packets
    this.signalFlow = new SignalFlowSystem(QREE_CONDUITS, nodesList);
    this.add(this.signalFlow);

    // 4. Spatial UI Command & Telemetry Decks
    this.commandDeck = new QreeCommandDeck({
      onSelectMission: (mission: QreeLiveMission) =>
        void this.executeMission(mission.goal),
      onExecuteGoal: (goal: string) => void this.executeMission(goal),
      onAbortRun: () => this.abortActiveRun(),
      onRunEvalGate: () => void this.triggerLiveEval(),
      onHitlDecision: (approved: boolean) => void this.sendHitl(approved),
      onResetStandby: () => this.resetStandby(),
      onExplodeChange: (value) => this.setExplodeFactor(value),
      onRouterBiasChange: (value) => {
        this.routerBias = value;
        this.syncVisualAndUIState();
      },
      onStrictHitlChange: (enabled) => {
        this.strictHitl = enabled;
      },
      onMuteChange: (muted) => {
        this.muted = muted;
      },
      onInspectNodeTab: (_tab: InspectorTab) => {
        this.syncVisualAndUIState();
      },
    });
    this.add(this.commandDeck);
  }

  init(): void {
    this.setupLighting();
    this.syncVisualAndUIState();
    void this.refreshBackendState();
  }

  private async refreshBackendState(): Promise<void> {
    try {
      const [health, memories] = await Promise.all([
        fetchQreeHealth(),
        fetchQreeMemory(),
      ]);
      this.health = health;
      this.memories = memories;
      this.syncVisualAndUIState();
    } catch (error) {
      console.warn('Backend telemetry refresh failed:', error);
    }
  }

  private async executeMission(rawGoal: string): Promise<void> {
    const goal = rawGoal.trim() || QREE_LIVE_MISSIONS[0].goal;
    this.abortActiveRun();

    const controller = new AbortController();
    this.activeAbortController = controller;
    this.activeStage = null;
    this.liveRun = {
      runId: 'INIT',
      goal,
      status: 'running',
      startedAt: new Date().toISOString(),
      totalLatencyMs: 0,
      totalTokens: 0,
      riskTier: 'LOW',
      stages: [],
      groundingSources: [],
    };
    this.selectedNodeId = 'qree-core';
    this.commandDeck.setInspectorTab('trace');
    this.syncVisualAndUIState();
    this.playFeedbackTone(540, 0.08);

    try {
      await runQreeMissionStream(
        {
          goal,
          routerBias: this.routerBias,
          strictHitl: this.strictHitl,
        },
        (event) => {
          if (event.type === 'run_started') {
            this.liveRun = event.run;
          } else if (event.type === 'stage') {
            this.liveRun = event.run;
            this.activeStage = event.stage;
            this.selectedNodeId = event.stage.focusNodeId;
            this.playFeedbackTone(560 + event.stage.stageNumber * 45, 0.06);
          } else if (event.type === 'awaiting_hitl') {
            this.liveRun = event.run;
            this.selectedNodeId = 'policy-gate';
            this.commandDeck.setInspectorTab('proof');
            this.playFeedbackTone(440, 0.14);
          } else if (event.type === 'completed') {
            this.liveRun = event.run;
            this.activeStage =
              event.run.stages[event.run.stages.length - 1] ?? this.activeStage;
            this.selectedNodeId = 'deployment-gate';
            this.commandDeck.setInspectorTab('proof');
            this.playFeedbackTone(820, 0.1);
            void this.refreshBackendState();
          } else if (event.type === 'rejected') {
            this.liveRun = event.run;
            this.activeStage =
              event.run.stages[event.run.stages.length - 1] ?? this.activeStage;
            this.selectedNodeId = 'policy-gate';
            this.commandDeck.setInspectorTab('proof');
            this.playFeedbackTone(280, 0.14);
            void this.refreshBackendState();
          } else if (event.type === 'error') {
            this.liveRun = {
              ...(this.liveRun ?? {
                runId: event.runId ?? 'ERR',
                goal,
                startedAt: new Date().toISOString(),
                totalLatencyMs: 0,
                totalTokens: 0,
                riskTier: 'HIGH',
                stages: [],
                groundingSources: [],
              }),
              status: 'error',
              errorMessage: event.message,
            };
            this.playFeedbackTone(220, 0.16);
          }
          this.syncVisualAndUIState();
        },
        controller.signal
      );
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') {
        this.resetStandby();
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.liveRun = {
        ...(this.liveRun ?? {
          runId: 'ERR',
          goal,
          startedAt: new Date().toISOString(),
          totalLatencyMs: 0,
          totalTokens: 0,
          riskTier: 'HIGH',
          stages: [],
          groundingSources: [],
        }),
        status: 'error',
        errorMessage: message,
      };
      this.syncVisualAndUIState();
      this.playFeedbackTone(220, 0.16);
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  private abortActiveRun(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
  }

  private async sendHitl(approved: boolean): Promise<void> {
    if (!this.liveRun || this.liveRun.status !== 'awaiting_hitl') return;
    try {
      await submitHitlDecision(
        this.liveRun.runId,
        approved,
        approved ? 'Signed in Spatial XR Deck' : 'Quarantined in Spatial XR Deck'
      );
      this.playFeedbackTone(approved ? 780 : 300, 0.08);
    } catch (error) {
      if (this.liveRun) {
        this.liveRun = {
          ...this.liveRun,
          status: 'error',
          errorMessage:
            error instanceof Error ? error.message : String(error),
        };
        this.syncVisualAndUIState();
      }
    }
  }

  private async triggerLiveEval(): Promise<void> {
    if (this.evalRunning) return;
    this.evalRunning = true;
    this.selectedNodeId = 'verification-swarm';
    this.commandDeck.setInspectorTab('eval');
    this.syncVisualAndUIState();
    this.playFeedbackTone(600, 0.07);

    try {
      this.evalResult = this.health?.geminiConfigured
        ? await runLiveEvalGate()
        : await runDeterministicEvalGate();
      this.playFeedbackTone(840, 0.1);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.evalResult = {
        suiteId: 'EVAL-ERROR',
        executedAt: new Date().toISOString(),
        modelUsed: 'Server Kernel',
        totalLatencyMs: 0,
        overallPassRate: 0,
        cases: [
          {
            id: 'eval-error',
            name: 'Live Evaluation Request',
            category: 'Kernel',
            passed: false,
            latencyMs: 0,
            score: 0,
            detail: msg,
          },
        ],
      };
      this.playFeedbackTone(220, 0.14);
    } finally {
      this.evalRunning = false;
      this.syncVisualAndUIState();
    }
  }

  private resetStandby(): void {
    this.abortActiveRun();
    this.liveRun = null;
    this.activeStage = null;
    this.selectedNodeId = 'qree-core';
    this.syncVisualAndUIState();
    void this.refreshBackendState();
    this.playFeedbackTone(480, 0.06);
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.45);
    this.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.1);
    keyLight.position.set(2.4, 4.2, 2.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.0;
    keyLight.shadow.camera.right = 2.0;
    keyLight.shadow.camera.top = 2.5;
    keyLight.shadow.camera.bottom = -1.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-2.0, 2.4, -3.6);
    this.add(rimLight);

    const renderer = xb.core.renderer;
    if (renderer && 'render' in renderer && !xb.core.scene.environment) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer as THREE.WebGLRenderer);
        const roomEnv = new RoomEnvironment();
        this.envTexture = pmrem.fromScene(roomEnv, 0.04).texture;
        xb.core.scene.environment = this.envTexture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch {
        // Fallback gracefully if serializer or non-WebGL renderer is active
      }
    }
  }

  private setExplodeFactor(value: number): void {
    this.explodeFactor = THREE.MathUtils.clamp(value, 0, 1);
    for (const node of this.nodeMeshes.values()) {
      node.setExplodeFactor(this.explodeFactor);
    }
  }

  private handleNodeSelect(nodeId: string): void {
    this.selectedNodeId = nodeId;
    this.commandDeck.setInspectorTab('spec');
    this.syncVisualAndUIState();
    this.playFeedbackTone(760, 0.06);
  }

  private syncVisualAndUIState(): void {
    const activeNodes = this.evalRunning
      ? ['verification-swarm', 'policy-gate', 'analysis-agents']
      : this.liveRun?.status === 'awaiting_hitl'
        ? ['policy-gate', 'deployment-gate']
        : this.activeStage?.activeNodes ?? ['qree-core', 'model-fabric', 'memory-fabric', 'tool-fabric'];

    const activeConduits = this.evalRunning
      ? ['analysis-verify', 'verify-policy']
      : this.liveRun?.status === 'awaiting_hitl'
        ? ['verify-policy', 'policy-deploy']
        : this.activeStage?.activeConduits ?? ['core-model', 'core-memory', 'core-tool'];

    const activeSet = new Set(activeNodes);
    const conduitSet = new Set(activeConduits);

    for (const [id, nodeMesh] of this.nodeMeshes.entries()) {
      nodeMesh.setVisualState({
        selected: id === this.selectedNodeId,
        active: activeSet.has(id),
      });
    }

    const focusNode: QreeNodeSpec =
      this.nodeMeshes.get(this.selectedNodeId)?.spec ?? QREE_NODES[0];
    this.signalFlow.setActiveConduits(conduitSet, focusNode.accentColor);

    this.commandDeck.updateState({
      selectedNode: focusNode,
      health: this.health,
      liveRun: this.liveRun,
      activeStage: this.activeStage,
      evalResult: this.evalResult,
      evalRunning: this.evalRunning,
      memories: this.memories,
      routerBias: this.routerBias,
    });
  }

  private playFeedbackTone(freq: number, duration: number): void {
    if (this.muted) return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) this.audioCtx = new AudioCtor();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Ignore audio errors if blocked before user gesture
    }
  }

  onKeyDown(event: xb.KeyEvent): void {
    if (event.code === 'KeyR') {
      this.resetStandby();
    }
  }

  update(): void {
    const dt = Math.min(xb.getDeltaTime(), 0.05);
    this.plinth.update(dt);

    if (!this.validatedUiOnce) {
      const report = xb.ui.validate();
      if (report.ready) {
        this.validatedUiOnce = true;
        if (!report.ok) {
          console.warn('Spatial UI validation issues:', report.issues);
        }
      }
    }
  }

  override dispose(): void {
    super.dispose();
    this.abortActiveRun();
    this.plinth.dispose();
    this.envTexture?.dispose();
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}
