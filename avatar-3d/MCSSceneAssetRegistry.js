(function(root, factory){
  "use strict";
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.MCSSceneAssetRegistry = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function(){
  "use strict";

  var SCHEMA_VERSION = "1.0.0";
  var CATEGORIES = [
    "character", "npc", "pet", "wearable", "prop", "furniture",
    "decor", "product", "set-piece", "architecture", "environment"
  ];
  var TEXTURE_KEYS = ["baseColor", "normal", "roughness", "metalness", "ao", "emissive"];
  var MATERIAL_ROLES = [
    "skin", "lips", "hair", "fabric", "denim", "metal", "gold", "chrome",
    "glass", "wood", "stone", "emissive", "plastic", "leather", "rubber", "water"
  ];

  function isFiniteVector(value, length){
    return Array.isArray(value) && value.length === length &&
      value.every(function(component){ return typeof component === "number" && Number.isFinite(component); });
  }

  function validAssetUrl(value){
    if (typeof value !== "string" || !value.trim()) return false;
    var url = value.trim();
    if (/[\\\x00-\x1f]/.test(url) || /^(javascript|data|blob|file):/i.test(url) || url.indexOf("//") === 0) return false;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return /^https:\/\//i.test(url);
    return url.split(/[?#]/)[0].split("/").every(function(segment){ return segment !== ".."; });
  }

  function validateDescriptor(asset){
    var errors = [];
    if (!asset || typeof asset !== "object" || Array.isArray(asset)) return ["asset descriptor must be an object"];
    if (typeof asset.id !== "string" || !/^[a-z0-9][a-z0-9._-]*$/.test(asset.id)) errors.push("id must be a stable lowercase identifier");
    if (CATEGORIES.indexOf(asset.category) < 0) errors.push("category must be one of: " + CATEGORIES.join(", "));
    if (!validAssetUrl(asset.url)) errors.push("url must be a safe project-relative path or HTTPS URL");
    if (asset.format !== "glb" && asset.format !== "gltf") errors.push("format must be glb or gltf");

    var provenance = asset.provenance;
    if (!provenance || typeof provenance !== "object" || Array.isArray(provenance)) errors.push("provenance is required");
    else ["owner", "license", "source", "permittedUse"].forEach(function(key){
      if (typeof provenance[key] !== "string" || !provenance[key].trim()) errors.push("provenance." + key + " is required");
    });

    if (asset.version != null && (typeof asset.version !== "string" || !/^\d+\.\d+\.\d+$/.test(asset.version))) errors.push("version must use semantic x.y.z format");
    if (["all", "teen", "adult"].indexOf(asset.ageBand) < 0) errors.push("ageBand is required and must be all, teen, or adult");
    if (asset.unit != null && ["m", "cm", "mm"].indexOf(asset.unit) < 0) errors.push("unit must be m, cm, or mm");
    if (asset.scale != null && (typeof asset.scale !== "number" || !Number.isFinite(asset.scale) || asset.scale <= 0)) errors.push("scale must be a positive finite number");
    if (asset.pivot != null && !isFiniteVector(asset.pivot, 3)) errors.push("pivot must contain three finite coordinates");
    if (asset.pivotConvention != null && ["origin-center", "origin-bottom-center", "custom"].indexOf(asset.pivotConvention) < 0) errors.push("invalid pivotConvention");
    if (asset.pivotConvention === "custom" && !asset.pivot) errors.push("custom pivotConvention requires pivot coordinates");
    if (asset.previewUrl != null && !validAssetUrl(asset.previewUrl)) errors.push("previewUrl must be a safe project-relative path or HTTPS URL");

    if (asset.bounds != null){
      var bounds = asset.bounds;
      if (!bounds || !isFiniteVector(bounds.min, 3) || !isFiniteVector(bounds.max, 3) ||
          bounds.min.some(function(value, index){ return value > bounds.max[index]; })) errors.push("bounds must contain finite ordered min/max vectors");
    }
    if (asset.tags != null){
      if (!Array.isArray(asset.tags) || asset.tags.some(function(tag){ return typeof tag !== "string" || !tag.trim(); })) errors.push("tags must be an array of non-empty strings");
      else if (new Set(asset.tags).size !== asset.tags.length) errors.push("tags must be unique");
    }
    if (asset.materialRoles != null){
      if (!Array.isArray(asset.materialRoles) || asset.materialRoles.some(function(role){ return MATERIAL_ROLES.indexOf(role) < 0; })) errors.push("materialRoles contains an unsupported role");
      else if (new Set(asset.materialRoles).size !== asset.materialRoles.length) errors.push("materialRoles must be unique");
    }
    if (asset.textures != null){
      if (!asset.textures || typeof asset.textures !== "object" || Array.isArray(asset.textures)) errors.push("textures must be an object");
      else Object.keys(asset.textures).forEach(function(key){
        if (TEXTURE_KEYS.indexOf(key) < 0 || !validAssetUrl(asset.textures[key])) errors.push("invalid texture reference: " + key);
      });
    }
    if (asset.lods != null){
      if (!Array.isArray(asset.lods)) errors.push("lods must be an array");
      else asset.lods.forEach(function(lod){
        if (!lod || !validAssetUrl(lod.url) || ["glb", "gltf"].indexOf(lod.format) < 0 ||
            !Number.isInteger(lod.maxTriangles) || lod.maxTriangles < 1 ||
            (lod.maxVertices != null && (!Number.isInteger(lod.maxVertices) || lod.maxVertices < 3))) errors.push("invalid LOD descriptor");
      });
    }
    return errors;
  }

  function validateManifest(manifest){
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return ["manifest must be an object"];
    var errors = [];
    if (manifest.schemaVersion !== SCHEMA_VERSION) errors.push("unsupported schemaVersion");
    if (!Array.isArray(manifest.assets)) return errors.concat(["assets must be an array"]);
    var seen = Object.create(null);
    manifest.assets.forEach(function(asset, index){
      validateDescriptor(asset).forEach(function(error){ errors.push("assets[" + index + "]: " + error); });
      if (asset && typeof asset.id === "string"){
        if (seen[asset.id]) errors.push("duplicate asset id: " + asset.id);
        seen[asset.id] = true;
      }
    });
    return errors;
  }

  function clone(value){
    return JSON.parse(JSON.stringify(value));
  }

  function create(manifest){
    var errors = validateManifest(manifest);
    if (errors.length) throw new TypeError("Scene asset manifest rejected: " + errors.join("; "));
    var records = manifest.assets.map(clone);
    var byId = Object.create(null);
    records.forEach(function(asset){ byId[asset.id] = asset; });

    function copyList(list){ return list.map(clone); }
    return {
      schemaVersion: SCHEMA_VERSION,
      get: function(id){ return byId[id] ? clone(byId[id]) : null; },
      list: function(){ return copyList(records); },
      byCategory: function(category){
        if (CATEGORIES.indexOf(category) < 0) return [];
        return copyList(records.filter(function(asset){ return asset.category === category; }));
      },
      forAgeBand: function(ageBand){
        if (["all", "teen", "adult"].indexOf(ageBand) < 0) return [];
        return copyList(records.filter(function(asset){ return asset.ageBand === "all" || asset.ageBand === ageBand; }));
      },
      search: function(query){
        var term = String(query || "").trim().toLowerCase();
        if (!term) return copyList(records);
        return copyList(records.filter(function(asset){
          return asset.id.toLowerCase().indexOf(term) >= 0 ||
            (asset.tags || []).some(function(tag){ return tag.toLowerCase().indexOf(term) >= 0; });
        }));
      },
      categories: function(){ return CATEGORIES.slice(); },
      count: function(){ return records.length; }
    };
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    categories: CATEGORIES.slice(),
    validateDescriptor: validateDescriptor,
    validateManifest: validateManifest,
    create: create
  };
});
