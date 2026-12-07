export default {
  name: "Base",
  group: "Tiered Bundle Builder",
  subgroup: "",
  description: "Build your bundle in one place with an all-at-once product grid.\n\n- Browse products together in a single grid\n- Choose product options as you build\n- Tiered quantity-based pricing\n- Sticky bundle summary",
  entrypoint: "./src/entries/index.js",
  /** When false, skip copying files under `src/templates/` (preserves theme/dist templates). */
  overwriteTemplates: true,
}
