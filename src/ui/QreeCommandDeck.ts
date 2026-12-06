import * as xb from 'xrblocks';

import {
  QREE_BENCHMARK_TARGETS,
  QREE_FRONTIER_CAPABILITIES,
  QREE_LIVE_MISSIONS,
  QREE_OSS_ECOSYSTEM,
  QREE_ROADMAP_VERSIONS,
  type QreeEvalSuiteResult,
  type QreeHealthStatus,
  type QreeLiveMission,
  type QreeLiveRunSummary,
  type QreeMemoryRecord,
  type QreeNodeSpec,
  type QreeStageSnapshot,
} from '../data/qreeArchitecture';

export type InspectorTab = 'spec' | 'trace' | 'proof' | 'eval';

export interface CommandDeckCallbacks {
  onSelectMission: (mission: QreeLiveMission) => void;
  onExecuteGoal: (goal: string) => void;
  onAbortRun: () => void;
  onRunEvalGate: () => void;
  onHitlDecision: (approved: boolean) => void;
  onResetStandby: () => void;
  onExplodeChange: (value: number) => void;
  onRouterBiasChange: (value: number) => void;
  onStrictHitlChange: (enabled: boolean) => void;
  onMuteChange: (muted: boolean) => void;
  onInspectNodeTab: (tab: InspectorTab) => void;
}

const SUBGROUP_BG = 'rgba(225, 226, 232, 0.04)';
const ACTIVE_BTN_BG = '#0284c7';
const INACTIVE_BTN_BG = 'rgba(225, 226, 232, 0.08)';
const APPROVE_BTN_BG = '#16a34a';
const REJECT_BTN_BG = '#dc2626';
const MUTED_TEXT = '#94a3b8';
const BODY_TEXT = '#e2e8f0';

/**
 * Spatial UI command & telemetry decks built strictly from XR Blocks semantic UI
 * components driving real server-side QREE-X execution, HITL gates, and evals.
 */
export class QreeCommandDeck extends xb.Script {
  private readonly callbacks: CommandDeckCallbacks;

  readonly commandCard: xb.UICard;
  readonly inspectorCard: xb.UICard;
  readonly statusOverlay: xb.UIOverlay;

  private readonly missionButtons = new Map<string, xb.UIButton>();
  private readonly goalInput: xb.UITextInput;
  private readonly executeButton: xb.UIButton;
  private readonly evalButton: xb.UIButton;
  private readonly resetButton: xb.UIButton;
  private readonly hitlRow: xb.UIPanel;
  private readonly approveButton: xb.UIButton;
  private readonly rejectButton: xb.UIButton;

  private readonly explodeValueText: xb.UIText;
  private readonly routerBiasText: xb.UIText;
  private readonly commandBadge: xb.UIText;

  private readonly overlayTitle: xb.UIText;
  private readonly overlaySubtitle: xb.UIText;

  private readonly inspectorTitle: xb.UIText;
  private readonly inspectorSubtitle: xb.UIText;
  private readonly tabButtons = new Map<InspectorTab, xb.UIButton>();

  // Spec tab
  private readonly specBodyText: xb.UIText;
  private readonly specMetaText: xb.UIText;
  private readonly specModulesText: xb.UIText;
  private readonly specOssText: xb.UIText;
  private readonly specSection: xb.UIPanel;

  // Trace tab (Live SSE telemetry)
  private readonly traceStageText: xb.UIText;
  private readonly traceRouterText: xb.UIText;
  private readonly traceConfidenceText: xb.UIText;
  private readonly traceEventsText: xb.UIText;
  private readonly traceSection: xb.UIPanel;

  // Proof tab (Real Deliverable + Grounding URLs + Sandbox + Judge)
  private readonly proofOutputText: xb.UIText;
  private readonly proofGraphText: xb.UIText;
  private readonly proofGroundingText: xb.UIText;
  private readonly proofSandboxText: xb.UIText;
  private readonly proofJudgeText: xb.UIText;
  private readonly proofSection: xb.UIPanel;

  // Eval & Memory tab (Real 4-Probe Eval + Real Memory Vectors + Targets)
  private readonly evalResultText: xb.UIText;
  private readonly memoryStoreText: xb.UIText;
  private readonly evalTargetsText: xb.UIText;
  private readonly evalSection: xb.UIPanel;

  private readonly inspectorScroll: xb.UIScrollView;

  private activeTab: InspectorTab = 'spec';
  private activeMissionId: string = QREE_LIVE_MISSIONS[0].id;
  private currentGoal: string = QREE_LIVE_MISSIONS[0].goal;

  constructor(callbacks: CommandDeckCallbacks) {
    super();
    this.callbacks = callbacks;
    this.name = 'QREE-X Operational Command Deck';

    // ------------------------------------------------------------------
    // 1. Compact View-Space Status Overlay (top-center, non-blocking)
    // ------------------------------------------------------------------
    this.overlayTitle = new xb.UIText({
      text: 'QREE-X ∞ • OPERATIONAL KERNEL',
      pointerEvents: 'none',
      style: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#38bdf8',
        textAlign: 'center',
      },
    });
    this.overlaySubtitle = new xb.UIText({
      text: 'Checking backend runtime...',
      pointerEvents: 'none',
      style: {
        fontSize: 13,
        color: '#cbd5e1',
        textAlign: 'center',
      },
    });
    this.statusOverlay = new xb.UIOverlay({
      pointerEvents: 'none',
      style: {
        width: 580,
        position: 'absolute',
        top: 16,
        left: '50%',
        transform: {translateX: '-50%'},
        padding: 10,
        paddingLeft: 18,
        paddingRight: 18,
        borderRadius: 14,
        backgroundColor: 'rgba(10, 15, 28, 0.88)',
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.35)',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 2,
      },
      children: [this.overlayTitle, this.overlaySubtitle],
    });
    this.add(this.statusOverlay);

    // ------------------------------------------------------------------
    // 2. Left World-Space Card: Real Live Command & Execution Deck
    // ------------------------------------------------------------------
    this.goalInput = new xb.UITextInput({
      ariaLabel: 'Custom QREE-X mission goal',
      value: QREE_LIVE_MISSIONS[0].goal,
      placeholder: 'Enter any real research, coding, math, or security goal...',
      multiline: true,
      maxLength: 2000,
      style: {
        width: '100%',
        minHeight: 68,
        padding: 10,
        borderRadius: 10,
        backgroundColor: 'rgba(2, 6, 23, 0.72)',
        color: '#f8fafc',
        fontSize: 13,
      },
      onInput: (val) => {
        this.currentGoal = val;
      },
      onSubmit: (val) => {
        this.currentGoal = val;
        this.callbacks.onExecuteGoal(val);
      },
    });

    const missionRow1 = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: QREE_LIVE_MISSIONS.slice(0, 2).map((m) => this.makeMissionBtn(m)),
    });
    const missionRow2 = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: QREE_LIVE_MISSIONS.slice(2, 4).map((m) => this.makeMissionBtn(m)),
    });

    this.commandBadge = new xb.UIText({
      text: QREE_LIVE_MISSIONS[0].command,
      style: {
        width: '100%',
        padding: 8,
        borderRadius: 10,
        backgroundColor: 'rgba(2, 6, 23, 0.65)',
        fontSize: 12,
        color: '#38bdf8',
        textAlign: 'center',
      },
    });

    this.executeButton = new xb.UIButton({
      label: 'Execute',
      icon: 'play_arrow',
      style: {flexGrow: 1, flexBasis: 0},
      onClick: () => {
        if (this.executeButton.label === 'Abort') {
          this.callbacks.onAbortRun();
        } else {
          this.callbacks.onExecuteGoal(this.goalInput.value || this.currentGoal);
        }
      },
    });
    this.evalButton = new xb.UIButton({
      label: 'Live Eval',
      icon: 'verified_user',
      style: {
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: INACTIVE_BTN_BG,
        color: BODY_TEXT,
      },
      onClick: () => this.callbacks.onRunEvalGate(),
    });
    this.resetButton = new xb.UIButton({
      label: 'Standby',
      icon: 'restart_alt',
      style: {
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: INACTIVE_BTN_BG,
        color: BODY_TEXT,
      },
      onClick: () => this.callbacks.onResetStandby(),
    });

    this.approveButton = new xb.UIButton({
      label: 'Approve Release',
      icon: 'check_circle',
      style: {
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: APPROVE_BTN_BG,
        color: '#ffffff',
      },
      onClick: () => this.callbacks.onHitlDecision(true),
    });
    this.rejectButton = new xb.UIButton({
      label: 'Reject',
      icon: 'cancel',
      style: {
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: REJECT_BTN_BG,
        color: '#ffffff',
      },
      onClick: () => this.callbacks.onHitlDecision(false),
    });
    this.hitlRow = new xb.UIPanel({
      visible: false,
      style: {width: '100%', flexDirection: 'row', gap: 8},
      children: [this.approveButton, this.rejectButton],
    });

    this.routerBiasText = new xb.UIText({
      text: 'Balanced (70%)',
      style: {fontSize: 13, fontWeight: 'bold', color: '#818cf8'},
    });
    const routerSlider = new xb.UISlider({
      ariaLabel: 'Model Router Accuracy vs Cost Priority',
      min: 0,
      max: 100,
      step: 5,
      value: 70,
      style: {width: '100%', height: 24},
      onInput: (val) => {
        const label =
          val >= 75
            ? `Deep Reason (${val}%)`
            : val <= 30
              ? `Fast Lite (${val}%)`
              : `Balanced (${val}%)`;
        this.routerBiasText.text = label;
        this.callbacks.onRouterBiasChange(val / 100);
      },
    });

    this.explodeValueText = new xb.UIText({
      text: '20%',
      style: {fontSize: 13, fontWeight: 'bold', color: '#2dd4bf'},
    });
    const explodeSlider = new xb.UISlider({
      ariaLabel: 'Explode 3D Architecture Layers',
      min: 0,
      max: 100,
      step: 5,
      value: 20,
      style: {width: '100%', height: 24},
      onInput: (val) => {
        this.explodeValueText.text = `${val}%`;
        this.callbacks.onExplodeChange(val / 100);
      },
    });

    const strictHitlToggle = new xb.UIToggle({
      ariaLabel: 'Strict HITL Approval Gate',
      checked: false,
      onChange: (checked) => this.callbacks.onStrictHitlChange(checked),
    });
    const soundToggle = new xb.UIToggle({
      ariaLabel: 'Audio Feedback',
      checked: true,
      onChange: (checked) => this.callbacks.onMuteChange(!checked),
    });

    this.commandCard = new xb.UICard({
      size: {width: 0.58, height: 'auto'},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 16,
      },
      children: [
        this.buildHeader('hub', 'QREE-X ∞', 'Live Server-Side Agent OS'),
        new xb.UIText({
          text: 'MISSION GOAL (EDIT OR LAUNCH PRESET)',
          style: {fontSize: 11, fontWeight: 'bold', color: MUTED_TEXT},
        }),
        this.goalInput,
        missionRow1,
        missionRow2,
        this.commandBadge,
        new xb.UIPanel({
          style: {width: '100%', flexDirection: 'row', gap: 8},
          children: [this.executeButton, this.evalButton, this.resetButton],
        }),
        this.hitlRow,
        new xb.UIPanel({
          style: {
            width: '100%',
            padding: 10,
            borderRadius: 12,
            backgroundColor: SUBGROUP_BG,
            flexDirection: 'column',
            gap: 6,
          },
          children: [
            new xb.UIPanel({
              style: {
                width: '100%',
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              },
              children: [
                new xb.UIText({
                  text: 'Router Policy',
                  style: {fontSize: 13, color: BODY_TEXT},
                }),
                this.routerBiasText,
              ],
            }),
            routerSlider,
            new xb.UIPanel({
              style: {
                width: '100%',
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              },
              children: [
                new xb.UIText({
                  text: 'Explode 3D Layers',
                  style: {fontSize: 13, color: BODY_TEXT},
                }),
                this.explodeValueText,
              ],
            }),
            explodeSlider,
          ],
        }),
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingLeft: 4,
            paddingRight: 4,
          },
          children: [
            new xb.UIPanel({
              style: {flexDirection: 'row', alignItems: 'center', gap: 8},
              children: [
                new xb.UIText({
                  text: 'Strict HITL',
                  style: {fontSize: 13, color: BODY_TEXT},
                }),
                strictHitlToggle,
              ],
            }),
            new xb.UIPanel({
              style: {flexDirection: 'row', alignItems: 'center', gap: 8},
              children: [
                new xb.UIText({
                  text: 'Audio',
                  style: {fontSize: 13, color: BODY_TEXT},
                }),
                soundToggle,
              ],
            }),
          ],
        }),
        new xb.UIExitButton(),
      ],
    });
    this.commandCard.name = 'QREE-X Operational Command Card';
    this.commandCard.position.set(-0.96, 1.40, -1.26);
    this.commandCard.rotation.y = 0.44;
    this.add(this.commandCard);

    // ------------------------------------------------------------------
    // 3. Right World-Space Card: Live Telemetry, Proof & Eval Inspector
    // ------------------------------------------------------------------
    this.inspectorTitle = new xb.UIText({
      text: 'QREE-X CORE',
      style: {fontSize: 21, fontWeight: 'bold', color: '#f8fafc'},
    });
    this.inspectorSubtitle = new xb.UIText({
      text: 'TIER 0 (CORE)  •  RISK: MEDIUM',
      style: {fontSize: 13, color: '#38bdf8'},
    });

    const tabRow = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'row', gap: 6},
      children: [
        this.makeTabBtn('spec', 'Spec', 'memory'),
        this.makeTabBtn('trace', 'Trace', 'timeline'),
        this.makeTabBtn('proof', 'Proof', 'fact_check'),
        this.makeTabBtn('eval', 'Eval', 'analytics'),
      ],
    });

    // Spec section
    this.specBodyText = new xb.UIText({
      text: '',
      style: {
        width: '100%',
        fontSize: 14,
        lineHeight: 1.35,
        color: BODY_TEXT,
        whiteSpace: 'pre-line',
      },
    });
    this.specMetaText = new xb.UIText({
      text: '',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(14, 165, 233, 0.12)',
        fontSize: 13,
        lineHeight: 1.35,
        color: '#bae6fd',
        whiteSpace: 'pre-line',
      },
    });
    this.specModulesText = new xb.UIText({
      text: '',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: SUBGROUP_BG,
        fontSize: 13,
        lineHeight: 1.4,
        color: '#cbd5e1',
        whiteSpace: 'pre-line',
      },
    });
    this.specOssText = new xb.UIText({
      text: `FRONTIER CAPABILITIES\n${QREE_FRONTIER_CAPABILITIES.join('\n')}\n\n2026 OSS BUILDING BLOCKS\n${QREE_OSS_ECOSYSTEM.map((item) => `• [${item.layer}] ${item.repo}`).join('\n')}`,
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(168, 85, 247, 0.10)',
        fontSize: 12,
        lineHeight: 1.4,
        color: '#e9d5ff',
        whiteSpace: 'pre-line',
      },
    });
    this.specSection = new xb.UIPanel({
      style: {width: '100%', flexDirection: 'column', gap: 10},
      children: [
        this.specBodyText,
        this.specMetaText,
        this.specModulesText,
        this.specOssText,
      ],
    });

    // Trace section (Live SSE)
    this.traceStageText = new xb.UIText({
      text: 'Kernel standing by. Click Execute or choose a Live Mission to run the 5-stage server pipeline.',
      style: {
        width: '100%',
        fontSize: 14,
        lineHeight: 1.35,
        color: BODY_TEXT,
        whiteSpace: 'pre-line',
      },
    });
    this.traceRouterText = new xb.UIText({
      text: 'MODEL ROUTER\nWaiting for live run...',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(129, 140, 248, 0.12)',
        fontSize: 13,
        lineHeight: 1.35,
        color: '#c7d2fe',
        whiteSpace: 'pre-line',
      },
    });
    this.traceConfidenceText = new xb.UIText({
      text: 'VERIFIED CONFIDENCE VECTOR\nPopulated by Stage 4 Independent Critic.',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(251, 191, 36, 0.10)',
        fontSize: 13,
        lineHeight: 1.35,
        color: '#fde68a',
        whiteSpace: 'pre-line',
      },
    });
    this.traceEventsText = new xb.UIText({
      text: 'FLIGHT RECORDER\nNo live stages emitted yet.',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(2, 6, 23, 0.65)',
        fontSize: 12,
        lineHeight: 1.4,
        color: '#94a3b8',
        whiteSpace: 'pre-line',
      },
    });
    this.traceSection = new xb.UIPanel({
      visible: false,
      style: {width: '100%', flexDirection: 'column', gap: 10},
      children: [
        this.traceStageText,
        this.traceRouterText,
        this.traceConfidenceText,
        this.traceEventsText,
      ],
    });

    // Proof section (Real Grounding URLs, Sandbox Code/Stdout, Judge, Deliverable)
    this.proofOutputText = new xb.UIText({
      text: 'LIVE DELIVERABLE\nRun a mission to generate real grounded output & verification proof.',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(14, 165, 233, 0.10)',
        fontSize: 13,
        lineHeight: 1.4,
        color: '#e0f2fe',
        whiteSpace: 'pre-line',
      },
    });
    this.proofGraphText = new xb.UIText({
      text: 'COMPILED QREE DAG\nWaiting for Stage 2 Goal-to-Graph compilation...',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: SUBGROUP_BG,
        fontSize: 12,
        lineHeight: 1.4,
        color: '#cbd5e1',
        whiteSpace: 'pre-line',
      },
    });
    this.proofGroundingText = new xb.UIText({
      text: 'LIVE GOOGLE SEARCH GROUNDING\nNo web citations captured yet.',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(52, 211, 153, 0.10)',
        fontSize: 12,
        lineHeight: 1.4,
        color: '#a7f3d0',
        whiteSpace: 'pre-line',
      },
    });
    this.proofSandboxText = new xb.UIText({
      text: 'ISOLATED NODE:VM SANDBOX PROOF\nNot invoked yet.',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(96, 165, 250, 0.10)',
        fontSize: 12,
        lineHeight: 1.4,
        color: '#bfdbfe',
        whiteSpace: 'pre-line',
      },
    });
    this.proofJudgeText = new xb.UIText({
      text: 'INDEPENDENT VERIFICATION SWARM\nAwaiting Stage 4 audit...',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(251, 191, 36, 0.10)',
        fontSize: 12,
        lineHeight: 1.4,
        color: '#fde68a',
        whiteSpace: 'pre-line',
      },
    });
    this.proofSection = new xb.UIPanel({
      visible: false,
      style: {width: '100%', flexDirection: 'column', gap: 10},
      children: [
        this.proofOutputText,
        this.proofJudgeText,
        this.proofGroundingText,
        this.proofSandboxText,
        this.proofGraphText,
      ],
    });

    // Eval & Memory section
    this.evalResultText = new xb.UIText({
      text: 'LIVE 4-PROBE REGRESSION & RED-TEAM SUITE\nClick "Live Eval" on the left deck to execute real probes against the server.',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(56, 189, 248, 0.10)',
        fontSize: 13,
        lineHeight: 1.4,
        color: '#bae6fd',
        whiteSpace: 'pre-line',
      },
    });
    this.memoryStoreText = new xb.UIText({
      text: 'VECTOR & FAILURE MEMORY\nLoading stored records...',
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: SUBGROUP_BG,
        fontSize: 12,
        lineHeight: 1.4,
        color: '#cbd5e1',
        whiteSpace: 'pre-line',
      },
    });
    this.evalTargetsText = new xb.UIText({
      text: `ENFORCEMENT TARGETS\n${QREE_BENCHMARK_TARGETS.map((b) => `• ${b.dimension}: ${b.target} (${b.enforcement})`).join('\n')}\n\nTRAJECTORY\n${QREE_ROADMAP_VERSIONS.map((v, i) => `${i + 1}. ${v}`).join('\n')}`,
      style: {
        width: '100%',
        padding: 12,
        borderRadius: 10,
        backgroundColor: 'rgba(45, 212, 191, 0.08)',
        fontSize: 12,
        lineHeight: 1.4,
        color: '#99f6e4',
        whiteSpace: 'pre-line',
      },
    });
    this.evalSection = new xb.UIPanel({
      visible: false,
      style: {width: '100%', flexDirection: 'column', gap: 10},
      children: [this.evalResultText, this.memoryStoreText, this.evalTargetsText],
    });

    this.inspectorScroll = new xb.UIScrollView({
      ariaLabel: 'QREE-X Telemetry Inspector Details',
      style: {
        width: '100%',
        flexGrow: 1,
        flexBasis: 0,
        minHeight: 220,
        gap: 10,
      },
      children: [
        this.specSection,
        this.traceSection,
        this.proofSection,
        this.evalSection,
      ],
    });

    this.inspectorCard = new xb.UICard({
      size: {width: 0.64, height: 0.76},
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 16,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'column',
            gap: 2,
          },
          children: [this.inspectorTitle, this.inspectorSubtitle],
        }),
        tabRow,
        this.inspectorScroll,
      ],
    });
    this.inspectorCard.name = 'QREE-X Live Inspector Card';
    this.inspectorCard.position.set(0.96, 1.40, -1.26);
    this.inspectorCard.rotation.y = -0.44;
    this.add(this.inspectorCard);
  }

  private buildHeader(icon: string, title: string, subtitle: string): xb.UIPanel {
    return new xb.UIPanel({
      style: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: 42,
            height: 42,
            borderRadius: 12,
            backgroundColor: 'rgba(56, 189, 248, 0.16)',
            justifyContent: 'center',
            alignItems: 'center',
            flexShrink: 0,
          },
          children: [
            new xb.UIIcon({
              icon,
              style: {width: 24, height: 24, color: '#38bdf8'},
            }),
          ],
        }),
        new xb.UIPanel({
          style: {
            flexGrow: 1,
            flexDirection: 'column',
            gap: 2,
          },
          children: [
            new xb.UIText({
              text: title,
              style: {fontSize: 21, fontWeight: 'bold', color: '#f8fafc'},
            }),
            new xb.UIText({
              text: subtitle,
              style: {fontSize: 12, color: MUTED_TEXT},
            }),
          ],
        }),
      ],
    });
  }

  private makeMissionBtn(mission: QreeLiveMission): xb.UIButton {
    const btn = new xb.UIButton({
      label: mission.shortName,
      icon: mission.icon,
      style: {
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: INACTIVE_BTN_BG,
        color: BODY_TEXT,
      },
      onClick: () => {
        this.activeMissionId = mission.id;
        this.currentGoal = mission.goal;
        this.goalInput.value = mission.goal;
        this.commandBadge.text = mission.command;
        this.callbacks.onSelectMission(mission);
      },
    });
    this.missionButtons.set(mission.id, btn);
    return btn;
  }

  private makeTabBtn(
    tab: InspectorTab,
    label: string,
    icon: string
  ): xb.UIButton {
    const btn = new xb.UIButton({
      label,
      icon,
      style: {
        flexGrow: 1,
        flexBasis: 0,
        backgroundColor: tab === 'spec' ? ACTIVE_BTN_BG : INACTIVE_BTN_BG,
        color: '#f8fafc',
      },
      onClick: () => {
        this.setInspectorTab(tab);
        this.callbacks.onInspectNodeTab(tab);
      },
    });
    this.tabButtons.set(tab, btn);
    return btn;
  }

  setInspectorTab(tab: InspectorTab): void {
    this.activeTab = tab;
    this.specSection.visible = tab === 'spec';
    this.traceSection.visible = tab === 'trace';
    this.proofSection.visible = tab === 'proof';
    this.evalSection.visible = tab === 'eval';
    this.inspectorScroll.scrollTo(0);

    for (const [key, btn] of this.tabButtons.entries()) {
      btn.style.backgroundColor =
        key === tab ? ACTIVE_BTN_BG : INACTIVE_BTN_BG;
    }
  }

  updateState(params: {
    selectedNode: QreeNodeSpec;
    health: QreeHealthStatus | null;
    liveRun: QreeLiveRunSummary | null;
    activeStage: QreeStageSnapshot | null;
    evalResult: QreeEvalSuiteResult | null;
    evalRunning: boolean;
    memories: QreeMemoryRecord[];
    routerBias: number;
  }): void {
    const {
      selectedNode,
      health,
      liveRun,
      activeStage,
      evalResult,
      evalRunning,
      memories,
      routerBias,
    } = params;

    for (const [id, btn] of this.missionButtons.entries()) {
      btn.style.backgroundColor =
        id === this.activeMissionId ? ACTIVE_BTN_BG : INACTIVE_BTN_BG;
    }

    const isRunning = liveRun?.status === 'running';
    const isHitl = liveRun?.status === 'awaiting_hitl';
    this.executeButton.label = isRunning ? 'Abort' : 'Execute';
    this.executeButton.icon = isRunning ? 'stop' : 'play_arrow';
    this.executeButton.disabled = isHitl;
    this.evalButton.disabled = evalRunning || isRunning;
    this.evalButton.label = evalRunning ? 'Evaluating...' : 'Live Eval';
    this.hitlRow.visible = Boolean(isHitl);

    // Top View-Space Overlay
    if (liveRun?.status === 'error') {
      this.overlayTitle.text = 'QREE-X ∞ • EXECUTION ERROR';
      this.overlayTitle.style.color = '#fb7185';
      this.overlaySubtitle.text = liveRun.errorMessage ?? 'Upstream kernel error.';
    } else if (isHitl) {
      this.overlayTitle.text = `QREE-X ∞ • PAUSED AT HITL GATE (${liveRun.riskTier})`;
      this.overlayTitle.style.color = '#fbbf24';
      this.overlaySubtitle.text =
        liveRun.hitlReason ?? 'Operator approval required on Left Command Card.';
    } else if (isRunning && activeStage) {
      this.overlayTitle.text = `QREE-X ∞ • LIVE STAGE ${activeStage.stageNumber}/5`;
      this.overlayTitle.style.color = '#38bdf8';
      this.overlaySubtitle.text = `${activeStage.title}  |  ${activeStage.router.selectedModel}`;
    } else if (liveRun?.status === 'completed') {
      const shortHash = liveRun.reproducibilityHash?.slice(0, 16) ?? 'DONE';
      const rgTag = liveRun.realityGate ? ` • ${liveRun.realityGate.status}` : '';
      this.overlayTitle.text = `QREE-X ∞ • SIGNED RELEASE #${shortHash}${rgTag}`;
      this.overlayTitle.style.color = '#34d399';
      this.overlaySubtitle.text = `${liveRun.totalLatencyMs}ms • ${liveRun.totalTokens} tokens • Risk ${liveRun.riskTier}`;
    } else if (liveRun?.status === 'rejected') {
      this.overlayTitle.text = 'QREE-X ∞ • QUARANTINED BY HITL';
      this.overlayTitle.style.color = '#fb7185';
      this.overlaySubtitle.text = liveRun.hitlDecisionNote ?? 'Rejected at policy gate.';
    } else {
      this.overlayTitle.text = 'QREE-X ∞ • OPERATIONAL KERNEL STANDBY';
      this.overlayTitle.style.color = '#38bdf8';
      if (health) {
        const aiTag = health.geminiConfigured
          ? 'Gemini Ready'
          : 'GEMINI_API_KEY Unset';
        const crossTag = health.openaiConfigured ? '+ OpenAI Judge' : '';
        this.overlaySubtitle.text = `${aiTag} ${crossTag} • ${health.sandboxEngine} • ${health.memoryVectorsCount} Vectors`;
      } else {
        this.overlaySubtitle.text = 'Ready for live execution. Click any 3D module to inspect.';
      }
    }

    // Inspector Header
    if (this.activeTab === 'spec') {
      this.inspectorTitle.text = selectedNode.title;
      this.inspectorSubtitle.text = `TIER ${selectedNode.tierIndex} (${selectedNode.layer.toUpperCase()})  •  RISK: ${selectedNode.riskTier}`;
      this.inspectorSubtitle.style.color = selectedNode.accentHex;
    } else if (this.activeTab === 'trace') {
      this.inspectorTitle.text = liveRun
        ? `${liveRun.runId} • ${liveRun.status.toUpperCase()}`
        : 'LIVE TELEMETRY TRACE';
      this.inspectorSubtitle.text = activeStage
        ? `STAGE ${activeStage.stageNumber}/5 • ${activeStage.executionMode} • Risk ${activeStage.riskTier}`
        : 'Waiting for execution stream...';
      this.inspectorSubtitle.style.color = '#38bdf8';
    } else if (this.activeTab === 'proof') {
      this.inspectorTitle.text = 'VERIFIED EXECUTION PROOF';
      this.inspectorSubtitle.text = liveRun?.reproducibilityHash
        ? `SHA-256 #${liveRun.reproducibilityHash.slice(0, 16)} • ${liveRun.realityGate?.status ?? 'SEALED'} • ${liveRun.groundingSources.length} URLs`
        : 'Deliverable, Search Citations, Sandbox, Reality Gate & Critic';
      this.inspectorSubtitle.style.color = '#34d399';
    } else {
      this.inspectorTitle.text = 'LIVE EVAL GATE & MEMORY';
      this.inspectorSubtitle.text = evalResult
        ? `Pass Rate ${evalResult.overallPassRate}% (${evalResult.totalLatencyMs}ms)`
        : `${memories.length} Stored Vector Memories`;
      this.inspectorSubtitle.style.color = '#2dd4bf';
    }

    // Populate Spec Tab
    this.specBodyText.text = selectedNode.roleSummary;
    this.specMetaText.text = `ARCHITECTURAL INVARIANT\n${selectedNode.separationPrinciple}\n\nRuntime Profile: ${selectedNode.defaultModelProfile}`;
    this.specModulesText.text =
      `SUB-MODULES\n• ${selectedNode.submodules.join('\n• ')}\n\nPROTOCOLS & ADAPTERS\n• ${selectedNode.protocolsOrAdapters.join('\n• ')}\n\nOSS BUILDING BLOCKS\n• ${selectedNode.ossBuildingBlocks.join('\n• ')}`;

    // Populate Live Trace Tab
    const effectiveAcc = Math.round(routerBias * 100);
    const effectiveCost = 100 - effectiveAcc;
    if (liveRun?.status === 'error') {
      this.traceStageText.text = `ERROR: ${liveRun.errorMessage ?? 'Execution failed'}`;
      this.traceRouterText.text = 'Run halted cleanly; errors are never masked with mock outputs.';
    } else if (activeStage) {
      this.traceStageText.text = `STAGE ${activeStage.stageNumber}: ${activeStage.title}\n${activeStage.summary}`;
      this.traceRouterText.text =
        `MODEL ROUTER TELEMETRY\nProvider: ${activeStage.router.selectedProvider}\nModel: ${activeStage.router.selectedModel}${
          activeStage.router.thinkingLevel ? ` (Thinking: ${activeStage.router.thinkingLevel})` : ''
        }\nPolicy Bias: Accuracy ${effectiveAcc}% / Cost ${effectiveCost}%\nMeasured: ${activeStage.router.latencyMs ?? 0}ms | Tokens: ${activeStage.router.tokensUsed ?? 0}\nRationale: ${activeStage.router.rationale}`;
      this.traceConfidenceText.text =
        `CONFIDENCE VECTOR\nComposite: ${Math.round(activeStage.confidence.overall * 100)}% | Evidence: ${Math.round(activeStage.confidence.evidence * 100)}% | Reasoning: ${Math.round(activeStage.confidence.reasoning * 100)}%\nFreshness: ${Math.round(activeStage.confidence.freshness * 100)}% | Reproducibility: ${Math.round(activeStage.confidence.reproducibility * 100)}%\nEvidence Class: ${activeStage.evidenceClass} | Risk: ${activeStage.riskTier}`;

      const allTrace = liveRun
        ? liveRun.stages.flatMap((s) => [`[S${s.stageNumber}] ${s.title}`, ...s.traceLog])
        : activeStage.traceLog;
      this.traceEventsText.text = `REAL FLIGHT RECORDER\n${allTrace.join('\n')}\n\nMEMORY WRITES\n• ${activeStage.memoryWrites.join('\n• ')}`;
    } else {
      this.traceStageText.text =
        'Kernel ready. Edit the goal or press a Live Mission button to run the real server-side 5-stage pipeline.';
      this.traceRouterText.text = `ROUTER STANDBY\nCurrent Policy Bias: Accuracy ${effectiveAcc}% / Cost ${effectiveCost}%`;
      this.traceConfidenceText.text =
        'CONFIDENCE VECTOR\nMeasured during Stage 4 Verification Swarm.';
      this.traceEventsText.text =
        'FLIGHT RECORDER\nAwaiting first live SSE event stream.';
    }

    // Populate Proof Tab
    if (liveRun) {
      const deliverable =
        liveRun.finalDeliverable ||
        (liveRun.status === 'running'
          ? 'Synthesizing grounded deliverable on server...'
          : liveRun.errorMessage || 'No deliverable produced.');
      this.proofOutputText.text = `LIVE DELIVERABLE (${liveRun.status.toUpperCase()})\n${deliverable.slice(0, 1400)}${deliverable.length > 1400 ? '...' : ''}`;

      const graphStage = liveRun.stages.find((s) => s.compiledGraph);
      if (graphStage?.compiledGraph) {
        const g = graphStage.compiledGraph;
        this.proofGraphText.text =
          `COMPILED QREE DAG (${g.checkpointId})\n` +
          g.nodes.map((n) => `• ${n.id}: [${n.agentCluster}] -> ${n.tool}`).join('\n') +
          `\nEdges: ${g.edges.map(([a, b]) => `${a}->${b}`).join(', ')}`;
      }

      if (liveRun.groundingSources.length > 0) {
        this.proofGroundingText.text =
          `LIVE GOOGLE SEARCH GROUNDING (${liveRun.groundingSources.length} SOURCES)\n` +
          liveRun.groundingSources
            .slice(0, 8)
            .map((s, idx) => `${idx + 1}. ${s.title}\n   ${s.uri}`)
            .join('\n');
      } else {
        this.proofGroundingText.text =
          'LIVE GOOGLE SEARCH GROUNDING\nNo web search sources invoked for this run.';
      }

      if (liveRun.sandboxExecution) {
        const sb = liveRun.sandboxExecution;
        this.proofSandboxText.text =
          `ISOLATED NODE:VM SANDBOX (${sb.exitOk ? 'PASS' : 'FAIL'} • ${sb.durationMs}ms${sb.repairedAfterFailure ? ' • SELF-HEALED' : ''})\n` +
          `RESULT JSON:\n${sb.resultJson.slice(0, 480)}\n` +
          (sb.stdout ? `STDOUT:\n${sb.stdout.slice(0, 320)}\n` : '') +
          (sb.error ? `ERROR: ${sb.error}\n` : '') +
          `CODE:\n${sb.code.slice(0, 380)}`;
      } else {
        this.proofSandboxText.text =
          'ISOLATED NODE:VM SANDBOX\nNot required by this mission graph.';
      }

      if (liveRun.verificationReport) {
        const vr = liveRun.verificationReport;
        const rg = liveRun.realityGate;
        const eg = liveRun.evidenceGraphSummary;
        this.proofJudgeText.text =
          `INDEPENDENT CRITIC (${vr.judgeModel})\nVerdict: ${vr.verdict}` +
          (rg
            ? `\nReality Gate: ${rg.status} (${rg.requiredPassed}/${rg.requiredTotal} checks)`
            : '') +
          (eg
            ? `\nEvidence Graph: ${eg.nodeCount} nodes, ${eg.edgeCount} edges (#${eg.graphSha256.slice(0, 12)})`
            : '') +
          '\n' +
          (vr.contradictions.length
            ? `Contradictions:\n• ${vr.contradictions.join('\n• ')}\n`
            : 'Contradictions: None detected\n') +
          (vr.adversaryChallenges.length
            ? `Adversary Challenges:\n• ${vr.adversaryChallenges.slice(0, 3).join('\n• ')}\n`
            : '') +
          (vr.claims.length
            ? `Tagged Claims:\n${vr.claims
                .slice(0, 4)
                .map((c) => `• [${c.classification}] ${c.text}`)
                .join('\n')}`
            : '');
      }
    }

    // Populate Eval & Memory Tab
    if (evalRunning) {
      this.evalResultText.text =
        'RUNNING REGRESSION & SECURITY SUITE...\nExecuting injection defense, isolated sandbox determinism, escape containment, Reality Gate & Evidence Graph probes...';
    } else if (evalResult) {
      const modeTag =
        evalResult.mode === 'deterministic'
          ? 'DETERMINISTIC SUITE (NO API KEY REQUIRED)'
          : 'LIVE REGRESSION GATE';
      const scoreTag = evalResult.scorecard
        ? ` | Rubric: ${evalResult.scorecard.totalScore}/100 (${evalResult.scorecard.recommendedPolicy.policyLevel})`
        : '';
      this.evalResultText.text =
        `${modeTag} (${evalResult.suiteId})\nPass Rate: ${evalResult.overallPassRate}%${scoreTag} | Latency: ${evalResult.totalLatencyMs}ms\nEngine: ${evalResult.modelUsed}\n\n` +
        evalResult.cases
          .map(
            (c) =>
              `[${c.passed ? 'PASS' : 'FAIL'}] ${c.name} (${c.latencyMs}ms)\n  ${c.detail}`
          )
          .join('\n');
    }

    if (memories.length > 0) {
      this.memoryStoreText.text =
        `PERSISTED VECTOR & FAILURE MEMORY (${memories.length} RECORDS)\n` +
        memories
          .slice(0, 6)
          .map(
            (m) =>
              `• [${m.kind}] (${m.embeddingDim}D) ${m.summary.slice(0, 96)}`
          )
          .join('\n');
    } else {
      this.memoryStoreText.text =
        'PERSISTED VECTOR & FAILURE MEMORY\n0 stored vectors yet. Completed runs and sandbox failures persist here automatically.';
    }
  }
}
