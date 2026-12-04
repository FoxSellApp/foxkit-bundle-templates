export default {
  name: "Step",
  group: "Step by Step Builder",
  subgroup: "",
  description: "Guided builder that walks through one category at a time, with quantity rules and progress",
  entrypoint: "./src/entries/index.js",
  /** When false, skip copying files under `src/templates/` (preserves theme/dist templates). */
  overwriteTemplates: true,
}
