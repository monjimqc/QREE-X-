import * as xb from 'xrblocks';

import {QreeSpatialLab} from './scene/QreeSpatialLab';

function start(): void {
  const options = new xb.Options();
  options.setAppTitle('QREE-X ∞');
  options.setAppDescription(
    'Quantum-Grade Research, Reasoning & Execution Agent Fabric in Spatial XR.'
  );
  options.reticles.enabled = true;
  options.enableHands();
  options.hands.visualization = true;

  xb.add(new QreeSpatialLab());
  void xb.init(options);
}

document.addEventListener('DOMContentLoaded', start);
