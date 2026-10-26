const NetworkLeg = require('../models/NetworkLeg');
const NetworkJunction = require('../models/NetworkJunction');
const NetworkSettings = require('../models/NetworkSettings');
const StartingPoint = require('../models/StartingPoint');
const { getAlgorithmParameters } = require('./algorithmParameters.service');
const { distanceMeters, lengthMeters, nearestOnLines } = require('./networkGeometry');

/**
 * The road network as a graph, built from the stored parts (legs, junctions, starting points) and searched
 * when a route is asked for — the server counterpart of the app's `lib/core/services/offline_network.dart`.
 * Routes are never stored as chains: this joins starting point → main road (cut at the junction) → junction →
 * spur → destination (and sea legs between ports) at query time.
 *
 * The graph does not depend on any destination: a destination is attached when the path is asked for —
 * through the spur / trail / sea leg that ends at it, or, when it has none, by snapping to the nearest point
 * of the main road (within `maxRoadConnectorM`) and walking from there.
 */

const JOIN_METERS = 30; // leg ends this close are the same place
const MAX_PIN_CONNECTOR_METERS = 500; // a starting point / junction this close to the road is joined to it by a walk
const MIN_CONNECTOR_METERS = 5; // closer than this the pin IS on the road

const norm = (s) => String(s || '').trim().toLowerCase();
const legOrder = (a, b) => a.legId.localeCompare(b.legId, 'en', { numeric: true });
const middle = (t) => (t ? (t.minMin + t.maxMin) / 2 : 0);

/** The part of `line` between two cuts (a before b). */
function slice(line, a, b) {
  const out = [a.point];
  let walked = 0;
  for (let i = 1; i < line.length; i += 1) {
    walked += distanceMeters(line[i - 1], line[i]);
    if (walked > a.along && walked < b.along) out.push(line[i]);
  }
  out.push(b.point);
  return out;
}

class NetworkGraph {
  constructor({ walkingKmh }) {
    this.walkingKmh = walkingKmh;
    this.nodes = []; // [lng, lat]
    this.adj = []; // adj[node] = edges leaving it
    this.pins = new Map(); // norm(name) → { node, name, position, kind } for starting points and junctions
    this.destinationEnds = new Map(); // norm(name) → { node, point } where a spur / trail / sea leg ends
    this.mainEdges = []; // { a, b, points, meters, edgeFromA } pieces of the main road
    this.startingPoints = []; // starting points joined to the network
    this.legsById = new Map();
  }

  newNode(point) {
    this.nodes.push(point);
    this.adj.push([]);
    return this.nodes.length - 1;
  }

  /** The existing node within JOIN_METERS of `point`, or a new one. */
  nodeAt(point) {
    for (let i = 0; i < this.nodes.length; i += 1) {
      if (distanceMeters(this.nodes[i], point) <= JOIN_METERS) return i;
    }
    return this.newNode(point);
  }

  /** Adds the leg `leg` (or a bare walking connector when null) as an edge, both directions unless one-way. */
  addEdge(a, b, kind, leg, points) {
    const meters = lengthMeters(points);
    const legMeters = leg ? leg.distanceMeters : 0;
    const share = legMeters > 0 ? Math.min(1, meters / legMeters) : 1;
    const negotiable = Boolean(leg && leg.fare && leg.fare.negotiable);
    // A negotiable leg with a usual price (a boat that is "₱50, negotiable") keeps that price as the estimate;
    // one with no price (pakyaw) counts as 0 and is shown as "fare varies".
    const fare = !leg || leg.fare.amount == null ? 0 : leg.fare.amount * share;
    const minutes = leg ? middle(leg.travelTime) * share : (meters / 1000 / this.walkingKmh) * 60;
    const base = {
      kind,
      legId: leg ? leg.legId : null,
      mode: leg ? leg.mode : 'Walking',
      meters,
      minutes,
      fare,
      negotiable,
      needsReview: Boolean(leg && leg.needsReview),
      constraint: leg ? leg.constraint : null,
      leg,
    };
    const forward = { ...base, to: b, points, fromName: leg ? leg.fromName : null, toName: leg ? leg.toName : null };
    this.adj[a].push(forward);
    let reverse = null;
    if (!leg || leg.bidirectional !== false) {
      reverse = { ...base, to: a, points: [...points].reverse(), fromName: leg ? leg.toName : null, toName: leg ? leg.fromName : null };
      this.adj[b].push(reverse);
    }
    return { forward, reverse };
  }

  /** Shortest distances from `origin`, by `weight` ('time' or 'fare'), never using the legs in `excluded`. */
  search(origin, { weight = 'time', excluded = new Set() } = {}) {
    const cost = weight === 'fare'
      ? (e) => e.fare + e.minutes * 1e-3 + e.meters * 1e-7
      : (e) => e.minutes + e.meters * 1e-5;
    const n = this.nodes.length;
    const dist = new Array(n).fill(Infinity);
    const prev = new Array(n).fill(null); // the edge used to arrive
    const from = new Array(n).fill(-1);
    const done = new Array(n).fill(false);
    dist[origin] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i += 1) if (!done[i] && dist[i] !== Infinity && (u === -1 || dist[i] < dist[u])) u = i;
      if (u === -1) break;
      done[u] = true;
      for (const e of this.adj[u]) {
        if (e.legId && excluded.has(e.legId)) continue;
        const d = dist[u] + cost(e);
        if (d < dist[e.to]) { dist[e.to] = d; prev[e.to] = e; from[e.to] = u; }
      }
    }
    return { dist, prev, from, cost };
  }

  /** The edges of the search's path from its origin to `node`, in travel order (null when unreachable). */
  edgesTo(result, node, origin) {
    if (result.dist[node] === Infinity) return null;
    const edges = [];
    for (let n = node; n !== origin; n = result.from[n]) edges.push(result.prev[n]);
    return edges.reverse();
  }

  /**
   * The path from the node `origin` to a destination: `{ segments, junctionName }`, or null when the
   * destination cannot be reached. `destination` = `{ name, position: [lng, lat] }`; `maxRoadConnectorM` is how
   * far from the road a destination without a leg of its own may be and still be reached on foot.
   */
  pathTo(origin, destination, { weight = 'time', excluded = new Set(), maxRoadConnectorM = 600 } = {}) {
    const result = this.search(origin, { weight, excluded });
    const end = this.destinationEnds.get(norm(destination.name));
    let edges;
    let tail = []; // pieces added after the graph path: a slice of the main road, then the walk to the pin

    if (end) {
      edges = this.edgesTo(result, end.node, origin);
      if (!edges) return null;
      const gap = distanceMeters(end.point, destination.position);
      if (gap >= MIN_CONNECTOR_METERS) tail = [this.connector(end.point, destination.position)];
    } else {
      // No leg of its own: snap to the nearest point of the main road.
      const near = nearestOnLines(this.mainEdges.map((e) => e.points), destination.position);
      if (!near || near.distance > maxRoadConnectorM) return null;
      const e = this.mainEdges[near.line];
      const share = e.meters > 0 ? near.along / e.meters : 0;
      const costOf = (edge, part) => result.cost(edge) * part;
      const viaA = result.dist[e.a] + costOf(e.fromA, share);
      const viaB = result.dist[e.b] + costOf(e.fromB, 1 - share);
      const useA = viaA <= viaB;
      const node = useA ? e.a : e.b;
      edges = this.edgesTo(result, node, origin);
      if (!edges) return null;
      const whole = useA ? e.fromA : e.fromB;
      const part = useA ? share : 1 - share;
      const cutPoints = useA ? slice(e.points, { along: 0, point: e.points[0] }, { along: near.along, point: near.point })
        : slice(e.points, { along: near.along, point: near.point }, { along: e.meters, point: e.points[e.points.length - 1] }).reverse();
      tail = [{ ...whole, points: cutPoints, meters: whole.meters * part, minutes: whole.minutes * part, fare: whole.fare * part }];
      if (near.distance >= MIN_CONNECTOR_METERS) tail.push(this.connector(near.point, destination.position));
    }
    return this.assemble([...edges, ...tail]);
  }

  connector(from, to) {
    const meters = distanceMeters(from, to);
    return {
      kind: 'connector', legId: null, mode: 'Walking', meters,
      minutes: (meters / 1000 / this.walkingKmh) * 60, fare: 0, negotiable: false, needsReview: false,
      constraint: null, leg: null, points: [from, to], fromName: null, toName: null,
    };
  }

  /** Joins consecutive pieces of the same kind (a main road across several legs is one stretch). */
  assemble(edges) {
    const segments = [];
    let junctionName = null;
    for (const e of edges) {
      if (e.kind === 'spur' && !junctionName) junctionName = e.fromName;
      const last = segments[segments.length - 1];
      const mergeable = last && last.kind === e.kind && last.mode === e.mode && e.kind !== 'spur' && e.kind !== 'sea';
      if (mergeable) {
        last.legIds = [...last.legIds, ...(e.legId && !last.legIds.includes(e.legId) ? [e.legId] : [])];
        last.points = [...last.points, ...e.points.slice(1)];
        last.meters += e.meters;
        last.minutes += e.minutes;
        last.fare += e.fare;
        last.negotiable = last.negotiable || e.negotiable;
        last.needsReview = last.needsReview || e.needsReview;
        last.toName = e.toName;
      } else {
        segments.push({
          kind: e.kind, legIds: e.legId ? [e.legId] : [], mode: e.mode, points: [...e.points], meters: e.meters,
          minutes: e.minutes, fare: e.fare, negotiable: e.negotiable, needsReview: e.needsReview,
          constraint: e.constraint, fromName: e.fromName, toName: e.toName,
        });
      }
    }
    return { segments, junctionName };
  }

  /** The node of a starting point (or junction) by name, or undefined when it is not joined to the network. */
  nodeFor(name) {
    const pin = this.pins.get(norm(name));
    return pin ? pin.node : undefined;
  }
}

const SHARED_ROAD_METERS = 20;

function bounds(line) {
  const b = { minLon: Infinity, maxLon: -Infinity, minLat: Infinity, maxLat: -Infinity };
  line.forEach(([lon, lat]) => {
    b.minLon = Math.min(b.minLon, lon); b.maxLon = Math.max(b.maxLon, lon);
    b.minLat = Math.min(b.minLat, lat); b.maxLat = Math.max(b.maxLat, lat);
  });
  return b;
}

/**
 * Main legs that run along the same road (M04 and M08 share ~7 km east of Caibiran) are cut where the shared
 * stretch starts and ends, on both legs, so a trip changes legs there instead of riding to the far end of one
 * leg and back along the other.
 */
function joinSharedStretches(lines, addCutOn) {
  const pad = 0.001;
  const boxes = lines.map(bounds);
  for (let i = 0; i < lines.length; i += 1) {
    for (let j = i + 1; j < lines.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.maxLat + pad < b.minLat || b.maxLat + pad < a.minLat) continue;
      if (a.maxLon + pad < b.minLon || b.maxLon + pad < a.minLon) continue;

      const line = lines[i];
      let start = null;
      let end = null;
      const close = () => {
        const s = start;
        const e = end;
        start = null;
        end = null;
        if (!s || !e || e.along - s.along < 60) return; // a crossing, not a shared road
        [s, e].forEach((at) => {
          addCutOn(i, at);
          const onJ = nearestOnLines([lines[j]], at.point);
          if (onJ) addCutOn(j, onJ);
        });
      };
      const sample = (point, along) => {
        if (point[1] < b.minLat - pad || point[1] > b.maxLat + pad) { close(); return; }
        const near = nearestOnLines([lines[j]], point);
        if (near && near.distance <= SHARED_ROAD_METERS) {
          const here = { along, point };
          if (!start) start = here;
          end = here;
        } else {
          close();
        }
      };

      let walked = 0;
      sample(line[0], 0);
      for (let k = 1; k < line.length; k += 1) {
        const seg = distanceMeters(line[k - 1], line[k]);
        const steps = Math.max(1, Math.ceil(seg / 40));
        for (let s = 1; s <= steps; s += 1) {
          const t = s / steps;
          sample([
            line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t,
            line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t,
          ], walked + seg * t);
        }
        walked += seg;
      }
      close();
    }
  }
}

/** Builds the graph from stored parts. */
function buildGraph({ legs, junctions, startingPoints, walkingKmh }) {
  const g = new NetworkGraph({ walkingKmh });
  const active = legs.filter((l) => l.isActive !== false);
  const mainLegs = active.filter((l) => l.kind === 'main').sort(legOrder);
  const branchLegs = active.filter((l) => l.kind === 'spur' || l.kind === 'trail').sort(legOrder);
  const seaLegs = active.filter((l) => l.kind === 'sea').sort(legOrder);
  active.forEach((l) => g.legsById.set(l.legId, l));
  const mainLines = mainLegs.map((l) => l.geometry.coordinates);

  // Every place that meets the main road becomes a cut on its nearest main leg.
  const cuts = mainLegs.map(() => []);
  const addCutOn = (line, at) => {
    const list = cuts[line];
    const same = list.find((c) => Math.abs(c.along - at.along) < 1);
    if (same) return same;
    const cut = { along: at.along, point: at.point, node: -1 };
    list.push(cut);
    return cut;
  };
  const addCut = (p) => {
    const snap = nearestOnLines(mainLines, p);
    if (!snap) return null;
    const cut = addCutOn(snap.line, snap);
    // Main legs can run along the same street (Naval town: M01, M07 and M08): a place on it is on every one of
    // them, so it joins them all (otherwise a trip rides to the terminal and back along the second leg).
    mainLines.forEach((line, i) => {
      if (i === snap.line) return;
      const other = nearestOnLines([line], p);
      if (other && other.distance <= SHARED_ROAD_METERS) addCutOn(i, other);
    });
    return cut;
  };
  mainLines.forEach((line, i) => {
    cuts[i].push({ along: 0, point: line[0], node: -1 }, { along: lengthMeters(line), point: line[line.length - 1], node: -1 });
  });
  joinSharedStretches(mainLines, addCutOn);

  const pins = [
    ...startingPoints.filter((p) => p.geoJson && p.geoJson.coordinates).map((p) => ({
      name: p.name, kind: 'startingPoint', position: p.geoJson.coordinates, source: p,
    })),
    ...junctions.filter((j) => j.isActive !== false).map((j) => ({
      name: j.name, kind: 'junction', position: j.location.coordinates, source: j,
    })),
  ];
  const pinCuts = [];
  for (const pin of pins) {
    const snap = nearestOnLines(mainLines, pin.position);
    if (!snap || snap.distance > MAX_PIN_CONNECTOR_METERS) continue;
    pinCuts.push({ pin, cut: addCut(pin.position), offset: snap.distance });
  }
  const branchStartCuts = new Map();
  for (const leg of branchLegs) {
    const start = leg.geometry.coordinates[0];
    const snap = nearestOnLines(mainLines, start);
    if (snap && snap.distance <= JOIN_METERS) branchStartCuts.set(leg.legId, addCut(start));
  }

  // Main-road edges between consecutive cuts.
  mainLegs.forEach((leg, i) => {
    const line = leg.geometry.coordinates;
    const list = cuts[i].sort((a, b) => a.along - b.along);
    list.forEach((c) => { c.node = g.nodeAt(c.point); });
    for (let k = 1; k < list.length; k += 1) {
      const a = list[k - 1];
      const b = list[k];
      if (a.node === b.node) continue;
      const piece = slice(line, a, b);
      const { forward, reverse } = g.addEdge(a.node, b.node, 'main', leg, piece);
      g.mainEdges.push({ a: a.node, b: b.node, points: piece, meters: lengthMeters(piece), fromA: forward, fromB: reverse || forward });
    }
  });

  // Starting points and junctions: their own node, joined to the road by a walk when the pin stands off it.
  for (const { pin, cut, offset } of pinCuts) {
    let node;
    if (offset < MIN_CONNECTOR_METERS) {
      node = cut.node;
    } else {
      node = g.newNode(pin.position);
      g.addEdge(node, cut.node, 'connector', null, [pin.position, cut.point]);
    }
    g.pins.set(norm(pin.name), { node, name: pin.name, position: pin.position, kind: pin.kind });
    if (pin.kind === 'startingPoint') g.startingPoints.push({ name: pin.name, node, source: pin.source });
  }
  // Pins too far from the road (a port on another island) still need a node, for the sea legs to meet.
  for (const pin of pins) {
    if (g.pins.has(norm(pin.name))) continue;
    const node = g.newNode(pin.position);
    g.pins.set(norm(pin.name), { node, name: pin.name, position: pin.position, kind: pin.kind });
    if (pin.kind === 'startingPoint') g.startingPoints.push({ name: pin.name, node, source: pin.source });
  }

  // Spurs and trails.
  for (const leg of branchLegs) {
    const line = leg.geometry.coordinates;
    const startCut = branchStartCuts.get(leg.legId);
    const pinStart = g.pins.get(norm(leg.fromName));
    const from = startCut ? startCut.node : (pinStart && distanceMeters(pinStart.position, line[0]) <= JOIN_METERS ? pinStart.node : g.nodeAt(line[0]));
    const geometry = startCut ? [startCut.point, ...line] : line;
    const to = g.nodeAt(line[line.length - 1]);
    g.addEdge(from, to, leg.kind, leg, geometry);
    g.destinationEnds.set(norm(leg.toName), { node: to, point: line[line.length - 1] });
  }

  // Sea legs join port nodes by name; an end that is a destination (an island) gets its own node.
  for (const leg of seaLegs) {
    const line = leg.geometry.coordinates;
    const fromPin = g.pins.get(norm(leg.fromName));
    const toPin = g.pins.get(norm(leg.toName));
    const from = fromPin ? fromPin.node : g.nodeAt(line[0]);
    const to = toPin ? toPin.node : g.nodeAt(line[line.length - 1]);
    const geometry = [fromPin ? g.nodes[from] : line[0], ...line.slice(1, -1), toPin ? g.nodes[to] : line[line.length - 1]];
    g.addEdge(from, to, 'sea', leg, geometry);
    if (!toPin) g.destinationEnds.set(norm(leg.toName), { node: to, point: line[line.length - 1] });
    if (!fromPin && leg.bidirectional !== false) g.destinationEnds.set(norm(leg.fromName), { node: from, point: line[0] });
  }
  return g;
}

let cache = { key: null, graph: null };

/**
 * The legs that count for the Phase 4 switch: with it OFF, parts tagged 'add' are left out (the network is exactly
 * as before Phase 4); with it ON, parts tagged 'retire' are left out.
 */
function legsForSwitch(legs, composeSeaTrips) {
  return legs.filter((l) => (composeSeaTrips ? l.phase4 !== 'retire' : l.phase4 !== 'add'));
}

/** The graph for the current network, rebuilt only when a part or a starting point has changed. */
async function loadNetworkGraph() {
  const [version, startingPoints, params] = await Promise.all([
    NetworkSettings.current(),
    StartingPoint.find({ geoJson: { $ne: null } }).select('name municipality type status geoJson updatedAt').lean(),
    getAlgorithmParameters(),
  ]);
  const walkingKmh = params.speeds.walking;
  const newest = startingPoints.reduce((max, p) => Math.max(max, new Date(p.updatedAt || 0).getTime()), 0);
  const seaOn = Boolean(params.composeSeaTrips);
  const key = `${version}|${startingPoints.length}|${newest}|${walkingKmh}|${seaOn}`;
  if (cache.key === key) return { graph: cache.graph, params };
  const [legs, junctions] = await Promise.all([NetworkLeg.find({ isActive: true }).lean(), NetworkJunction.find({ isActive: true }).lean()]);
  const graph = buildGraph({ legs: legsForSwitch(legs, seaOn), junctions, startingPoints, walkingKmh });
  cache = { key, graph };
  return { graph, params };
}

/** For tests: forget the cached graph. */
function resetGraphCache() {
  cache = { key: null, graph: null };
}

module.exports = { NetworkGraph, buildGraph, loadNetworkGraph, resetGraphCache, norm, legsForSwitch };
