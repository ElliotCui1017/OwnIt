import { ui } from "./i18n.js";
import { goalEvidence } from "./targets.js";
import {
  stateLabel,
  treatmentOf,
  treatmentLabels,
} from "./priority.js";
// Concepts arrive in prerequisite order, so a single pass assigns graph columns.
export function mapLayout(nodes, width = 320, height = 138) {
  const depths = [];
  const columns = [];
  nodes.forEach((node, i) => {
    const depth = node.requires.length
      ? 1 + Math.max(...node.requires.map((p) => depths[p]))
      : 0;
    depths[i] = depth;
    (columns[depth] ??= []).push(i);
  });
  const points = [];
  for (const [depth, column] of columns.entries()) {
    column.forEach((index, row) => {
      points[index] = {
        x:
          columns.length === 1
            ? width / 2
            : 26 + (depth * (width - 52)) / (columns.length - 1),
        y: ((row + 0.5) * height) / column.length,
      };
    });
  }
  return points;
}

export function dependencyDiagram(nodes, selected, escape, goal) {
  const height = Math.max(138, nodes.length * 36);
  const points = mapLayout(nodes, 320, height);
  const edges = nodes.flatMap((node, i) =>
    node.requires.map((parent) => {
      const a = points[parent],
        b = points[i];
      if (points.some((p) => p.x > a.x && p.x < b.x)) {
        const middle = (a.x + b.x) / 2;
        const bend = (a.y + b.y) / 2 < height / 2 ? height - 6 : 6;
        return `<path class="long-edge" d="M ${a.x + 13} ${a.y} Q ${middle} ${bend} ${b.x - 17} ${b.y - 3}" marker-end="url(#arrow)"/>`;
      }
      const distance = Math.hypot(b.x - a.x, b.y - a.y);
      const dx = (b.x - a.x) / distance,
        dy = (b.y - a.y) / distance;
      return `<line x1="${a.x + 15 * dx}" y1="${a.y + 15 * dy}" x2="${b.x - 19 * dx}" y2="${b.y - 19 * dy}" marker-end="url(#arrow)"/>`;
    }),
  );
  const vertices = nodes.map((node, i) => {
    const label = escape(node.title),
      point = points[i];
    const evidence = goalEvidence(node, goal);
    const status = evidence.last
      ? ui(stateLabel[evidence.state])
      : ui("Not assessed");
    return `<g class="vertex ${evidence.state} ${i === selected ? "picked" : ""}" data-node="${i}" tabindex="0" role="button" aria-label="${ui("Inspect concept")} ${i + 1}: ${label}" transform="translate(${point.x} ${point.y})">
      <title>${label} · ${status} · ${ui(treatmentLabels[treatmentOf(node)])}</title><circle r="14"/><text text-anchor="middle" dy=".34em">${i + 1}</text></g>`;
  });
  return `<figure class="dependency"><figcaption>${ui("Prerequisite map")}</figcaption>
    <svg viewBox="0 0 320 ${height}" aria-label="${ui("Dependencies from left to right")}">
      <defs><marker id="arrow" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0,0 L5,2.5 L0,5 Z"/></marker></defs>
      ${edges.join("")}${vertices.join("")}
    </svg></figure>`;
}
