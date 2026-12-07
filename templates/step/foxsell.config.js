export default {
  name: "Step",
  group: "Guided Steps Bundle Builder",
  subgroup: "",
  description: "A guided, step-by-step flow to build the perfect bundle.\n\n- Walk through one category at a time\n- Set quantity rules for each step\n- Track progress through the builder\n- Guide customers through product selection",
  entrypoint: "./src/entries/index.js",
  /** When false, skip copying files under `src/templates/` (preserves theme/dist templates). */
  overwriteTemplates: true,
}
