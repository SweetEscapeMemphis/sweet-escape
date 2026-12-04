const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export const restockAssets = '<link rel="stylesheet" href="/restock-alerts.css?v=3">\n    <script type="module" src="/restock-alerts.js?v=6"></script>';

export function restockButton(group, id, name) {
  return `<button class="restock-button" type="button" data-restock-item="${escape(`${group}/${id}`)}" data-restock-name="${escape(name)}" aria-label="Notify me when ${escape(name)} is in stock">Notify me</button>`;
}
