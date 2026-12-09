"use strict";
const assert = require("node:assert/strict");
const Registry = require("../avatar-3d/MCSSceneAssetRegistry.js");

const provenance = {
  owner: "Main Character Social",
  license: "CC0-1.0",
  source: "project-created-test-fixture",
  permittedUse: "project test fixture"
};
const categories = Registry.categories;
assert.deepEqual(categories, [
  "character", "npc", "pet", "wearable", "prop", "furniture",
  "decor", "product", "set-piece", "architecture", "environment"
]);

const assets = categories.map((category, index) => ({
  id: "scene-" + category,
  category,
  ageBand: ["all", "teen", "adult"][index % 3],
  url: "assets/scene/" + category + ".glb",
  format: "glb",
  provenance,
  version: "1.0.0",
  unit: "m",
  scale: 1,
  pivot: [0, 0, 0],
  pivotConvention: "origin-bottom-center",
  bounds: { min: [-1, 0, -1], max: [1, 2 + index, 1] },
  tags: [category, "fixture"],
  materialRoles: ["wood", "fabric"],
  textures: { baseColor: "assets/textures/base-color.png", normal: "assets/textures/normal.png" },
  lods: [{ url: "assets/scene/" + category + "-low.glb", format: "glb", maxTriangles: 1200, maxVertices: 900 }]
}));

const schema = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "../docs/scene-asset-manifest.schema.json"), "utf8"));
assert.deepEqual(schema.$defs.asset.properties.category.enum, categories);
assert.deepEqual(schema.$defs.asset.properties.ageBand.enum, ["all", "teen", "adult"]);
assert.deepEqual(schema.$defs.asset.required, ["id", "category", "url", "format", "provenance"]);
const manifest = { schemaVersion: "1.0.0", assets };
assert.deepEqual(Registry.validateManifest(manifest), []);
const registry = Registry.create(manifest);
assert.equal(registry.count(), categories.length);
assert.equal(registry.get("scene-pet").category, "pet");
assert.equal(registry.byCategory("furniture").length, 1);
assert.ok(registry.forAgeBand("teen").every(asset => asset.ageBand === "all" || asset.ageBand === "teen"));
assert.ok(registry.forAgeBand("adult").every(asset => asset.ageBand === "all" || asset.ageBand === "adult"));
assert.equal(registry.forAgeBand("unknown").length, 0);
assert.equal(registry.search("fixture").length, categories.length);
assert.equal(registry.search("runway").length, 0);
assert.equal(registry.get("missing"), null);
assert.deepEqual(registry.byCategory("not-a-category"), []);

const returned = registry.get("scene-pet");
returned.provenance.owner = "mutated";
assert.equal(registry.get("scene-pet").provenance.owner, "Main Character Social", "registry reads must not expose mutable internal records");

assert.ok(Registry.validateManifest({ schemaVersion: "1.0.0", assets: [assets[0], assets[0]] }).some(x => x.includes("duplicate asset id")));
assert.ok(Registry.validateDescriptor({ ...assets[0], category: "avatar-slot-only" }).some(x => x.includes("category")));
assert.ok(Registry.validateDescriptor({ ...assets[0], ageBand: "unverified" }).some(x => x.includes("ageBand")));
assert.ok(Registry.validateDescriptor({ ...assets[0], ageBand: undefined }).some(x => x.includes("ageBand")), "unclassified assets must fail closed");
const unclassified = Registry.create({ schemaVersion: "1.0.0", assets: [{ ...assets[0], ageBand: "all" }, { ...assets[1], id: "scene-unclassified", ageBand: undefined }] });
assert.equal(unclassified.forAgeBand("teen").some(asset => asset.id === "scene-unclassified"), false, "unclassified assets must never enter teen catalog");
assert.equal(unclassified.forAgeBand("adult").some(asset => asset.id === "scene-unclassified"), false, "unclassified assets must never enter adult catalog");
assert.ok(Registry.validateDescriptor({ ...assets[0], url: "javascript:alert(1)" }).some(x => x.includes("url")));
assert.ok(Registry.validateDescriptor({ ...assets[0], url: "../private/model.glb" }).some(x => x.includes("url")));
assert.ok(Registry.validateDescriptor({ ...assets[0], format: "fbx" }).some(x => x.includes("format")));
assert.ok(Registry.validateDescriptor({ ...assets[0], provenance: null }).some(x => x.includes("provenance")));
assert.ok(Registry.validateDescriptor({ ...assets[0], pivot: [0, NaN, 0] }).some(x => x.includes("pivot")));
assert.ok(Registry.validateDescriptor({ ...assets[0], scale: 0 }).some(x => x.includes("scale")));
assert.ok(Registry.validateDescriptor({ ...assets[0], bounds: { min: [2, 0, 0], max: [1, 1, 1] } }).some(x => x.includes("bounds")));
assert.ok(Registry.validateDescriptor({ ...assets[0], textures: { diffuse: "assets/diffuse.png" } }).some(x => x.includes("texture")));
assert.throws(() => Registry.create({ schemaVersion: "2.0.0", assets }), /unsupported schemaVersion/);
assert.deepEqual(Registry.validateManifest({ schemaVersion: "1.0.0", assets: [] }), [], "empty catalog is valid until verified assets are approved");

console.log("Scene asset registry smoke: PASS — 11 categories, provenance, URL safety, transforms, bounds, PBR maps, LODs, duplicate IDs, immutable reads.");
