import { glob, readFile } from "node:fs/promises";
import path from "node:path";

const packageFiles = await Array.fromAsync(glob("packages/*/package.json"));
const appFiles = await Array.fromAsync(glob("apps/*/package.json"));
const [packages, apps] = await Promise.all([
  Promise.all(
    packageFiles.map(async (file) => ({
      file,
      manifest: JSON.parse(await readFile(file, "utf8")),
    })),
  ),
  Promise.all(
    appFiles.map(async (file) => ({ file, manifest: JSON.parse(await readFile(file, "utf8")) })),
  ),
]);
const domain = packages.find(({ manifest }) => manifest.name === "@longtail/domain");
const riskEngine = packages.find(({ manifest }) => manifest.name === "@longtail/risk-engine");

if (!domain) {
  throw new Error("@longtail/domain package is missing");
}
if (!riskEngine) {
  throw new Error("@longtail/risk-engine package is missing");
}

const runtimeDependencies = Object.keys(domain.manifest.dependencies ?? {});
const developmentDependencies = Object.keys(domain.manifest.devDependencies ?? {});
const forbiddenDependencies = [...runtimeDependencies, ...developmentDependencies].filter(
  (dependency) => dependency !== "typescript",
);

if (forbiddenDependencies.length > 0) {
  throw new Error(
    `Domain package must remain dependency-free: ${forbiddenDependencies.join(", ")}`,
  );
}

const riskEngineDependencies = Object.keys(riskEngine.manifest.dependencies ?? {});
if (riskEngineDependencies.length !== 1 || riskEngineDependencies[0] !== "@longtail/domain") {
  throw new Error(
    "@longtail/risk-engine must depend only on the provider-neutral @longtail/domain package",
  );
}

const applicationNames = new Set(apps.map(({ manifest }) => manifest.name));
const packageNames = new Set(packages.map(({ manifest }) => manifest.name));
const dependencyGraph = new Map();

for (const { manifest } of packages) {
  const dependencies = Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
  });
  const applicationImports = dependencies.filter((dependency) => applicationNames.has(dependency));

  if (applicationImports.length > 0) {
    throw new Error(
      `${manifest.name} must not depend on application packages: ${applicationImports.join(", ")}`,
    );
  }

  const internalDependencies = dependencies.filter((dependency) =>
    dependency.startsWith("@longtail/"),
  );
  const missingPackages = internalDependencies.filter(
    (dependency) => !packageNames.has(dependency),
  );
  if (missingPackages.length > 0) {
    throw new Error(
      `${manifest.name} references missing workspace packages: ${missingPackages.join(", ")}`,
    );
  }

  dependencyGraph.set(manifest.name, internalDependencies);
}

const visiting = new Set();
const visited = new Set();
function visit(packageName) {
  if (visiting.has(packageName))
    throw new Error(`Workspace package dependency cycle detected at ${packageName}`);
  if (visited.has(packageName)) return;

  visiting.add(packageName);
  for (const dependency of dependencyGraph.get(packageName) ?? []) visit(dependency);
  visiting.delete(packageName);
  visited.add(packageName);
}

for (const packageName of packageNames) visit(packageName);

const rootPath = path.resolve(".");
console.info(
  `Architecture check passed for ${packages.length} shared packages at ${rootPath}; dependencies are acyclic and the domain package has no runtime dependencies.`,
);
