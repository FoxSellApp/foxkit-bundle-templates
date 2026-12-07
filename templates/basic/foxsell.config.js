export default {
  name: "Basic",
  group: "Tiered Bundle Builder",
  subgroup: "",
  description: `Build your own bundle with selectable tiers and category-based browsing.

- Choose bundle tiers with fixed prices or percentage discounts
- Browse products by category and choose variants and quantities
- View product details in an interactive drawer
- Track bundle progress and select optional add-ons
- Review selections in a sticky desktop summary or expandable mobile summary`,
  entrypoint: "./src/entries/index.js",
  overwriteTemplates: true,
}
