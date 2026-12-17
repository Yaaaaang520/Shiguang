"""Compile the Shiguang UI against the exact Flutter engine in the Remote release."""
import json
import os
from pathlib import Path
import shutil
import subprocess
from urllib.request import url2pathname
from zipfile import ZipFile

if __package__:
    from .remote_deps import cache, download, sources, codex
else:
    from remote_deps import cache, download, sources, codex

overlay = Path(__file__).resolve().parent / 'remote'
sdk = cache / 'flutter'
engine = '5f77625673248ee5846fbcaf5d3e1a3878386fd7'


def windows_runner():
    # Compile just the native shell. Keep the upstream release's runtime and plugins.
    source = cache / 'shiguang-oss-runner'
    build = source / 'build'
    shutil.copytree(cache / 'codex/APP/windows', source / 'windows',
                    dirs_exist_ok=True, ignore=shutil.ignore_patterns('ephemeral'))
    subprocess.run(['git', 'apply', '--whitespace=nowarn', overlay / 'codex-windows.patch'],
                   cwd=source, check=True)
    shutil.copyfile(overlay / 'runner.cmake', source / 'windows/CMakeLists.txt')
    shutil.copyfile(overlay / 'clipboard_image.h', source / 'windows/runner/clipboard_image.h')
    config = cache / 'shiguang-oss-windows-x64/.dart_tool/package_config.json'
    packages = json.loads(config.read_text('utf8'))['packages']
    plugins = [f"-D{item['name']}=" + url2pathname(item['rootUri'].removeprefix('file:'))
               for item in packages if item['name'] in ('flutter_secure_storage_windows', 'url_launcher_windows')]
    subprocess.run(['cmake', '-S', source / 'windows', '-B', build, '-G', 'Visual Studio 17 2022',
                    '-A', 'x64', f'-DENGINE_ROOT={sdk.as_posix()}/bin/cache/artifacts/engine',
                    *plugins], check=True)
    subprocess.run(['cmake', '--build', build, '--config', 'Release', '--target', 'codex_remote_client',
                    '--parallel'], check=True)
    return build / 'runner/Release/codex_remote_client.exe'


def assemble(platform):
    if not (sdk / 'bin/flutter.bat').is_file():
        archive = download('https://storage.googleapis.com/flutter_infra_release/releases/stable/'
                           'windows/flutter_windows_3.47.0-stable.zip', cache / 'flutter347.zip',
                           '9f96d393cdfad05bea0b4b42c603ffda027af11adadc8e4cf3ac87e49110c1ca')
        with ZipFile(archive) as bundle:
            bundle.extractall(cache)
    if (sdk / 'bin/internal/engine.version').read_text().strip() != engine:
        raise ValueError('Expected Flutter 3.47.0 for Codex Remote 1.0.2')
    sources('codex', f'https://codeload.github.com/{codex}/zip/refs/tags/v1.0.2',
            '331ddf77d489de752622734df3878f51b83a90ccfce3e15af0fd881c50ebb457', ('APP/', 'LICENSE'))
    upstream = cache / 'codex/APP'
    work = cache / ('shiguang-oss-' + platform)
    work.mkdir(exist_ok=True)
    for name in ['pubspec.yaml', 'pubspec.lock']:
        shutil.copyfile(upstream / name, work / name)
    for name in ['lib', 'assets']:
        shutil.copytree(upstream / name, work / name, dirs_exist_ok=True)
    subprocess.run(['git', 'apply', '--whitespace=nowarn', overlay / 'codex.patch'], cwd=work, check=True)
    subprocess.run(['git', 'apply', '--whitespace=nowarn', overlay / 'codex-input.patch'], cwd=work, check=True)
    shutil.copyfile(overlay / 'shiguang.dart', work / 'lib/shiguang.dart')
    if platform == 'android-arm64':
        preview = work / 'lib/image_preview.dart'
        preview.write_text(preview.read_text('utf8').replace(
            "_downloading ? '正在下载…' : '下载'", "_downloading ? '正在下载…' : '分享或保存'"), 'utf8')
    env = dict(os.environ, FLUTTER_ROOT=str(sdk), PUB_CACHE=str(cache / 'pub'),
               FLUTTER_SUPPRESS_ANALYTICS='true')
    env.setdefault('ANDROID_HOME', str(cache.parent / 'sdk'))
    env.setdefault('JAVA_HOME', str(cache.parent / 'jdk'))
    env.pop('SHIGUANG_SIGNING', None)
    flutter = [str(sdk / 'bin/flutter.bat'), '--no-version-check']
    subprocess.run([*flutter, 'pub', 'get', '--enforce-lockfile'], cwd=work, env=env, check=True)
    target = {'android-arm64': 'android_aot_bundle_release_android-arm64',
              'windows-x64': 'release_bundle_windows-x64_assets'}[platform]
    output = work / 'release'
    subprocess.run([*flutter, 'assemble', '--output=' + str(output),
                    '-dTargetFile=lib/main.dart', '-dBuildMode=release', '-dTreeShakeIcons=false',
                    '-dTargetPlatform=' + platform, target], cwd=work, env=env, check=True)
    return output
