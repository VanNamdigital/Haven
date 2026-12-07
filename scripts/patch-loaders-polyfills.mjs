import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const roots = [path.resolve("node_modules")];
const targetSuffix = path.join("@loaders.gl", "polyfills", "dist");
const relativeNodeImportPattern = /(['"])(\.{1,2}\/[^'"]+\.node)\1/g;

function walk(directory, matches = []) {
  if (!existsSync(directory)) {
    return matches;
  }

  for (const entry of readdirSync(directory)) {
    const fullPath = path.join(directory, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      walk(fullPath, matches);
    } else if (fullPath.endsWith(".js") && fullPath.includes(targetSuffix)) {
      matches.push(fullPath);
    }
  }

  return matches;
}

for (const root of roots) {
  for (const filePath of walk(root)) {
    let contents = readFileSync(filePath, "utf8");
    const nextContents = contents.replace(
      relativeNodeImportPattern,
      (_, quote, specifier) => `${quote}${specifier}.js${quote}`,
    );
    const changed = nextContents !== contents;
    if (changed) {
      writeFileSync(filePath, nextContents);
      console.log(`Patched loaders.gl polyfills ESM imports: ${filePath}`);
    }
  }
}

function patchXeokitIfcParser(root) {
  const parserPath = path.join(
    root,
    "@xeokit",
    "xeokit-convert",
    "src",
    "parsers",
    "parseIFCIntoXKTModel.js",
  );
  if (!existsSync(parserPath)) {
    return;
  }

  let contents = readFileSync(parserPath, "utf8");
  let nextContents = contents;
  const alreadyOptimized = nextContents.includes("skipPropertySets = false");

  if (!alreadyOptimized) {
    nextContents = nextContents.replace(
      /(\s+stats = \{\},\r?\n\s+log)(\r?\n\s+\}\) \{)/,
      "$1,\n                                  skipPropertySets = false$2",
    );
    nextContents = nextContents.replace(
      'log("Using parser: parseIFCIntoXKTModel");',
      'log("Using parser: parseIFCIntoXKTModel [optimized for large files]");',
    );
    nextContents = nextContents.replace(
      "ifcAPI.SetWasmPath(wasmPath);",
      "ifcAPI.SetWasmPath(wasmPath, true);",
    );
    nextContents = nextContents.replace(
      "            parsePropertySets(ctx);",
      `            if (!skipPropertySets) {
                parsePropertySets(ctx);
            } else if (log) {
                log("Skipping property set parsing (skipPropertySets=true)");
            }`,
    );
    nextContents = nextContents.replace(
      `        const flatMesh = flatMeshes.get(i);
        createObject(ctx, flatMesh);`,
      `        const flatMesh = flatMeshes.get(i);
        createObject(ctx, flatMesh);
        if (typeof flatMesh.delete === 'function') {
            try { flatMesh.delete(); } catch (e) { /* ignore */ }
        }`,
    );
    nextContents = nextContents.replace(
      `        const flatMesh = ctx.ifcAPI.GetFlatMesh(ctx.modelID, ifcSpaceId);
        createObject(ctx, flatMesh);`,
      `        const flatMesh = ctx.ifcAPI.GetFlatMesh(ctx.modelID, ifcSpaceId);
        createObject(ctx, flatMesh);
        if (typeof flatMesh.delete === 'function') {
            try { flatMesh.delete(); } catch (e) { /* ignore */ }
        }`,
    );
  }
  nextContents = nextContents.replace(
    `    if (ctx.excludeTypes && (!metaObject || ctx.excludeTypes[metaObject.metaObjectType])) {
        console.log("excluding: " + metaObjectId)
        return;
    }`,
    `    if (ctx.excludeTypes && (!metaObject || ctx.excludeTypes[metaObject.metaObjectType])) {
        return;
    }`,
  );
  if (!alreadyOptimized) {
    nextContents = nextContents.replace(
      `            // De-interleave vertex arrays

            const positions = [];
            const normals = [];

            for (let k = 0, lenk = vertexData.length / 6; k < lenk; k++) {
                positions.push(vertexData[k * 6 + 0]);
                positions.push(vertexData[k * 6 + 1]);
                positions.push(vertexData[k * 6 + 2]);
            }

            if (!ctx.autoNormals) {
                for (let k = 0, lenk = vertexData.length / 6; k < lenk; k++) {
                    normals.push(vertexData[k * 6 + 3]);
                    normals.push(vertexData[k * 6 + 4]);
                    normals.push(vertexData[k * 6 + 5]);
                }
            }`,
      `            // Use typed arrays for de-interleaving to reduce memory pressure on large IFC files.
            const numVertices = vertexData.length / 6;
            const positions = new Float64Array(numVertices * 3);

            for (let k = 0; k < numVertices; k++) {
                const src = k * 6;
                const dst = k * 3;
                positions[dst] = vertexData[src];
                positions[dst + 1] = vertexData[src + 1];
                positions[dst + 2] = vertexData[src + 2];
            }

            let normals = null;
            if (!ctx.autoNormals) {
                normals = new Float64Array(numVertices * 3);
                for (let k = 0; k < numVertices; k++) {
                    const src = k * 6;
                    const dst = k * 3;
                    normals[dst] = vertexData[src + 3];
                    normals[dst + 1] = vertexData[src + 4];
                    normals[dst + 2] = vertexData[src + 5];
                }
            }`,
    );
    nextContents = nextContents.replace(
      "                normals: ctx.autoNormals ? null : normals,",
      "                normals: normals,",
    );
    nextContents = nextContents.replace(
      `            ctx.stats.numTriangles += (indices.length / 3);
        }`,
      `            ctx.stats.numTriangles += (indices.length / 3);

            if (typeof geometry.delete === 'function') {
                try { geometry.delete(); } catch (e) { /* ignore */ }
            }
        }`,
    );
  }

  if (nextContents !== contents) {
    writeFileSync(parserPath, nextContents);
    console.log(
      `Patched xeokit IFC parser for large-file conversion: ${parserPath}`,
    );
  }
}

function patchXeokitEdgeWarning(root) {
  const modelPath = path.join(
    root,
    "@xeokit",
    "xeokit-convert",
    "src",
    "XKTModel",
    "XKTModel.js",
  );
  if (!existsSync(modelPath)) {
    return;
  }

  const contents = readFileSync(modelPath, "utf8");
  const nextContents = contents.replace(
    `            } else {
                console.warn("[XKTModel.createGeometry] Geometry has too many triangles for edge calculation. Number of indices: "`,
    `            } else if (this.maxIndicesForEdge > 0) {
                console.warn("[XKTModel.createGeometry] Geometry has too many triangles for edge calculation. Number of indices: "`,
  );

  if (nextContents !== contents) {
    writeFileSync(modelPath, nextContents);
    console.log(
      `Patched xeokit edge-warning noise for disabled edges: ${modelPath}`,
    );
  }
}

for (const root of roots) {
  patchXeokitIfcParser(root);
  patchXeokitEdgeWarning(root);
}
