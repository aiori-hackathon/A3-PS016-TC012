// Use the same cell identities on the canvas, SVG topology and event strips.
const colors = ["#ffc365", "#54e5ad", "#be9aff"];

export function cellColor(id: number) {
  return colors[(id - 1) % colors.length] ?? "#bebebe";
}
