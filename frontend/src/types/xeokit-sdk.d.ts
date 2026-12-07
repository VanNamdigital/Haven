declare module '@xeokit/xeokit-sdk/dist/xeokit-sdk.es.js' {
  export type XeokitCamera = {
    eye: number[];
    look: number[];
    up: number[];
  };

  export type XeokitCameraFlight = {
    duration: number;
    jumpTo: (options: { aabb?: number[]; fit?: boolean; fitFOV?: number }) => void;
    flyTo: (options: { aabb?: number[]; fit?: boolean; fitFOV?: number }) => void;
  };

  export type XeokitEntity = {
    id?: string;
  };

  export type XeokitPickResult = {
    worldPos?: number[];
    entity?: XeokitEntity;
  };

  export type XeokitSceneObject = {
    id?: string;
    isObject?: boolean;
    aabb?: ArrayLike<number>;
    type?: string;
    visible?: boolean;
  };

  export type XeokitSectionPlane = {
    id: string;
    active: boolean;
    pos: ArrayLike<number>;
    dir: ArrayLike<number>;
    flipDir?: () => void;
    on?: (event: 'pos' | 'dir' | 'active', callback: () => void) => string;
    off?: (subId?: string | null) => void;
    destroy?: () => void;
  };

  export type XeokitScene = {
    aabb?: ArrayLike<number>;
    objects?: Record<string, XeokitSceneObject>;
    sectionPlanes?: Record<string, XeokitSectionPlane>;
    numCachedSectionPlanes?: number;
    input?: {
      on?: (event: 'mouseclicked', callback: (coords: number[]) => void) => string | null;
      off?: (subId?: string | null) => void;
    };
    canvas?: {
      backgroundColor?: number[];
      backgroundColorFromAmbientLight?: boolean;
      canvas?: HTMLCanvasElement;
    };
    pick?: (options: { canvasPos: number[]; pickSurface?: boolean }) => XeokitPickResult | null;
    getAABB?: (objectIds?: string | string[]) => number[];
    on?: (event: string, callback: (...args: unknown[]) => void) => string;
    off?: (subId?: string | null) => void;
    setObjectsHighlighted?: (objectIds: string[], highlighted: boolean) => void;
    setObjectsXRayed?: (objectIds: string[], xrayed: boolean) => void;
    setObjectsVisible?: (objectIds: string[], visible: boolean) => void;
    setObjectsEdges?: (objectIds: string[], edges: boolean) => void;
  };

  export type XeokitMetaObject = {
    id?: string;
    originalSystemId?: string;
    name?: string;
    type?: string;
    parent?: XeokitMetaObject;
    children?: XeokitMetaObject[];
    propertySets?: Array<{
      id?: string;
      originalSystemId?: string;
      name?: string;
      type?: string;
      properties?: Array<{
        name?: string;
        type?: string | number;
        value?: unknown;
        valueType?: string | number;
        description?: string;
      }>;
    }>;
  };

  export class Viewer {
    constructor(options: {
      canvasId: string;
      transparent?: boolean;
      backgroundColor?: number[];
      backgroundColorFromAmbientLight?: boolean;
      readableGeometryEnabled?: boolean;
      units?: 'meters' | 'centimeters' | 'millimeters' | 'yards' | 'feet' | 'inches';
      saoEnabled?: boolean;
      antialias?: boolean;
      dtxEnabled?: boolean;
      logarithmicDepthBufferEnabled?: boolean;
      numCachedSectionPlanes?: number;
    });

    scene: XeokitScene;
    metaScene?: { metaObjects?: Record<string, XeokitMetaObject> };
    camera: XeokitCamera;
    cameraFlight: XeokitCameraFlight;
    cameraControl?: {
      pointerEnabled?: boolean;
    };
    destroy: () => void;
  }

  export class DistanceMeasurement {
    id: string;
    length: number;
  }

  export class DistanceMeasurementsPlugin {
    constructor(
      viewer: Viewer,
      options?: {
        id?: string;
        labelMinAxisLength?: number;
        container?: HTMLElement;
        defaultVisible?: boolean;
        defaultOriginVisible?: boolean;
        defaultTargetVisible?: boolean;
        defaultWireVisible?: boolean;
        defaultAxisVisible?: boolean;
        defaultColor?: string;
        defaultLabelsOnWires?: boolean;
        zIndex?: number;
      },
    );
    clear: () => void;
    destroy?: () => void;
    on?: (
      event:
        | 'measurementCreated'
        | 'measurementStart'
        | 'measurementEnd'
        | 'measurementCancel'
        | 'measurementDestroyed',
      callback: (measurement: DistanceMeasurement) => void,
    ) => string;
    off?: (subId?: string | null) => void;
  }

  export class DistanceMeasurementsMouseControl {
    constructor(
      distanceMeasurementsPlugin: DistanceMeasurementsPlugin,
      options?: {
        snapping?: boolean;
        canvasToPagePos?: (
          canvas: HTMLCanvasElement,
          canvasPos: number[],
          pagePos: number[],
        ) => void;
      },
    );
    active: boolean;
    snapping: boolean;
    activate: () => void;
    deactivate: () => void;
    reset: () => void;
    destroy?: () => void;
  }

  export class XKTLoaderPlugin {
    constructor(viewer: Viewer);
    load: (options: { id: string; src?: string; edges?: boolean; reuseGeometries?: boolean }) => {
      on?: (event: 'loaded' | 'error', callback: () => void) => void;
      destroy?: () => void;
    };
  }

  export class NavCubePlugin {
    constructor(
      viewer: Viewer,
      options: {
        canvasId: string;
        visible?: boolean;
        cameraFly?: boolean;
        cameraFitFOV?: number;
        fitVisible?: boolean;
      },
    );
  }

  export class SectionPlanesPlugin {
    constructor(
      viewer: Viewer,
      options?: {
        overviewCanvasId?: string;
        overviewVisible?: boolean;
      },
    );
    sectionPlanes: Record<string, XeokitSectionPlane>;
    createSectionPlane: (params?: {
      id?: string;
      pos?: number[];
      dir?: number[];
      active?: boolean;
    }) => XeokitSectionPlane;
    showControl: (id: string) => void;
    hideControl: () => void;
    destroySectionPlane: (id: string) => void;
    destroy: () => void;
  }

  export class FastNavPlugin {
    constructor(
      viewer: Viewer,
      options?: {
        hideEdges?: boolean;
        hideSAO?: boolean;
        hidePBR?: boolean;
        hideColorTexture?: boolean;
        hideTransparentObjects?: boolean;
        scaleCanvasResolution?: boolean;
        defaultScaleCanvasResolutionFactor?: number;
        scaleCanvasResolutionFactor?: number;
        delayBeforeRestore?: boolean;
        delayBeforeRestoreSeconds?: number;
      },
    );
    destroy: () => void;
  }
}
