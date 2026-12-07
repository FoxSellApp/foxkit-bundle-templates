export default {
  name: "Shade",
  group: "Fixed Bundle with Infinite Variants",
  subgroup: "For product page use",
  description: "A curated set of products where customers choose their preferred variants.\n\n- Choose variants for each product in the bundle\n- Build bundles directly on the product page\n- Supports Shopify theme blocks",
  entrypoint: "./src/entries/index.js",
  /** When false, skip copying files under `src/templates/` (preserves theme/dist templates). */
  overwriteTemplates: true,
}
