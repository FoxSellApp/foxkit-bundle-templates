export default {
  name: "Glow",
  group: "Tiered Bundle Builder",
  subgroup: "",
  description: "Tiered pricing so bigger boxes get better deals.\n\n- Two-step bundle-building experience\n- Browse products by category\n- Tiered quantity-based pricing\n- Add-ons and free gifts\n- Sticky bundle summary",
  entrypoint: "./src/entries/index.js",
  /** When false, skip copying files under `src/templates/` (preserves theme/dist templates). */
  overwriteTemplates: true,
}
