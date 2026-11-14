/**
 * ImpactLens — Neural View
 *
 * A layered 3D intelligence network built on react-force-graph-3d + Three.js.
 *
 * - Each symbol kind has its own engineered geometry (crystal shell, wire cage,
 *   inner core, orbital rings with satellites).
 * - Nodes are clustered by directory with a deterministic layout seed.
 * - Links are curved, tiered by dependency type, always visible when idle, and more
 *   prominent for the selection and for search matches. Flow particles and arrows
 *   appear only where they carry meaning.
 * - The original GraphNode object is preserved on every visual node and is what
 *   `onNodeSelect` receives.
 * - Geometry, materials and textures are shared and disposed on unmount. Selection,
 *   hover and search state is applied imperatively, so interaction never rebuilds
 *   the graph.
 *
 * react-force-graph-3d is used through a small locally typed boundary
 * (NeuralForceGraph / NeuralGraphApi). Only methods that exist on every recent
 * 3d-force-graph instance are used.
 */
 import {
    forwardRef,
    memo,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type ForwardRefExoticComponent,
    type RefAttributes,
  } from 'react';
  import ForceGraph3D from 'react-force-graph-3d';
  import * as THREE from 'three';
  import type {
    DependencyGraph as DependencyGraphData,
    DependencyType,
    GraphEdge,
    GraphNode,
    SymbolKind,
  } from '../../types/graph.types';
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Public API                                                                  */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  export type CameraView = 'front' | 'top' | 'side';
  
  export interface DependencyGraphHandle {
    fitAll: () => void;
    resetCamera: () => void;
    focusSelected: () => void;
    setView: (view: CameraView) => void;
    setAutoRotate: (on: boolean) => void;
  }
  
  export interface DependencyGraphProps {
    graph: DependencyGraphData;
    selectedNodeId?: string | null;
    onNodeSelect?: (node: GraphNode | null) => void;
    /** Optional: search matches. Matches stay emphasised, everything else is dimmed. */
    highlightedNodeIds?: ReadonlySet<string> | readonly string[] | null;
    /** Optional: when true and a node is selected, only it and its neighbours remain visible. */
    isolateSelection?: boolean;
    /** Optional: initial auto-rotation state. */
    autoRotate?: boolean;
    /** Optional: fly the camera to a node whenever the selection changes. */
    focusOnSelect?: boolean;
    /** Built-in camera toolbar. Set to false if your own toolbar drives the ref handle. */
    showCameraControls?: boolean;
    className?: string;
    style?: CSSProperties;
    onNodeHover?: (node: GraphNode | null) => void;
    onAutoRotateChange?: (on: boolean) => void;
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Constants & visual language                                                 */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  type NeuralNodeKind =
    | 'class'
    | 'interface'
    | 'module'
    | 'function'
    | 'method'
    | 'constructor'
    | 'enum'
    | 'property'
    | 'variable'
    | 'typeAlias'
    | 'other';
  
  const KIND_MAP: Record<SymbolKind, NeuralNodeKind> = {
    CLASS: 'class',
    METHOD: 'method',
    FUNCTION: 'function',
    INTERFACE: 'interface',
    ENUM: 'enum',
    PROPERTY: 'property',
    FIELD: 'property',
    VARIABLE: 'variable',
    CONSTRUCTOR: 'constructor',
    MODULE: 'module',
    TYPE_ALIAS: 'typeAlias',
  };
  
  const BG_CSS = '#050a1c';
  const BG_HEX = 0x050a1c;
  const MAX_CLUSTERS = 24;
  const LARGE_GRAPH_LINKS = 6000;
  const INITIAL_DIRECTION = new THREE.Vector3(0.52, 0.32, 1).normalize();
  const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => undefined;
  
  interface KindStyle {
    color: number;
    size: number;
  }
  
  const KIND_STYLE: Record<NeuralNodeKind, KindStyle> = {
    module: { color: 0x8b5cf6, size: 6 },
    class: { color: 0x4f8cff, size: 4.6 },
    interface: { color: 0x22d3ee, size: 4.2 },
    enum: { color: 0xd8b4fe, size: 3.8 },
    function: { color: 0x7dd3fc, size: 3.6 },
    typeAlias: { color: 0x818cf8, size: 3.4 },
    method: { color: 0x5b7cfa, size: 3.2 },
    constructor: { color: 0xc084fc, size: 3.2 },
    property: { color: 0x38bdf8, size: 2.4 },
    variable: { color: 0x94a3b8, size: 2.4 },
    other: { color: 0x64748b, size: 3 },
  };
  
  const KINDS = Object.keys(KIND_STYLE) as NeuralNodeKind[];
  
  /** Link tiers: 0 = weak (imports/references/reads/writes/uses), 1 = calls, 2 = structural (extends/implements). */
  type Tier = 0 | 1 | 2;
  const TIER_RGB: readonly (readonly [number, number, number])[] = [
    [110, 140, 205],
    [56, 189, 248],
    [167, 139, 250],
  ];
  const TIER_SOLID: readonly string[] = ['#8fa8e8', '#7dd3fc', '#d4c2ff'];
  
  type Role = 'shell' | 'core' | 'wire' | 'ring';
  type Variant = 'normal' | 'dim';
  type MaterialSet = Record<Role, THREE.Material>;
  type GeoKey = 'ico' | 'octa' | 'dodeca' | 'tetra' | 'box' | 'hex' | 'ring';
  type EdgeKey = Exclude<GeoKey, 'ring'>;
  
  interface PartRecipe {
    geo: GeoKey;
    role: Role;
    scale?: number | readonly [number, number, number];
    position?: readonly [number, number, number];
    rotation?: readonly [number, number, number];
    /** Orbit speed (rad/s) for ring parts. Rings carry a satellite bead. */
    orbit?: number;
  }
  
  const HALF_PI = Math.PI / 2;
  
  const RECIPES: Record<NeuralNodeKind, readonly PartRecipe[]> = {
    class: [
      { geo: 'ico', role: 'shell' },
      { geo: 'ico', role: 'wire', scale: 1.003 },
      { geo: 'octa', role: 'core', scale: 0.42 },
      { geo: 'ring', role: 'ring', rotation: [1.2, 0.3, 0], orbit: 0.5 },
    ],
    interface: [
      { geo: 'octa', role: 'shell' },
      { geo: 'octa', role: 'wire', scale: 1.003 },
      { geo: 'octa', role: 'wire', scale: 0.55, rotation: [0.6, 0.6, 0] },
      { geo: 'tetra', role: 'core', scale: 0.3 },
      { geo: 'ring', role: 'ring', scale: 0.95, rotation: [HALF_PI, 0, 0], orbit: -0.4 },
    ],
    module: [
      { geo: 'hex', role: 'shell', scale: [0.9, 1, 0.9], position: [0, -0.55, 0] },
      { geo: 'hex', role: 'wire', scale: [0.9, 1, 0.9], position: [0, -0.55, 0] },
      { geo: 'hex', role: 'shell', scale: [1.1, 1, 1.1] },
      { geo: 'hex', role: 'wire', scale: [1.1, 1, 1.1] },
      { geo: 'hex', role: 'shell', scale: [0.9, 1, 0.9], position: [0, 0.55, 0] },
      { geo: 'hex', role: 'wire', scale: [0.9, 1, 0.9], position: [0, 0.55, 0] },
      { geo: 'ico', role: 'core', scale: 0.34 },
      { geo: 'ring', role: 'ring', scale: 1.2, rotation: [HALF_PI, 0, 0], orbit: 0.25 },
    ],
    function: [
      { geo: 'octa', role: 'shell', scale: [0.72, 1.3, 0.72] },
      { geo: 'octa', role: 'wire', scale: [0.725, 1.305, 0.725] },
      { geo: 'ico', role: 'core', scale: 0.28 },
    ],
    method: [
      { geo: 'dodeca', role: 'shell', scale: 0.85 },
      { geo: 'dodeca', role: 'wire', scale: 0.855 },
      { geo: 'ico', role: 'core', scale: 0.26 },
    ],
    constructor: [
      { geo: 'tetra', role: 'shell', scale: 1.05 },
      { geo: 'tetra', role: 'wire', scale: 1.055 },
      { geo: 'octa', role: 'core', scale: 0.22 },
      { geo: 'ring', role: 'ring', scale: 0.95, rotation: [0.8, 0, 0], orbit: 0.7 },
      { geo: 'ring', role: 'ring', scale: 0.95, rotation: [-0.8, 0, 1], orbit: -0.6 },
    ],
    enum: [
      { geo: 'box', role: 'shell', scale: 0.95 },
      { geo: 'box', role: 'wire', scale: 0.955 },
      { geo: 'box', role: 'wire', scale: 0.5, rotation: [0.6, 0.6, 0] },
      { geo: 'box', role: 'core', scale: 0.26, rotation: [0.6, 0.6, 0] },
    ],
    property: [
      { geo: 'tetra', role: 'shell', scale: 0.9 },
      { geo: 'tetra', role: 'wire', scale: 0.905 },
    ],
    variable: [
      { geo: 'octa', role: 'shell', scale: 0.75 },
      { geo: 'octa', role: 'wire', scale: 0.755 },
      { geo: 'octa', role: 'core', scale: 0.2 },
    ],
    typeAlias: [
      { geo: 'dodeca', role: 'shell', scale: 0.96 },
      { geo: 'dodeca', role: 'wire' },
      { geo: 'tetra', role: 'core', scale: 0.3 },
      { geo: 'ring', role: 'ring', rotation: [0.4, 1.1, 0], orbit: 0.45 },
    ],
    other: [
      { geo: 'ico', role: 'shell', scale: 0.8 },
      { geo: 'ico', role: 'wire', scale: 0.805 },
    ],
  };
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Internal types                                                              */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  interface Vec3 {
    x: number;
    y: number;
    z: number;
  }
  
  /** Visual node. The force engine mutates x/y/z/vx/vy/vz in place. */
  interface GNode {
    id: string;
    name: string;
    kind: NeuralNodeKind;
    qualifiedName: string | null;
    path: string;
    degree: number;
    size: number;
    cluster: string;
    /** The original GraphNode, passed back unchanged through onNodeSelect. */
    raw: GraphNode;
    x?: number;
    y?: number;
    z?: number;
    vx?: number;
    vy?: number;
    vz?: number;
  }
  
  /** Visual link. The force engine replaces string endpoints with node objects. */
  interface GLink {
    source: string | GNode;
    target: string | GNode;
    tier: Tier;
    curvature: number;
    rotation: number;
    speed: number;
  }
  
  interface ClusterInfo {
    key: string;
    label: string;
    index: number;
    nodeIds: string[];
    radius: number;
  }
  
  interface GraphModel {
    signature: string;
    nodes: GNode[];
    links: GLink[];
    byId: Map<string, GNode>;
    adjacency: Map<string, Set<string>>;
    clusters: ClusterInfo[];
    anchors: Map<string, Vec3>;
  }
  
  type NodeState = 'normal' | 'dim' | 'neighbor' | 'match' | 'hover' | 'selected';
  
  interface ViewState {
    selectedId: string | null;
    hoverId: string | null;
    matches: ReadonlySet<string>;
    isolate: boolean;
  }
  
  interface VisualPart {
    obj: THREE.Mesh | THREE.LineSegments;
    role: Role;
  }
  
  interface OrbitRing {
    obj: THREE.Mesh;
    speed: number;
  }
  
  interface NodeVisual {
    id: string;
    kind: NeuralNodeKind;
    size: number;
    group: THREE.Group;
    body: THREE.Group;
    halo: THREE.Sprite;
    parts: VisualPart[];
    rings: OrbitRing[];
    spin: number;
    phase: number;
    state: NodeState;
    scale: number;
    targetScale: number;
    haloBase: number;
    haloScale: number;
    haloActive: boolean;
  }
  
  interface NeuralAssets {
    geo: Record<GeoKey, THREE.BufferGeometry>;
    edgeGeo: Record<EdgeKey, THREE.BufferGeometry>;
    bead: THREE.BufferGeometry;
    materials: Record<NeuralNodeKind, Record<Variant, MaterialSet>>;
    halo: Record<NeuralNodeKind, { ambient: THREE.SpriteMaterial; active: THREE.SpriteMaterial }>;
    glow: THREE.CanvasTexture;
    haze: THREE.SpriteMaterial[];
    reticleRing: THREE.BufferGeometry;
    reticleTick: THREE.BufferGeometry;
    reticleMat: THREE.MeshBasicMaterial;
    dispose: () => void;
  }
  
  interface ForceLinkDatum {
    source: GNode | string | number;
    target: GNode | string | number;
  }
  
  interface TunableForce {
    distance?: (fn: (link: ForceLinkDatum) => number) => unknown;
    strength?: (value: number | ((link: ForceLinkDatum) => number)) => unknown;
    distanceMax?: (value: number) => unknown;
  }
  
  interface OrbitLike {
    autoRotate: boolean;
    autoRotateSpeed: number;
    enableDamping: boolean;
    dampingFactor: number;
    minDistance: number;
    maxDistance: number;
  }
  
  type ClusterForce = ((alpha: number) => void) & { initialize: (nodes: GNode[]) => void };
  
  /* ── Locally typed boundary for react-force-graph-3d ── */
  
  /** The subset of the 3d-force-graph instance API used by this component. */
  interface NeuralGraphApi {
    scene: () => THREE.Scene;
    camera: () => THREE.Camera;
    renderer: () => THREE.WebGLRenderer;
    controls: () => object;
    cameraPosition: (position: Vec3, lookAt?: Vec3, transitionMs?: number) => unknown;
    d3Force: (name: string, force?: unknown) => unknown;
    d3ReheatSimulation: () => unknown;
  }
  
  interface NeuralForceGraphProps {
    width: number;
    height: number;
    graphData: { nodes: GNode[]; links: GLink[] };
    backgroundColor: string;
    showNavInfo: boolean;
    controlType: 'orbit';
    rendererConfig: { antialias: boolean; alpha: boolean; powerPreference: 'high-performance' };
    nodeThreeObject: (node: GNode) => THREE.Object3D;
    nodeThreeObjectExtend: boolean;
    nodeVisibility: (node: GNode) => boolean;
    nodeLabel: (node: GNode) => string;
    linkOpacity: number;
    linkResolution: number;
    linkCurvature: string;
    linkCurveRotation: string;
    linkColor: (link: GLink) => string;
    linkWidth: (link: GLink) => number;
    linkVisibility: (link: GLink) => boolean;
    linkDirectionalParticles: (link: GLink) => number;
    linkDirectionalParticleWidth: (link: GLink) => number;
    linkDirectionalParticleColor: (link: GLink) => string;
    linkDirectionalParticleSpeed: string;
    linkDirectionalArrowLength: (link: GLink) => number;
    linkDirectionalArrowRelPos: number;
    linkDirectionalArrowColor: (link: GLink) => string;
    d3AlphaDecay: number;
    d3VelocityDecay: number;
    warmupTicks: number;
    cooldownTicks: number;
    onNodeClick: (node: GNode) => void;
    onNodeHover: (node: GNode | null) => void;
    onBackgroundClick: () => void;
    onEngineStop: () => void;
  }
  
  const NeuralForceGraph = ForceGraph3D as unknown as ForwardRefExoticComponent<
    NeuralForceGraphProps & RefAttributes<NeuralGraphApi>
  >;
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Small helpers                                                               */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  const EMPTY_SET: ReadonlySet<string> = new Set<string>();
  
  function fnv(hash: number, text: string): number {
    let h = hash;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  
  function hashString(text: string): number {
    return fnv(2166136261, text);
  }
  
  function mulberry32(seed: number): () => number {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  
  function endIdOf(end: string | { id: string } | undefined): string {
    if (end === undefined) return '';
    return typeof end === 'string' ? end : end.id;
  }
  
  function normalizeKind(kind: SymbolKind): NeuralNodeKind {
    return KIND_MAP[kind] ?? 'other';
  }
  
  function tierOf(type: DependencyType): Tier {
    switch (type) {
      case 'EXTENDS':
      case 'IMPLEMENTS':
        return 2;
      case 'CALLS':
        return 1;
      default:
        return 0;
    }
  }
  
  function escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  
  function rgba(rgb: readonly [number, number, number], alpha: number): string {
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
  }
  
  function cssHex(color: number): string {
    return `#${color.toString(16).padStart(6, '0')}`;
  }
  
  function sharedPrefix(a: readonly string[], b: readonly string[]): string[] {
    const out: string[] = [];
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i += 1) {
      if (a[i] !== b[i]) break;
      out.push(a[i]);
    }
    return out;
  }
  
  function signatureOf(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): string {
    let h = 2166136261;
    for (const n of nodes) h = fnv(h, `${n.id}|${n.kind}|${n.name}|${n.filePath};`);
    for (const e of edges) h = fnv(h, `${e.id}|${e.source}>${e.target}|${e.type};`);
    return `${nodes.length}:${edges.length}:${h.toString(36)}`;
  }
  
  function signatureOfList(list: readonly string[]): string {
    let h = 2166136261;
    for (const id of list) h = fnv(h, `${id};`);
    return `${list.length}:${h.toString(36)}`;
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Graph model: clustering, deterministic layout seed, curvature               */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  function clusterRadiusFor(size: number): number {
    return 12 + 7.5 * Math.cbrt(size);
  }
  
  function buildModel(
    rawNodes: readonly GraphNode[],
    rawEdges: readonly GraphEdge[],
    signature: string,
  ): GraphModel {
    const unique = new Map<string, GraphNode>();
    for (const n of rawNodes) {
      if (!unique.has(n.id)) unique.set(n.id, n);
    }
  
    const degree = new Map<string, number>();
    const adjacency = new Map<string, Set<string>>();
    for (const id of unique.keys()) {
      degree.set(id, 0);
      adjacency.set(id, new Set<string>());
    }
  
    interface PendingEdge {
      s: string;
      t: string;
      tier: Tier;
    }
    const pending: PendingEdge[] = [];
    const seen = new Set<string>();
    for (const e of rawEdges) {
      const s = e.source;
      const t = e.target;
      if (s === t || !unique.has(s) || !unique.has(t)) continue;
      const key = `${s}\u0001${t}\u0001${e.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pending.push({ s, t, tier: tierOf(e.type) });
      degree.set(s, (degree.get(s) ?? 0) + 1);
      degree.set(t, (degree.get(t) ?? 0) + 1);
      adjacency.get(s)?.add(t);
      adjacency.get(t)?.add(s);
    }
  
    /* Clustering by directory (shared prefix removed), else by kind. */
    const entries = Array.from(unique.values());
    const dirOf = new Map<string, string[]>();
    let common: string[] = [];
    let first = true;
    for (const n of entries) {
      const parts = (n.filePath ?? '').replace(/\\/g, '/').split('/').filter(Boolean);
      parts.pop();
      if (parts.length === 0) continue;
      dirOf.set(n.id, parts);
      if (first) {
        common = parts.slice();
        first = false;
      } else {
        common = sharedPrefix(common, parts);
      }
    }
    const commonLen = common.length;
  
    const keyAt = (n: GraphNode, depth: number): string => {
      const parts = dirOf.get(n.id);
      if (!parts) return `~${normalizeKind(n.kind)}`;
      const rest = parts.slice(commonLen, commonLen + depth);
      return rest.length > 0 ? rest.join('/') : '(root)';
    };
  
    let depth = 1;
    for (let d = 1; d <= 8; d += 1) {
      const count = new Set(entries.map((n) => keyAt(n, d))).size;
      if (count > MAX_CLUSTERS && d > 1) break;
      depth = d;
    }
    let keys = entries.map((n) => keyAt(n, depth));
    if (new Set(keys).size === 1 && entries.length > 12) {
      keys = entries.map((n) => `~${normalizeKind(n.kind)}`);
    }
  
    const groups = new Map<string, string[]>();
    entries.forEach((n, i) => {
      const key = keys[i];
      const list = groups.get(key);
      if (list) list.push(n.id);
      else groups.set(key, [n.id]);
    });
  
    const clusters: ClusterInfo[] = Array.from(groups.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .map(([key, nodeIds], index) => ({
        key,
        label: key.replace(/^~/, '').split('/').pop() || key,
        index,
        nodeIds,
        radius: clusterRadiusFor(nodeIds.length),
      }));
  
    /* Cluster anchors on a slightly flattened Fibonacci sphere. */
    const count = clusters.length;
    const maxR = clusters.reduce((m, c) => Math.max(m, c.radius), 0);
    const avgR = clusters.reduce((s, c) => s + c.radius, 0) / Math.max(1, count);
    const ringR = count <= 1 ? 0 : Math.max(maxR * 2.4, 46 * Math.cbrt(count) + avgR * 1.6);
    const golden = Math.PI * (3 - Math.sqrt(5));
    const anchors = new Map<string, Vec3>();
    clusters.forEach((c, i) => {
      const y = count <= 1 ? 0 : 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const phi = i * golden;
      anchors.set(c.key, {
        x: Math.cos(phi) * r * ringR,
        y: y * ringR * 0.78,
        z: Math.sin(phi) * r * ringR,
      });
    });
    const clusterByNode = new Map<string, ClusterInfo>();
    for (const c of clusters) for (const id of c.nodeIds) clusterByNode.set(id, c);
  
    /* Node objects seeded around their cluster anchor (deterministic). */
    const nodes: GNode[] = [];
    const byId = new Map<string, GNode>();
    for (const raw of entries) {
      const kind = normalizeKind(raw.kind);
      const deg = degree.get(raw.id) ?? 0;
      const base = KIND_STYLE[kind].size;
      const size = Math.min(base * 1.85, base * (1 + 0.2 * Math.log2(1 + deg)));
      const cluster = clusterByNode.get(raw.id);
      const anchor = (cluster && anchors.get(cluster.key)) ?? { x: 0, y: 0, z: 0 };
      const rand = mulberry32(hashString(raw.id));
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const rad = (cluster?.radius ?? 20) * Math.cbrt(rand());
      const node: GNode = {
        id: raw.id,
        name: raw.name,
        kind,
        qualifiedName: raw.qualifiedName,
        path: raw.filePath,
        degree: deg,
        size,
        cluster: cluster?.key ?? '',
        raw,
        x: anchor.x + rad * s * Math.cos(theta),
        y: anchor.y + rad * u,
        z: anchor.z + rad * s * Math.sin(theta),
      };
      nodes.push(node);
      byId.set(raw.id, node);
    }
  
    /* Links: curvature separates parallel/bidirectional edges. */
    const curved = pending.length <= 4000;
    const pairCount = new Map<string, number>();
    const links: GLink[] = pending.map((p) => {
      const pair = p.s < p.t ? `${p.s}\u0001${p.t}` : `${p.t}\u0001${p.s}`;
      const k = pairCount.get(pair) ?? 0;
      pairCount.set(pair, k + 1);
      const rand = mulberry32(hashString(`${p.s}>${p.t}`));
      return {
        source: p.s,
        target: p.t,
        tier: p.tier,
        curvature: curved ? (0.14 + 0.09 * k) * (p.s < p.t ? 1 : -1) : 0,
        rotation: rand() * Math.PI * 2,
        speed: 0.0035 + rand() * 0.003,
      };
    });
  
    return { signature, nodes, links, byId, adjacency, clusters, anchors };
  }
  
  function createClusterForce(anchors: ReadonlyMap<string, Vec3>, strength: number): ClusterForce {
    let nodes: GNode[] = [];
    const force = ((alpha: number) => {
      const k = strength * alpha;
      for (const n of nodes) {
        const a = anchors.get(n.cluster);
        if (!a) continue;
        n.vx = (n.vx ?? 0) + (a.x - (n.x ?? 0)) * k;
        n.vy = (n.vy ?? 0) + (a.y - (n.y ?? 0)) * k;
        n.vz = (n.vz ?? 0) + (a.z - (n.z ?? 0)) * k;
      }
    }) as ClusterForce;
    force.initialize = (list: GNode[]) => {
      nodes = list;
    };
    return force;
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Shared Three.js assets (geometry, materials, textures)                      */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  function makeGlowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.28, 'rgba(255,255,255,0.38)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.08)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(canvas);
  }
  
  function makeMaterialSet(color: number, variant: Variant): MaterialSet {
    const base = new THREE.Color(color);
    const tint = base.clone().lerp(new THREE.Color(0xffffff), 0.4);
    if (variant === 'normal') {
      return {
        shell: new THREE.MeshStandardMaterial({
          color: base.clone().multiplyScalar(0.55),
          emissive: base,
          emissiveIntensity: 0.38,
          metalness: 0.35,
          roughness: 0.22,
          transparent: true,
          opacity: 0.5,
          flatShading: true,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        core: new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.95 }),
        wire: new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.85 }),
        ring: new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.5, depthWrite: false }),
      };
    }
    const dark = base.clone().multiplyScalar(0.4);
    return {
      shell: new THREE.MeshStandardMaterial({
        color: dark.clone().multiplyScalar(0.5),
        emissive: dark,
        emissiveIntensity: 0.1,
        metalness: 0.2,
        roughness: 0.5,
        transparent: true,
        opacity: 0.09,
        flatShading: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      core: new THREE.MeshBasicMaterial({ color: dark, transparent: true, opacity: 0.18 }),
      wire: new THREE.LineBasicMaterial({ color: dark, transparent: true, opacity: 0.14 }),
      ring: new THREE.MeshBasicMaterial({ color: dark, transparent: true, opacity: 0.08, depthWrite: false }),
    };
  }
  
  function createAssets(): NeuralAssets {
    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };
  
    const geo: Record<GeoKey, THREE.BufferGeometry> = {
      ico: track(new THREE.IcosahedronGeometry(1, 0)),
      octa: track(new THREE.OctahedronGeometry(1, 0)),
      dodeca: track(new THREE.DodecahedronGeometry(1, 0)),
      tetra: track(new THREE.TetrahedronGeometry(1, 0)),
      box: track(new THREE.BoxGeometry(1.3, 1.3, 1.3)),
      hex: track(new THREE.CylinderGeometry(1, 1, 0.34, 6)),
      ring: track(new THREE.TorusGeometry(1.55, 0.028, 6, 72)),
    };
    const edgeGeo: Record<EdgeKey, THREE.BufferGeometry> = {
      ico: track(new THREE.EdgesGeometry(geo.ico)),
      octa: track(new THREE.EdgesGeometry(geo.octa)),
      dodeca: track(new THREE.EdgesGeometry(geo.dodeca)),
      tetra: track(new THREE.EdgesGeometry(geo.tetra)),
      box: track(new THREE.EdgesGeometry(geo.box)),
      hex: track(new THREE.EdgesGeometry(geo.hex)),
    };
    const bead = track(new THREE.SphereGeometry(0.1, 10, 8));
  
    const glow = track(makeGlowTexture());
  
    const materials = {} as Record<NeuralNodeKind, Record<Variant, MaterialSet>>;
    const halo = {} as NeuralAssets['halo'];
    for (const kind of KINDS) {
      const color = KIND_STYLE[kind].color;
      const normal = makeMaterialSet(color, 'normal');
      const dim = makeMaterialSet(color, 'dim');
      for (const set of [normal, dim]) {
        for (const role of ['shell', 'core', 'wire', 'ring'] as const) track(set[role]);
      }
      materials[kind] = { normal, dim };
  
      const tint = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25);
      halo[kind] = {
        ambient: track(
          new THREE.SpriteMaterial({
            map: glow,
            color: tint,
            transparent: true,
            opacity: 0.2,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
        active: track(
          new THREE.SpriteMaterial({
            map: glow,
            color: tint,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        ),
      };
    }
  
    const haze = [0x3b6bff, 0x7c4dff, 0x1ec8e8].map((color) =>
      track(
        new THREE.SpriteMaterial({
          map: glow,
          color,
          transparent: true,
          opacity: 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      ),
    );
  
    const reticleRing = track(new THREE.RingGeometry(1.9, 1.96, 72));
    const reticleTick = track(new THREE.BoxGeometry(0.06, 0.3, 0.01));
    const reticleMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xcfe6ff,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
  
    return {
      geo,
      edgeGeo,
      bead,
      materials,
      halo,
      glow,
      haze,
      reticleRing,
      reticleTick,
      reticleMat,
      dispose: () => {
        for (const item of disposables) item.dispose();
      },
    };
  }
  
  function createReticle(assets: NeuralAssets): THREE.Group {
    const group = new THREE.Group();
    group.renderOrder = 20;
    const ring = new THREE.Mesh(assets.reticleRing, assets.reticleMat);
    ring.raycast = NOOP_RAYCAST;
    ring.renderOrder = 20;
    group.add(ring);
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(assets.reticleTick, assets.reticleMat);
      tick.position.set(Math.cos(a) * 1.93, Math.sin(a) * 1.93, 0);
      tick.rotation.z = a - Math.PI / 2;
      tick.raycast = NOOP_RAYCAST;
      tick.renderOrder = 20;
      group.add(tick);
    }
    group.visible = false;
    return group;
  }
  
  function makeLabelSprite(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = '600 34px ui-sans-serif, system-ui, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(176,198,255,0.9)';
      const clipped = text.length > 26 ? `${text.slice(0, 25)}…` : text;
      ctx.fillText(clipped.toUpperCase(), 256, 48);
    }
    const map = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({
      map,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(64, 12, 1);
    sprite.raycast = NOOP_RAYCAST;
    sprite.userData.owned = true;
    return sprite;
  }
  
  function clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      if (child instanceof THREE.Sprite && child.userData.owned === true) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    }
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Node visuals                                                                */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  const STATE_SCALE: Record<NodeState, number> = {
    normal: 1,
    dim: 0.82,
    neighbor: 1.06,
    match: 1.16,
    hover: 1.28,
    selected: 1.4,
  };
  
  function createNodeVisual(node: GNode, assets: NeuralAssets): NodeVisual {
    const { kind, size } = node;
    const mats = assets.materials[kind].normal;
    const rnd = mulberry32(hashString(`${node.id}#visual`));
  
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
  
    const parts: VisualPart[] = [];
    const rings: OrbitRing[] = [];
  
    for (const recipe of RECIPES[kind]) {
      let obj: THREE.Mesh | THREE.LineSegments;
      if (recipe.role === 'wire') {
        obj = new THREE.LineSegments(assets.edgeGeo[recipe.geo as EdgeKey], mats.wire);
      } else {
        obj = new THREE.Mesh(assets.geo[recipe.geo], mats[recipe.role]);
      }
      const s = recipe.scale ?? 1;
      if (typeof s === 'number') obj.scale.setScalar(s);
      else obj.scale.set(s[0], s[1], s[2]);
      if (recipe.position) obj.position.set(recipe.position[0], recipe.position[1], recipe.position[2]);
      if (recipe.rotation) obj.rotation.set(recipe.rotation[0], recipe.rotation[1], recipe.rotation[2]);
      if (recipe.role !== 'shell') obj.raycast = NOOP_RAYCAST;
      body.add(obj);
      parts.push({ obj, role: recipe.role });
  
      if (recipe.role === 'ring' && obj instanceof THREE.Mesh) {
        obj.rotation.z += rnd() * Math.PI * 2;
        const bead = new THREE.Mesh(assets.bead, mats.core);
        bead.position.set(1.55, 0, 0);
        bead.raycast = NOOP_RAYCAST;
        obj.add(bead);
        parts.push({ obj: bead, role: 'core' });
        rings.push({ obj, speed: recipe.orbit ?? 0 });
      }
    }
  
    body.scale.setScalar(size);
    body.rotation.set(rnd() * Math.PI, rnd() * Math.PI, 0);
  
    const halo = new THREE.Sprite(assets.halo[kind].ambient);
    halo.raycast = NOOP_RAYCAST;
    const haloBase = size * 5;
    halo.scale.setScalar(haloBase);
    group.add(halo);
  
    group.userData.nodeId = node.id;
  
    return {
      id: node.id,
      kind,
      size,
      group,
      body,
      halo,
      parts,
      rings,
      spin: (0.12 + rnd() * 0.18) * (rnd() < 0.5 ? -1 : 1) * (kind === 'module' ? 0.6 : 1),
      phase: rnd() * Math.PI * 2,
      state: 'normal',
      scale: 1,
      targetScale: 1,
      haloBase,
      haloScale: haloBase,
      haloActive: false,
    };
  }
  
  function computeNodeState(
    id: string,
    view: ViewState,
    adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  ): NodeState {
    const { selectedId, hoverId, matches } = view;
    if (id === selectedId) return 'selected';
    if (id === hoverId) return 'hover';
    const hasMatches = matches.size > 0;
    if (selectedId) {
      if (hasMatches && matches.has(id)) return 'match';
      return adjacency.get(selectedId)?.has(id) ? 'neighbor' : 'dim';
    }
    if (hasMatches) return matches.has(id) ? 'match' : 'dim';
    if (hoverId && adjacency.get(hoverId)?.has(id)) return 'neighbor';
    return 'normal';
  }
  
  function isNodeVisible(
    id: string,
    view: ViewState,
    adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  ): boolean {
    if (!view.isolate || !view.selectedId) return true;
    return id === view.selectedId || Boolean(adjacency.get(view.selectedId)?.has(id));
  }
  
  function applyVisualState(v: NodeVisual, state: NodeState, assets: NeuralAssets): void {
    if (v.state === state) return;
    const dimNow = state === 'dim';
    if ((v.state === 'dim') !== dimNow) {
      const set = assets.materials[v.kind][dimNow ? 'dim' : 'normal'];
      for (const part of v.parts) part.obj.material = set[part.role];
    }
    const active = state === 'hover' || state === 'selected' || state === 'match';
    const halo = assets.halo[v.kind];
    v.halo.material = active ? halo.active : halo.ambient;
    v.halo.visible = !dimNow;
    v.haloActive = active;
    v.targetScale = STATE_SCALE[state];
    v.state = state;
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Hooks                                                                       */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  function usePrefersReducedMotion(): boolean {
    const [reduced, setReduced] = useState<boolean>(
      () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    useEffect(() => {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const handler = () => setReduced(mq.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }, []);
    return reduced;
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Styles                                                                      */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  const containerStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    minHeight: 320,
    overflow: 'hidden',
    background: BG_CSS,
  };
  
  const vignetteStyle: CSSProperties = {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    background:
      'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(2,5,16,0.55) 100%), radial-gradient(ellipse at 20% 15%, rgba(79,140,255,0.07), rgba(0,0,0,0) 55%), radial-gradient(ellipse at 85% 90%, rgba(139,92,246,0.08), rgba(0,0,0,0) 50%)',
  };
  
  const toolbarStyle: CSSProperties = {
    position: 'absolute',
    left: '50%',
    bottom: 16,
    transform: 'translateX(-50%)',
    display: 'flex',
    gap: 4,
    padding: 6,
    borderRadius: 12,
    background: 'rgba(10,18,40,0.62)',
    border: '1px solid rgba(120,150,255,0.22)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    boxShadow: '0 8px 28px rgba(0,0,0,0.35)',
  };
  
  function buttonStyle(active: boolean, disabled: boolean): CSSProperties {
    return {
      height: 28,
      padding: '0 10px',
      borderRadius: 8,
      border: '1px solid transparent',
      background: active ? 'rgba(79,140,255,0.28)' : 'transparent',
      color: disabled ? 'rgba(207,224,255,0.35)' : '#cfe0ff',
      font: '500 12px ui-sans-serif, system-ui, "Segoe UI", sans-serif',
      cursor: disabled ? 'default' : 'pointer',
      whiteSpace: 'nowrap',
    };
  }
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Link style tables                                                           */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  type LinkState = 'active' | 'dim' | 'match' | 'idle';
  type TierTable = readonly [number, number, number];
  
  const LINK_ALPHA: Record<LinkState, TierTable> = {
    idle: [0.42, 0.55, 0.7],
    dim: [0.08, 0.08, 0.1],
    match: [0.7, 0.82, 0.92],
    active: [0.9, 0.95, 1],
  };
  
  /** Large graphs: slightly brighter idle/dim links to compensate for thinner geometry. */
  const LINK_ALPHA_LARGE: Record<LinkState, TierTable> = {
    ...LINK_ALPHA,
    idle: [0.55, 0.65, 0.8],
    dim: [0.12, 0.12, 0.14],
  };
  
  const LINK_WIDTH: Record<LinkState, TierTable> = {
    idle: [0.3, 0.45, 0.65],
    dim: [0.2, 0.2, 0.2],
    match: [0.6, 0.9, 1.2],
    active: [1, 1.4, 1.9],
  };
  
  /**
   * Large graphs: thinner idle and dim links for performance, but always above zero so
   * they stay visible. Match and active links keep their full prominence.
   */
  const LINK_WIDTH_LARGE: Record<LinkState, TierTable> = {
    idle: [0.16, 0.2, 0.28],
    dim: [0.1, 0.1, 0.1],
    match: LINK_WIDTH.match,
    active: LINK_WIDTH.active,
  };
  
  /* ────────────────────────────────────────────────────────────────────────── */
  /* Component                                                                   */
  /* ────────────────────────────────────────────────────────────────────────── */
  
  const DependencyGraphBase = forwardRef<DependencyGraphHandle, DependencyGraphProps>(
    function DependencyGraphBase(props, ref) {
      const {
        graph,
        selectedNodeId = null,
        highlightedNodeIds = null,
        isolateSelection = false,
        autoRotate = false,
        focusOnSelect = false,
        showCameraControls = true,
        className,
        style,
      } = props;
  
      const reduced = usePrefersReducedMotion();
      const reducedRef = useRef(reduced);
      useEffect(() => {
        reducedRef.current = reduced;
      }, [reduced]);
  
      const fgRef = useRef<NeuralGraphApi>(null);
      const containerRef = useRef<HTMLDivElement>(null);
      const [size, setSize] = useState({ width: 0, height: 0 });
      const graphMounted = size.width > 0 && size.height > 0;
  
      const assetsRef = useRef<NeuralAssets | null>(null);
      const visualsRef = useRef<Map<string, NodeVisual>>(new Map());
      const reticleRef = useRef<THREE.Group | null>(null);
      const reticleStateRef = useRef({ size: 1, appear: 1 });
      const hazeGroupRef = useRef<THREE.Group | null>(null);
      const fittedRef = useRef(false);
      const viewRef = useRef<ViewState>({
        selectedId: null,
        hoverId: null,
        matches: EMPTY_SET,
        isolate: false,
      });
      const cbRef = useRef(props);
      useEffect(() => {
        cbRef.current = props;
      });
  
      const [rotating, setRotating] = useState<boolean>(Boolean(autoRotate) && !reduced);
      useEffect(() => {
        setRotating(Boolean(autoRotate) && !reduced);
      }, [autoRotate, reduced]);
  
      const getAssets = useCallback((): NeuralAssets => {
        if (!assetsRef.current) assetsRef.current = createAssets();
        return assetsRef.current;
      }, []);
  
      /* Model from graph.nodes / graph.edges, stable across identity-only changes. */
      const graphNodes = graph.nodes;
      const graphEdges = graph.edges;
      const modelCacheRef = useRef<GraphModel | null>(null);
      const model = useMemo<GraphModel>(() => {
        const signature = signatureOf(graphNodes, graphEdges);
        if (modelCacheRef.current && modelCacheRef.current.signature === signature) {
          return modelCacheRef.current;
        }
        const next = buildModel(graphNodes, graphEdges, signature);
        modelCacheRef.current = next;
        return next;
      }, [graphNodes, graphEdges]);
  
      const graphData = useMemo(() => ({ nodes: model.nodes, links: model.links }), [model]);
  
      /* A selectedNodeId that is not in the graph is treated as "no selection". */
      const activeSelectedId = useMemo<string | null>(
        () => (selectedNodeId !== null && model.byId.has(selectedNodeId) ? selectedNodeId : null),
        [selectedNodeId, model],
      );
  
      /* Search matches with a stable identity. */
      const matchCacheRef = useRef<{ sig: string; set: ReadonlySet<string> }>({
        sig: '0:0',
        set: EMPTY_SET,
      });
      const matches = useMemo<ReadonlySet<string>>(() => {
        const list = highlightedNodeIds ? Array.from(highlightedNodeIds) : [];
        const sig = signatureOfList(list);
        if (matchCacheRef.current.sig === sig) return matchCacheRef.current.set;
        const set: ReadonlySet<string> = list.length > 0 ? new Set(list) : EMPTY_SET;
        matchCacheRef.current = { sig, set };
        return set;
      }, [highlightedNodeIds]);
  
      /* ── Reticle (selection marker) ── */
      const syncReticle = useCallback(() => {
        const selected = viewRef.current.selectedId;
        const visual = selected ? visualsRef.current.get(selected) : undefined;
        if (!reticleRef.current) reticleRef.current = createReticle(getAssets());
        const reticle = reticleRef.current;
        if (visual) {
          if (reticle.parent !== visual.group) {
            visual.group.add(reticle);
            reticleStateRef.current.appear = 0;
          }
          reticleStateRef.current.size = visual.size;
          reticle.visible = true;
        } else if (reticle.parent) {
          reticle.parent.remove(reticle);
          reticle.visible = false;
        }
      }, [getAssets]);
  
      /* ── Apply selection / hover / search state to all node visuals ── */
      const applyStates = useCallback(() => {
        const current = modelCacheRef.current;
        if (!current) return;
        const view = viewRef.current;
        const assets = getAssets();
        for (const visual of visualsRef.current.values()) {
          applyVisualState(visual, computeNodeState(visual.id, view, current.adjacency), assets);
          visual.group.visible = isNodeVisible(visual.id, view, current.adjacency);
        }
        syncReticle();
      }, [getAssets, syncReticle]);
  
      /* ── Node factory ── */
      const createNode = useCallback(
        (node: GNode): THREE.Object3D => {
          const assets = getAssets();
          const visual = createNodeVisual(node, assets);
          visualsRef.current.set(node.id, visual);
          const current = modelCacheRef.current;
          if (current) {
            applyVisualState(visual, computeNodeState(node.id, viewRef.current, current.adjacency), assets);
            visual.group.visible = isNodeVisible(node.id, viewRef.current, current.adjacency);
          }
          if (viewRef.current.selectedId === node.id) syncReticle();
          return visual.group;
        },
        [getAssets, syncReticle],
      );
  
      const isNodeVisibleCb = useCallback((node: GNode): boolean => {
        const current = modelCacheRef.current;
        if (!current) return true;
        return isNodeVisible(node.id, viewRef.current, current.adjacency);
      }, []);
  
      const nodeLabel = useCallback((node: GNode): string => {
        const color = cssHex(KIND_STYLE[node.kind].color);
        const kindText = escapeHtml(node.raw.kind.replace(/_/g, ' ').toLowerCase());
        const qualified =
          node.qualifiedName && node.qualifiedName !== node.name
            ? `<div style="margin-top:3px;color:#a9bbe6;font-size:11px;word-break:break-all">${escapeHtml(node.qualifiedName)}</div>`
            : '';
        const path = node.path
          ? `<div style="margin-top:3px;color:#8da2d0;font-size:11px;word-break:break-all">${escapeHtml(node.path)}:${node.raw.startLine}</div>`
          : '';
        return (
          `<div style="max-width:340px;padding:8px 10px;border-radius:8px;background:rgba(8,14,32,0.94);` +
          `border:1px solid rgba(120,150,255,0.28);box-shadow:0 8px 24px rgba(0,0,0,0.45);` +
          `font:12px ui-sans-serif,system-ui,'Segoe UI',sans-serif;color:#dbe6ff">` +
          `<div style="display:flex;align-items:center;gap:6px">` +
          `<span style="width:8px;height:8px;border-radius:2px;background:${color};display:inline-block"></span>` +
          `<strong style="font-weight:600">${escapeHtml(node.name)}</strong></div>` +
          `<div style="margin-top:2px;color:${color};font-size:11px;text-transform:capitalize">${kindText}` +
          ` · ${node.degree} connection${node.degree === 1 ? '' : 's'}</div>${qualified}${path}</div>`
        );
      }, []);
  
      /* ── Link styling (identity changes only when selection/search/isolate change) ── */
      const linkStyle = useMemo(() => {
        const sel = activeSelectedId;
        const hasMatches = matches.size > 0;
        const large = model.links.length > LARGE_GRAPH_LINKS;
        const alphaTable = large ? LINK_ALPHA_LARGE : LINK_ALPHA;
        const widthTable = large ? LINK_WIDTH_LARGE : LINK_WIDTH;
        const ambientParticles = !reduced && model.links.length <= 1500;
  
        const stateOf = (l: GLink): LinkState => {
          const s = endIdOf(l.source);
          const t = endIdOf(l.target);
          if (sel) return s === sel || t === sel ? 'active' : 'dim';
          if (hasMatches) {
            const sm = matches.has(s);
            const tm = matches.has(t);
            if (sm && tm) return 'match';
            return sm || tm ? 'idle' : 'dim';
          }
          return 'idle';
        };
        const keep = (id: string): boolean =>
          !isolateSelection || !sel || id === sel || Boolean(model.adjacency.get(sel)?.has(id));
  
        return {
          color: (l: GLink): string => rgba(TIER_RGB[l.tier], alphaTable[stateOf(l)][l.tier]),
          // Width is always above zero: idle/dim links stay subtly visible (thinner in
          // large graphs), while match and active links are wider and brighter.
          width: (l: GLink): number => widthTable[stateOf(l)][l.tier],
          particles: (l: GLink): number => {
            if (reduced) return 0;
            const st = stateOf(l);
            if (st === 'active') return [1, 2, 3][l.tier];
            if (st === 'match') return 1;
            if (st === 'idle' && ambientParticles && l.tier >= 1) return 1;
            return 0;
          },
          particleWidth: (l: GLink): number => (stateOf(l) === 'active' ? 1.9 : 1.2),
          particleColor: (l: GLink): string => TIER_SOLID[l.tier],
          arrow: (l: GLink): number => (stateOf(l) === 'active' ? 3.6 : 0),
          visible: (l: GLink): boolean => keep(endIdOf(l.source)) && keep(endIdOf(l.target)),
        };
      }, [activeSelectedId, matches, isolateSelection, reduced, model]);
  
      /* ── Camera (bounds are measured from node positions, no extra API needed) ── */
      const measure = useCallback((): { center: THREE.Vector3; radius: number } | null => {
        const current = modelCacheRef.current;
        if (!current) return null;
        const view = viewRef.current;
        let minX = Infinity;
        let minY = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let maxZ = -Infinity;
        let count = 0;
        for (const n of current.nodes) {
          if (n.x === undefined || n.y === undefined || n.z === undefined) continue;
          if (!isNodeVisible(n.id, view, current.adjacency)) continue;
          minX = Math.min(minX, n.x);
          maxX = Math.max(maxX, n.x);
          minY = Math.min(minY, n.y);
          maxY = Math.max(maxY, n.y);
          minZ = Math.min(minZ, n.z);
          maxZ = Math.max(maxZ, n.z);
          count += 1;
        }
        if (count === 0) return null;
        const dx = maxX - minX;
        const dy = maxY - minY;
        const dz = maxZ - minZ;
        return {
          center: new THREE.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2),
          radius: Math.max(30, 0.5 * Math.hypot(dx, dy, dz) + 12),
        };
      }, []);
  
      /** Fly to frame the whole graph. A null direction keeps the current viewing direction. */
      const flyToDirection = useCallback(
        (direction: THREE.Vector3 | null, ms: number) => {
          const fg = fgRef.current;
          const bounds = measure();
          if (!fg || !bounds) return;
          const cam = fg.camera();
          const fov = cam instanceof THREE.PerspectiveCamera ? cam.fov : 50;
          const dist = (bounds.radius / Math.sin(THREE.MathUtils.degToRad(fov) / 2)) * 1.1;
          const d = direction ? direction.clone() : cam.position.clone().sub(bounds.center);
          if (d.lengthSq() < 1e-6) d.copy(INITIAL_DIRECTION);
          d.normalize();
          fg.cameraPosition(
            {
              x: bounds.center.x + d.x * dist,
              y: bounds.center.y + d.y * dist,
              z: bounds.center.z + d.z * dist,
            },
            { x: bounds.center.x, y: bounds.center.y, z: bounds.center.z },
            ms,
          );
        },
        [measure],
      );
  
      const fitAll = useCallback(() => flyToDirection(null, 900), [flyToDirection]);
      const resetCamera = useCallback(() => flyToDirection(INITIAL_DIRECTION, 1100), [flyToDirection]);
  
      const setView = useCallback(
        (view: CameraView) => {
          const dir =
            view === 'front'
              ? new THREE.Vector3(0, 0, 1)
              : view === 'top'
                ? new THREE.Vector3(0.0001, 1, 0.02)
                : new THREE.Vector3(1, 0, 0);
          flyToDirection(dir, 1000);
        },
        [flyToDirection],
      );
  
      const focusSelected = useCallback(() => {
        const fg = fgRef.current;
        const current = modelCacheRef.current;
        const selected = viewRef.current.selectedId;
        if (!fg || !current || !selected) return;
        const node = current.byId.get(selected);
        if (!node || node.x === undefined || node.y === undefined || node.z === undefined) return;
        const target = new THREE.Vector3(node.x, node.y, node.z);
        const dir = fg.camera().position.clone().sub(target);
        if (dir.lengthSq() < 1e-6) dir.copy(INITIAL_DIRECTION);
        dir.normalize();
        const dist = Math.min(140, Math.max(55, node.size * 13));
        fg.cameraPosition(
          { x: target.x + dir.x * dist, y: target.y + dir.y * dist, z: target.z + dir.z * dist },
          { x: target.x, y: target.y, z: target.z },
          900,
        );
      }, []);
  
      const setAutoRotate = useCallback((on: boolean) => {
        setRotating(on);
        cbRef.current.onAutoRotateChange?.(on);
      }, []);
  
      useImperativeHandle(
        ref,
        () => ({ fitAll, resetCamera, focusSelected, setView, setAutoRotate }),
        [fitAll, resetCamera, focusSelected, setView, setAutoRotate],
      );
  
      /* ── Haze + cluster labels (rebuilt when the layout settles) ── */
      const rebuildHaze = useCallback(() => {
        const group = hazeGroupRef.current;
        const current = modelCacheRef.current;
        if (!group || !current) return;
        clearGroup(group);
        group.visible = true;
        if (current.clusters.length < 2) return;
        const assets = getAssets();
        const withLabels = current.clusters.length <= 30;
        for (const cluster of current.clusters) {
          const centroid = new THREE.Vector3();
          const points: THREE.Vector3[] = [];
          for (const id of cluster.nodeIds) {
            const node = current.byId.get(id);
            if (!node) continue;
            const p = new THREE.Vector3(node.x ?? 0, node.y ?? 0, node.z ?? 0);
            points.push(p);
            centroid.add(p);
          }
          if (points.length === 0) continue;
          centroid.divideScalar(points.length);
          let spread = 0;
          for (const p of points) spread = Math.max(spread, centroid.distanceTo(p));
          const radius = Math.max(cluster.radius, spread) + 10;
          const hazeSprite = new THREE.Sprite(assets.haze[cluster.index % assets.haze.length]);
          hazeSprite.position.copy(centroid);
          hazeSprite.scale.setScalar(radius * 3.6);
          hazeSprite.renderOrder = -2;
          hazeSprite.raycast = NOOP_RAYCAST;
          group.add(hazeSprite);
          if (withLabels) {
            const text = makeLabelSprite(cluster.label);
            text.position.set(centroid.x, centroid.y + radius + 12, centroid.z);
            group.add(text);
          }
        }
      }, [getAssets]);
  
      const handleEngineStop = useCallback(() => {
        rebuildHaze();
        if (!fittedRef.current) {
          fittedRef.current = true;
          flyToDirection(INITIAL_DIRECTION, 1200);
        }
      }, [rebuildHaze, flyToDirection]);
  
      /* ── Interaction handlers ── */
      const handleNodeClick = useCallback((node: GNode) => {
        cbRef.current.onNodeSelect?.(node.raw);
      }, []);
  
      const handleNodeHover = useCallback(
        (node: GNode | null) => {
          const id = node ? node.id : null;
          if (viewRef.current.hoverId === id) return;
          viewRef.current = { ...viewRef.current, hoverId: id };
          applyStates();
          if (containerRef.current) containerRef.current.style.cursor = id ? 'pointer' : '';
          cbRef.current.onNodeHover?.(node ? node.raw : null);
        },
        [applyStates],
      );
  
      const handleBackgroundClick = useCallback(() => {
        cbRef.current.onNodeSelect?.(null);
      }, []);
  
      /* ── Effects ── */
  
      // Container size.
      useEffect(() => {
        const el = containerRef.current;
        if (!el) return undefined;
        const update = () => {
          const rect = el.getBoundingClientRect();
          const width = Math.floor(rect.width);
          const height = Math.floor(rect.height);
          setSize((prev) =>
            Math.abs(prev.width - width) < 2 && Math.abs(prev.height - height) < 2 ? prev : { width, height },
          );
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
      }, []);
  
      // Scene environment: lights, fog, dust field, haze group.
      useEffect(() => {
        const fg = fgRef.current;
        if (!fg || !graphMounted) return undefined;
        const scene = fg.scene();
        fg.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  
        const camera = fg.camera();
        if (camera instanceof THREE.PerspectiveCamera && camera.far < 6000) {
          camera.far = 6000;
          camera.updateProjectionMatrix();
        }
  
        const removedLights: THREE.Object3D[] = [];
        for (const child of [...scene.children]) {
          if ((child as THREE.Light).isLight) {
            scene.remove(child);
            removedLights.push(child);
          }
        }
        const lights = new THREE.Group();
        lights.add(new THREE.AmbientLight(0xcfdcff, 1.5));
        const key = new THREE.DirectionalLight(0xb7d0ff, 2.2);
        key.position.set(0.6, 1, 0.8);
        const rim = new THREE.DirectionalLight(0x8b5cf6, 1.6);
        rim.position.set(-0.8, -0.4, -0.7);
        lights.add(key, rim);
        scene.add(lights);
  
        const previousFog = scene.fog;
        scene.fog = new THREE.FogExp2(BG_HEX, 0.0013);
  
        const starCount = 700;
        const positions = new Float32Array(starCount * 3);
        const rand = mulberry32(0x9e3779b1);
        for (let i = 0; i < starCount; i += 1) {
          const u = rand() * 2 - 1;
          const theta = rand() * Math.PI * 2;
          const s = Math.sqrt(1 - u * u);
          const r = 1500 + rand() * 900;
          positions[i * 3] = r * s * Math.cos(theta);
          positions[i * 3 + 1] = r * u;
          positions[i * 3 + 2] = r * s * Math.sin(theta);
        }
        const starGeometry = new THREE.BufferGeometry();
        starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const starMaterial = new THREE.PointsMaterial({
          color: 0x8fb0ff,
          size: 2.4,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.55,
          depthWrite: false,
          fog: false,
        });
        const stars = new THREE.Points(starGeometry, starMaterial);
        stars.frustumCulled = false;
        stars.name = 'neural-stars';
        scene.add(stars);
  
        const haze = new THREE.Group();
        haze.name = 'neural-haze';
        scene.add(haze);
        hazeGroupRef.current = haze;
  
        return () => {
          scene.remove(lights, stars, haze);
          clearGroup(haze);
          starGeometry.dispose();
          starMaterial.dispose();
          scene.fog = previousFog;
          for (const light of removedLights) scene.add(light);
          hazeGroupRef.current = null;
        };
      }, [graphMounted]);
  
      // Forces: clustered, tight intra-cluster, loose inter-cluster.
      useEffect(() => {
        const fg = fgRef.current;
        if (!fg || !graphMounted) return;
        fittedRef.current = false;
        const haze = hazeGroupRef.current;
        if (haze) haze.visible = false;
  
        const clusterOf = (end: GNode | string | number): string | undefined =>
          typeof end === 'object' ? end.cluster : model.byId.get(String(end))?.cluster;
  
        const link = fg.d3Force('link') as TunableForce | undefined;
        if (link?.distance) {
          link.distance((l: ForceLinkDatum) => (clusterOf(l.source) === clusterOf(l.target) ? 30 : 78));
        }
        if (link?.strength) {
          link.strength((l: ForceLinkDatum) => (clusterOf(l.source) === clusterOf(l.target) ? 0.4 : 0.05));
        }
        const charge = fg.d3Force('charge') as TunableForce | undefined;
        if (charge?.strength) charge.strength(-50);
        if (charge?.distanceMax) charge.distanceMax(220);
  
        // The cluster force is a plain callable with `initialize`, which d3-force-3d accepts.
        fg.d3Force('cluster', createClusterForce(model.anchors, 0.1));
        fg.d3ReheatSimulation();
      }, [model, graphMounted]);
  
      // Selection, search and isolate state.
      useEffect(() => {
        viewRef.current = {
          ...viewRef.current,
          selectedId: activeSelectedId,
          matches,
          isolate: Boolean(isolateSelection),
        };
        for (const id of [...visualsRef.current.keys()]) {
          if (!model.byId.has(id)) visualsRef.current.delete(id);
        }
        applyStates();
      }, [activeSelectedId, matches, isolateSelection, model, applyStates]);
  
      // Optional fly-to on selection change.
      const lastFocusedRef = useRef<string | null>(null);
      useEffect(() => {
        if (!focusOnSelect || !activeSelectedId || lastFocusedRef.current === activeSelectedId) {
          lastFocusedRef.current = activeSelectedId;
          return;
        }
        lastFocusedRef.current = activeSelectedId;
        focusSelected();
      }, [activeSelectedId, focusOnSelect, focusSelected]);
  
      // Orbit controls + auto rotation.
      useEffect(() => {
        const fg = fgRef.current;
        if (!fg || !graphMounted) return;
        const controls = fg.controls() as unknown as Partial<OrbitLike> | undefined;
        if (!controls) return;
        controls.autoRotate = rotating;
        controls.autoRotateSpeed = 0.45;
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.minDistance = 20;
        controls.maxDistance = 4000;
      }, [rotating, graphMounted, model]);
  
      // Animation loop: rotation, breathing, scale transitions, reticle, dust.
      useEffect(() => {
        let raf = 0;
        let last = performance.now();
        let elapsed = 0;
        let accumulated = 0;
        let frame = 0;
        const tmpQuat = new THREE.Quaternion();
  
        const loop = (now: number) => {
          raf = requestAnimationFrame(loop);
          if (document.hidden) {
            last = now;
            return;
          }
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          elapsed += dt;
          accumulated += dt;
          frame += 1;
  
          const motion = !reducedRef.current;
          const visuals = visualsRef.current;
          const step = visuals.size > 1500 ? 3 : 1;
  
          if (frame % step === 0) {
            const dtn = accumulated;
            accumulated = 0;
            const k = 1 - Math.exp(-8 * dtn);
            for (const v of visuals.values()) {
              if (!v.group.visible) continue;
              v.scale += (v.targetScale - v.scale) * k;
              const breath = motion ? 1 + 0.025 * Math.sin(elapsed * 0.9 + v.phase) : 1;
              v.body.scale.setScalar(v.size * v.scale * breath);
              if (motion) {
                v.body.rotation.y += v.spin * dtn;
                v.body.rotation.x += v.spin * 0.35 * dtn;
                for (const ring of v.rings) ring.obj.rotation.z += ring.speed * dtn;
              }
              const haloTarget = v.haloBase * (v.haloActive ? 1.35 : 1);
              v.haloScale += (haloTarget - v.haloScale) * k;
              const pulse = motion && v.haloActive ? 1 + 0.07 * Math.sin(elapsed * 2.4 + v.phase) : 1;
              v.halo.scale.setScalar(v.haloScale * pulse);
            }
          }
  
          const fg = fgRef.current;
          if (!fg) return;
          const camera = fg.camera();
  
          const reticle = reticleRef.current;
          if (reticle && reticle.parent && reticle.visible) {
            const rs = reticleStateRef.current;
            rs.appear += (1 - rs.appear) * (1 - Math.exp(-6 * dt));
            reticle.scale.setScalar(rs.size * (0.6 + 0.4 * rs.appear));
            reticle.parent.getWorldQuaternion(tmpQuat);
            reticle.quaternion.copy(tmpQuat.invert()).multiply(camera.quaternion);
            if (motion) reticle.rotateZ(elapsed * 0.5);
          }
  
          const stars = fg.scene().getObjectByName('neural-stars');
          if (stars) {
            stars.position.copy(camera.position);
            if (motion) stars.rotation.y += 0.004 * dt;
          }
        };
  
        raf = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(raf);
      }, []);
  
      // Dispose everything on unmount.
      useEffect(() => {
        const visuals = visualsRef.current;
        return () => {
          visuals.clear();
          const reticle = reticleRef.current;
          if (reticle?.parent) reticle.parent.remove(reticle);
          reticleRef.current = null;
          assetsRef.current?.dispose();
          assetsRef.current = null;
        };
      }, []);
  
      /* ── Render ── */
      const hasSelection = activeSelectedId !== null;
  
      return (
        <div ref={containerRef} className={className} style={{ ...containerStyle, ...style }}>
          {graphMounted && (
            <NeuralForceGraph
              ref={fgRef}
              width={size.width}
              height={size.height}
              graphData={graphData}
              backgroundColor={BG_CSS}
              showNavInfo={false}
              controlType="orbit"
              rendererConfig={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
              nodeThreeObject={createNode}
              nodeThreeObjectExtend={false}
              nodeVisibility={isNodeVisibleCb}
              nodeLabel={nodeLabel}
              linkOpacity={1}
              linkResolution={model.links.length > 1500 ? 3 : 5}
              linkCurvature="curvature"
              linkCurveRotation="rotation"
              linkColor={linkStyle.color}
              linkWidth={linkStyle.width}
              linkVisibility={linkStyle.visible}
              linkDirectionalParticles={linkStyle.particles}
              linkDirectionalParticleWidth={linkStyle.particleWidth}
              linkDirectionalParticleColor={linkStyle.particleColor}
              linkDirectionalParticleSpeed="speed"
              linkDirectionalArrowLength={linkStyle.arrow}
              linkDirectionalArrowRelPos={0.88}
              linkDirectionalArrowColor={linkStyle.particleColor}
              d3AlphaDecay={0.024}
              d3VelocityDecay={0.34}
              warmupTicks={model.nodes.length > 400 ? 60 : 20}
              cooldownTicks={200}
              onNodeClick={handleNodeClick}
              onNodeHover={handleNodeHover}
              onBackgroundClick={handleBackgroundClick}
              onEngineStop={handleEngineStop}
            />
          )}
          <div aria-hidden="true" style={vignetteStyle} />
          {showCameraControls && (
            <div role="toolbar" aria-label="Neural view camera controls" style={toolbarStyle}>
              <button type="button" style={buttonStyle(false, false)} onClick={fitAll}>
                Fit All
              </button>
              <button type="button" style={buttonStyle(false, false)} onClick={resetCamera}>
                Reset
              </button>
              <button
                type="button"
                style={buttonStyle(false, !hasSelection)}
                onClick={focusSelected}
                disabled={!hasSelection}
              >
                Focus
              </button>
              <button type="button" style={buttonStyle(false, false)} onClick={() => setView('front')}>
                Front
              </button>
              <button type="button" style={buttonStyle(false, false)} onClick={() => setView('top')}>
                Top
              </button>
              <button type="button" style={buttonStyle(false, false)} onClick={() => setView('side')}>
                Side
              </button>
              <button
                type="button"
                style={buttonStyle(rotating, false)}
                aria-pressed={rotating}
                onClick={() => setAutoRotate(!rotating)}
              >
                Rotate
              </button>
            </div>
          )}
        </div>
      );
    },
  );
  
  export const DependencyGraph = memo(DependencyGraphBase);
  export default DependencyGraph;