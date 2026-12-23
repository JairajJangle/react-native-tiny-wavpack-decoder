import { execFileSync, spawnSync } from 'child_process';
import { readdirSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// React Native builds the iOS code of the library with the Package.swift that
// is published in the npm package. A default iOS app does not build without it.

const root = join(__dirname, '../..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const NAME = 'ReactNativeTinyWavpackDecoder';
const SOURCES = 'src/tiny-wavpack';

const readManifest = () => readFileSync(join(root, 'Package.swift'), 'utf8');

// Whole lines without indentation and trailing comma, so that a line that is
// commented out does not count
const readLines = () =>
  readManifest()
    .split('\n')
    .map((line) => line.trim().replace(/,$/, ''));

const hasSwift = spawnSync('swift', ['--version']).status === 0;

it('is published together with every native source', () => {
  const output = execFileSync(
    'npm',
    ['pack', '--dry-run', '--json', '--ignore-scripts'],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  );
  // An array or an object with one entry, depending on the npm version
  const [tarball] = Object.values<any>(JSON.parse(output));
  const published = tarball.files.map((file: { path: string }) => file.path);

  expect(published).toEqual(
    expect.arrayContaining([
      'Package.swift',
      'ios/TinyWavPackDecoder.h',
      'ios/TinyWavPackDecoder.mm',
      ...['common', 'lib'].flatMap((directory) =>
        readdirSync(join(root, SOURCES, directory)).map(
          (file) => `${SOURCES}/${directory}/${file}`
        )
      ),
    ])
  );
  expect(published).not.toContain('Package.resolved');
}, 60000);

it('has the name that React Native looks for', () => {
  // React Native 0.87 derives the name from the npm name, later versions read
  // it from package.json.
  const derivedName = pkg.name
    .split('-')
    .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  expect(derivedName).toBe(NAME);
  expect(pkg.swiftpmConfig).toEqual({ name: NAME });
  expect(readManifest()).toContain(`Package(\n    name: "${NAME}"`);
  expect(readManifest()).toContain(
    `.library(name: "${NAME}", targets: ["${NAME}"])`
  );
});

it('is not marked as a file that React Native may overwrite', () => {
  expect(readManifest()).toMatch(/^\/\/ swift-tools-version: \d/);
  expect(readManifest()).not.toMatch(/AUTO-(GENERATED|SCAFFOLDED)/);
});

it('points to the native sources', () => {
  // `yarn prepare` generates this directory, and the npm package ships it
  const spec = `generated/${pkg.codegenConfig.name}`;
  expect(pkg.codegenConfig).toMatchObject({
    includesGeneratedCode: true,
    outputDir: { ios: 'ios/generated' },
  });

  expect(readLines()).toEqual(
    expect.arrayContaining([
      `path: "${SOURCES}"`,
      'publicHeadersPath: "common"',
      'cSettings: [.headerSearchPath("lib")]',
      'path: "ios"',
      `sources: ["TinyWavPackDecoder.mm", "${spec}"]`,
      `.headerSearchPath("${spec}")`,
    ])
  );
});

it('uses the packages and settings of React Native', () => {
  // The path, the products and the defines are the same in React Native 0.87,
  // 0.88 and 0.89. The app that 0.87 generates targets iOS 15.0 and cannot
  // depend on a package that needs a later version.
  expect(readLines()).toEqual(
    expect.arrayContaining([
      '.package(name: "ReactNative", path: "../../../../xcframeworks")',
      '.product(name: "ReactHeaders", package: "ReactNative")',
      '.product(name: "ReactNativeHeaders", package: "ReactNative")',
      '.product(name: "ReactNativeDependenciesHeaders", package: "ReactNative")',
      'platforms: [.iOS(.v15)]',
      '.define("DEBUG", .when(configuration: .debug))',
      '.define("NDEBUG", .when(configuration: .release))',
      'cxxLanguageStandard: .cxx20',
    ])
  );
});

// Swift is preinstalled on the Linux and macOS runners of GitHub
(hasSwift ? it : it.skip)(
  'is a valid manifest',
  () => {
    const manifest = JSON.parse(
      execFileSync(
        'swift',
        [
          'package',
          '--scratch-path',
          join(tmpdir(), `${pkg.name}-swift`),
          'dump-package',
        ],
        { cwd: root, encoding: 'utf8' }
      )
    );

    expect(manifest.name).toBe(NAME);
    expect(manifest.targets.map((target: any) => target.name)).toEqual([
      'TinyWavPack',
      NAME,
    ]);
  },
  60000
);
