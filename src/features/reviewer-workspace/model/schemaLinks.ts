/** A measured box, in the diagram's own coordinates. */
export type Rect = { left: number; top: number; right: number; bottom: number };

/** What the diagram's lines are routed around, measured after layout. */
export type SchemaLinksLayout = {
  /** The open group's button. */
  group: Rect;
  /** The nodes column: its right edge is the left of the gutter beside the detail. */
  column: Rect;
  /** Each node's button, in the order the lines are drawn. */
  nodes: Rect[];
  /** The headings among the nodes, which a line may not cross either. */
  headings: Rect[];
  /** The selected node, by index into `nodes`, with its detail card and that card's title. */
  selected: { node: number; card: Rect; title: Rect } | null;
};

/** One line's path data, and the node it joins to the group, or to the detail. */
export type SchemaLink = { d: string; node: number; toDetail: boolean };

/** How far in from a node's corner a line meets its top or bottom edge. */
const EDGE_INSET = 16;
/** The row gap assumed below a node nothing sits under. */
const OPEN_GAP = 12;

const midY = (rect: Rect) => (rect.top + rect.bottom) / 2;
const overlapsX = (rect: Rect, left: number, right: number) =>
  rect.left < right && rect.right > left;

/**
 * The diagram's lines, each run only through empty space: the gutter beside a
 * column and the gaps between rows. A curve's handles reach halfway across its
 * gutter, so it stays inside it. In a row gap two lines share, the line leaving
 * the selected node runs a third of the way down and the line entering a node
 * two thirds down.
 */
export function routeSchemaLinks(layout: SchemaLinksLayout): SchemaLink[] {
  const { group, column, nodes, headings, selected } = layout;
  if (nodes.length === 0) return [];
  const obstacles = [...nodes, ...headings];
  const gutterLeft = group.right;
  const gutterRight = Math.min(...nodes.map((node) => node.left));
  const reach = (gutterRight - gutterLeft) / 2;
  const firstColumn = (node: Rect) => node.left <= gutterRight + 1;
  const fromGroup = `M ${group.right} ${midY(group)} C ${group.right + reach} ${midY(group)}`;

  const links = nodes.map((node, index): SchemaLink => {
    if (firstColumn(node)) {
      const y = midY(node);
      return { d: `${fromGroup}, ${gutterRight - reach} ${y}, ${gutterRight} ${y}`, node: index, toDetail: false };
    }
    const x = node.left + EDGE_INSET;
    const above = obstacles.filter((rect) => rect.bottom <= node.top + 0.5 && overlapsX(rect, gutterRight, x));
    const gapTop = above.length ? Math.max(...above.map((rect) => rect.bottom)) : node.top - OPEN_GAP;
    const lane = gapTop + ((node.top - gapTop) * 2) / 3;
    const turn = node.top - lane;
    return {
      d: `${fromGroup}, ${gutterRight - reach} ${lane}, ${gutterRight} ${lane} L ${x - turn} ${lane} Q ${x} ${lane}, ${x} ${node.top}`,
      node: index,
      toDetail: false,
    };
  });
  if (!selected) return links;

  const node = nodes[selected.node];
  const endX = selected.card.left;
  const endY = midY(selected.title);
  const detailReach = (endX - column.right) / 2;
  const toTitle = (x: number, y: number) =>
    `C ${x + detailReach} ${y}, ${endX - detailReach} ${endY}, ${endX} ${endY}`;
  if (!firstColumn(node)) {
    links.push({ d: `M ${node.right} ${midY(node)} ${toTitle(node.right, midY(node))}`, node: selected.node, toDetail: true });
    return links;
  }
  const x = node.right - EDGE_INSET;
  const below = obstacles.filter((rect) => rect.top >= node.bottom - 0.5 && overlapsX(rect, x, column.right));
  const gapBottom = below.length ? Math.min(...below.map((rect) => rect.top)) : node.bottom + OPEN_GAP;
  const lane = node.bottom + (gapBottom - node.bottom) / 3;
  const turn = lane - node.bottom;
  links.push({
    d: `M ${x} ${node.bottom} Q ${x} ${lane}, ${x + turn} ${lane} L ${column.right} ${lane} ${toTitle(column.right, lane)}`,
    node: selected.node,
    toDetail: true,
  });
  return links;
}
