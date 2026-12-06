import {defineConfig} from 'vite';

export default defineConfig({
  server: {
    allowedHosts: true,
  },
  optimizeDeps: {
    exclude: ['xrblocks'],
    include: [
      'three',
      'three/addons/environments/RoomEnvironment.js',
      'three/addons/loaders/SVGLoader.js',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/addons/postprocessing/Pass.js',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/loaders/DRACOLoader.js',
      'three/addons/loaders/FontLoader.js',
      'three/addons/loaders/KTX2Loader.js',
      'three/addons/geometries/TextGeometry.js',
      'three/addons/webxr/XRControllerModelFactory.js',
      'three/addons/webxr/XRHandModelFactory.js',
      'three/addons/webxr/XREstimatedLight.js',
      '@pmndrs/uikit',
      '@preact/signals-core',
      'lit',
      'lit/decorators/custom-element.js',
      'lit/decorators/property.js',
      'lit/decorators/state.js',
      'lit/directives/class-map.js',
      'lit/directives/ref.js',
      'three-mesh-bvh',
      'three-pathfinding',
    ],
  },
});
