// The parts of @mkkellogg/gaussian-splats-3d (0.4.7, no bundled types) that Splat3DViewer uses.
declare module "@mkkellogg/gaussian-splats-3d" {
  export const SceneFormat: { Splat: number; KSplat: number; Ply: number; Spz: number };
  // Used on the server to pack a .splat into the smaller .ksplat (lib/threeD/ksplat.ts).
  export class UncompressedSplatArray { splatCount: number }
  export const SplatParser: { parseStandardSplatToUncompressedSplatArray(buffer: ArrayBuffer): UncompressedSplatArray };
  export class SplatBuffer { bufferData: ArrayBuffer; getSplatCount(): number }
  export const SplatBufferGenerator: {
    getStandardGenerator(alphaRemovalThreshold?: number, compressionLevel?: number): { generateFromUncompressedSplatArray(a: UncompressedSplatArray): SplatBuffer };
  };
  export type ViewerOptions = {
    rootElement?: HTMLElement;
    cameraUp?: number[];
    initialCameraPosition?: number[];
    initialCameraLookAt?: number[];
    sharedMemoryForWorkers?: boolean;
    antialiased?: boolean;
    sphericalHarmonicsDegree?: number;
    useBuiltInControls?: boolean;
    gpuAcceleratedSort?: boolean;
    halfPrecisionCovariancesOnGPU?: boolean;
  };
  export type SceneOptions = {
    format?: number;
    showLoadingUI?: boolean;
    progressiveLoad?: boolean;
    splatAlphaRemovalThreshold?: number;
    onProgress?: (percent: number, label: string, status: number) => void;
  };
  export class Viewer {
    constructor(options: ViewerOptions);
    addSplatScene(url: string, options?: SceneOptions): Promise<void>;
    start(): void;
    dispose(): Promise<void>;
    // With the built-in controls (the default): the camera and its orbit controls (Part 19 walking moves them).
    camera: import("three").PerspectiveCamera;
    controls: {
      target: import("three").Vector3; update(): void;
      enableZoom: boolean; enablePan: boolean; rotateSpeed: number; enableDamping: boolean; dampingFactor: number;
    } | null;
  }
}
