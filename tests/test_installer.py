"""Exercise the real macOS installer transaction on signed, isolated bundles."""
import os
import plistlib
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(os.uname().sysname == 'Darwin', 'macOS tools required')
class InstallerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = tempfile.TemporaryDirectory(prefix='flux-installer-fixtures-', dir='/private/tmp')
        cls.base = Path(cls.fixture.name)
        swift = cls.base / 'Fixture.swift'
        swift.write_text('import Cocoa\nlet app = NSApplication.shared\napp.setActivationPolicy(.accessory)\napp.run()\n')
        cls.executable = cls.base / 'Fixture'
        subprocess.run(['xcrun', 'swiftc', str(swift), '-o', str(cls.executable), '-framework', 'Cocoa', '-module-cache-path', str(ROOT / 'build/ModuleCache')], check=True)

    @classmethod
    def tearDownClass(cls):
        cls.fixture.cleanup()

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='case-', dir=self.base)
        self.folder = Path(self.temporary.name)
        self.source = self.bundle(self.folder / 'source' / 'FLUX Studio.app', '0.3.0')
        self.target = self.folder / 'Applications' / 'FLUX Studio.app'
        self.data = self.folder / 'Library' / 'Application Support' / 'FLUX Studio'
        self.data.mkdir(parents=True)
        (self.data / 'history.txt').write_text('keep history')
        self.cache = self.folder / '.cache' / 'model'
        self.cache.mkdir(parents=True)
        (self.cache / 'weights.txt').write_text('keep model')

    def tearDown(self):
        self.assertEqual((self.data / 'history.txt').read_text(), 'keep history')
        self.assertEqual((self.cache / 'weights.txt').read_text(), 'keep model')
        self.temporary.cleanup()

    def bundle(self, path, version, identifier='local.fluxstudio.app'):
        (path / 'Contents' / 'MacOS').mkdir(parents=True)
        shutil.copyfile(self.executable, path / 'Contents' / 'MacOS' / 'FLUXStudio')
        (path / 'Contents' / 'MacOS' / 'FLUXStudio').chmod(0o755)
        info = {'CFBundleIdentifier': identifier, 'CFBundleExecutable': 'FLUXStudio', 'CFBundleShortVersionString': version, 'CFBundlePackageType': 'APPL'}
        (path / 'Contents' / 'Info.plist').write_bytes(plistlib.dumps(info))
        subprocess.run(['codesign', '--force', '--sign', '-', str(path)], check=True, capture_output=True)
        return path

    def install(self, *old, injected=''):
        script = 'source "$1"; ' + injected + ' install_bundle "$2" "$3" "${@:4}"'
        return subprocess.run(['/bin/bash', '-c', script, 'test', str(ROOT / 'install.sh'), str(self.source), str(self.target), *map(str, old)], capture_output=True, text=True)

    def test_first_install_and_repeat_upgrade(self):
        first = self.install(self.target)
        self.assertEqual(first.returncode, 0, first.stderr)
        second = self.install(self.target)
        self.assertEqual(second.returncode, 0, second.stderr)
        info = plistlib.loads((self.target / 'Contents' / 'Info.plist').read_bytes())
        self.assertEqual(info['CFBundleShortVersionString'], '0.3.0')
        self.assertEqual(list(self.target.parent.glob('.flux-studio-*')), [])

    def test_command_line_main_with_isolated_discovery(self):
        self.bundle(self.target, '0.1.0')
        # Replace discovery only; OS checks, copy, quit, swap and cleanup are real.
        script = 'source "$1"; collect_candidates() { candidates=("$1"); }; main --app "$2" --target-dir "$3"'
        result = subprocess.run(['/bin/bash', '-c', script, 'test', str(ROOT / 'install.sh'), str(self.source), str(self.target.parent)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Заменено старых копий: 1', result.stdout)

    def test_upgrade_cleans_duplicates_but_preserves_unrelated_bundle(self):
        self.bundle(self.target, '0.1.0')
        duplicate = self.bundle(self.folder / 'legacy' / 'FLUX Studio.app', '0.2.0')
        unrelated = self.bundle(self.folder / 'other' / 'FLUX Studio.app', '0.1.0', 'example.unrelated')
        result = self.install(self.target, duplicate, unrelated)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(duplicate.exists())
        self.assertTrue(unrelated.exists())

    def test_unrelated_target_is_never_replaced(self):
        self.bundle(self.target, '0.1.0', 'example.unrelated')
        result = self.install(self.target)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('чужое', result.stderr)
        self.assertEqual(plistlib.loads((self.target / 'Contents' / 'Info.plist').read_bytes())['CFBundleIdentifier'], 'example.unrelated')

    def test_corrupted_payload_leaves_old_version(self):
        self.bundle(self.target, '0.1.0')
        (self.source / 'Contents' / 'Info.plist').write_text('invalid')
        result = self.install(self.target)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(plistlib.loads((self.target / 'Contents' / 'Info.plist').read_bytes())['CFBundleShortVersionString'], '0.1.0')

    def test_failed_final_verification_rolls_back_both_old_copies(self):
        self.bundle(self.target, '0.1.0')
        duplicate = self.bundle(self.folder / 'legacy' / 'FLUX Studio.app', '0.2.0')
        # Deliberately inject a verifier failure after the new bundle was moved.
        # Use a fixed test-only target, passed as an argument to the outer shell.
        injection = 'eval "$(declare -f check_bundle | sed \'1s/check_bundle/original_check/\')"; test_target="$3"; check_bundle() { original_check "$1"; if [ "$1" = "$test_target" ]; then echo injected-final-verification >&2; return 1; fi; };'
        result = self.install(self.target, duplicate, injected=injection)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('injected-final-verification', result.stderr)
        self.assertTrue(duplicate.exists(), result.stderr)
        self.assertEqual(plistlib.loads((self.target / 'Contents' / 'Info.plist').read_bytes())['CFBundleShortVersionString'], '0.1.0')
        self.assertEqual(list(self.target.parent.glob('.flux-studio-*')), [])

    def test_newer_version_and_symlink_are_preserved(self):
        self.bundle(self.target, '1.0.0')
        result = self.install(self.target)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('более новая', result.stderr)
        self.target.rename(self.folder / 'newer.app')
        self.target.symlink_to(self.folder / 'newer.app')
        result = self.install(self.target)
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue(self.target.is_symlink())

    def test_running_old_copy_quits_without_stopping_other_copy(self):
        old = self.bundle(self.target, '0.1.0')
        other = self.bundle(self.folder / 'other' / 'Other.app', '0.1.0')
        processes = []
        try:
            for bundle in (old, other):
                process = subprocess.Popen([str(bundle / 'Contents' / 'MacOS' / 'FLUXStudio')])
                processes.append(process)
            # Wait for both AppKit instances to register before exercising quit.
            import time
            time.sleep(1)
            discovery = subprocess.run(['/bin/bash', '-c', 'source "$1"; collect_candidates "$2"; printf "%s\\n" "${candidates[@]}"', 'test', str(ROOT / 'install.sh'), str(self.target)], capture_output=True, text=True, check=True)
            self.assertIn(str(other), discovery.stdout)
            result = self.install(self.target)
            self.assertEqual(result.returncode, 0, result.stderr)
            processes[0].wait(timeout=5)
            self.assertIsNone(processes[1].poll())
        finally:
            for process in processes:
                if process.poll() is None: process.terminate()
                process.wait(timeout=10)


if __name__ == '__main__':
    unittest.main(verbosity=2)
