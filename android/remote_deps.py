"""Pinned, checksum-verified components for Shiguang share builds."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import tarfile
import urllib.request
from zipfile import ZipFile

cache = Path(os.environ['LOCALAPPDATA']) / 'ShiguangBuild/modules'
release_files = Path(__file__).resolve().parent.parent / 'tmp/remote-dist'
codex = 'lunix1024/codex-remote'
dsh = 'Blank-not-black/dsh-Remote'
releases = {
    'codex-remote.exe': (codex, 'v1.0.2', 'f720e508dacde95d5fb326a21826ee97dc98b55a3e72d2140a6baabc253c2f4c'),
    'codex-remote-client.apk': (codex, 'v1.0.2', '3020d682d555a53e780934285982a34c1da4089d97db9d574f8ddf608595a09f'),
    'codex-remote-client-windows-x64.zip': (codex, 'v1.0.2', '54b7f927eb9a4cf90d4ec2cb7bd1c6072b8ca2716d1589fe7726539fe9765e8e'),
    'dsh-remote-win-x64.exe': (dsh, 'v0.9.3', 'b37e02867bf5fbc1806614f15b4c4bd3e042177ad980eeff471ab967b69b69b1'),
    'dsh-remote.apk': (dsh, 'v0.9.3', '61ae17eb0567de439ecc8f91281eb18a79bfb8af75dc25114261f6cce8c1f8fc'),
}


def download(url, path, digest):
    def matches(file):
        if not file.is_file():
            return False
        with file.open('rb') as source:
            return hashlib.file_digest(source, 'sha256').hexdigest() == digest
    if not matches(path):
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(path.suffix + '.download')
        with urllib.request.urlopen(url, timeout=90) as source, part.open('wb') as target:
            shutil.copyfileobj(source, target)
        if not matches(part):
            raise ValueError('Unexpected download: ' + path.name)
        part.replace(path)
    return path


def release(name):
    repo, tag, digest = releases[name]
    return download(f'https://github.com/{repo}/releases/download/{tag}/{name}', release_files / name, digest)


def windows_resources():
    from .remote_flutter import assemble, windows_runner
    directory = release_files / 'windows'
    directory.mkdir(exist_ok=True, parents=True)
    for name in ('dsh-remote-win-x64.exe', 'codex-remote.exe'):
        shutil.copyfile(release(name), directory / name)
    with ZipFile(release('codex-remote-client-windows-x64.zip')) as bundle:
        bundle.extractall(directory)
    compiled = assemble('windows-x64')
    data = directory / 'codex-remote-client-windows-x64/data'
    shutil.copyfile(windows_runner(), data.parent / 'codex_remote_client.exe')
    shutil.copyfile(compiled / 'windows/app.so', data / 'app.so')
    shutil.copytree(compiled / 'flutter_assets', data / 'flutter_assets', dirs_exist_ok=True)
    for name, repo, tag in [('codex', codex, 'v1.0.2'), ('dsh', dsh, 'v0.9.3')]:
        path = cache / name / 'LICENSE'
        if not path.exists():
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(urllib.request.urlopen(f'https://raw.githubusercontent.com/{repo}/{tag}/LICENSE', timeout=30).read())
        shutil.copyfile(path, directory / (name + '-LICENSE.txt'))
    return directory


def sources(name, url, sha256, directories):
    archive = download(url, cache / (name + '.zip'), sha256)
    folder = cache / name
    with ZipFile(archive) as bundle:
        for item in bundle.infolist():
            relative = item.filename.partition('/')[2]
            if item.is_dir() or not relative.startswith(directories):
                continue
            path = folder / relative
            if not path.resolve().is_relative_to(folder.resolve()):
                raise ValueError(relative)
            path.parent.mkdir(parents=True, exist_ok=True)
            if not path.is_file() or path.stat().st_size != item.file_size:
                path.write_bytes(bundle.read(item))


def plugin(name, url, digest):
    destination = cache / 'libs' / name
    marker = destination / 'checksum'
    if marker.is_file() and marker.read_text() == digest:
        return
    with urllib.request.urlopen(url, timeout=45) as response:
        data = response.read()
    if hashlib.new('sha256' if len(digest) == 64 else 'sha512', data).hexdigest() != digest:
        raise ValueError(name)
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        for item in archive:
            relative = item.name.removeprefix('package/')
            if not item.isfile() or not relative.startswith(('android/', 'capacitor/', 'java/', 'LICENSE', 'pubspec.yaml')):
                continue
            path = destination / relative
            if not path.resolve().is_relative_to(destination.resolve()):
                raise ValueError(relative)
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(archive.extractfile(item).read())
    marker.write_text(digest)


def ensure_dependencies():
    release('codex-remote-client.apk')
    release('dsh-remote.apk')
    sources('gradle', 'https://services.gradle.org/distributions/gradle-8.14.3-bin.zip',
            'bd71102213493060956ec229d946beee57158dbd89d0e62b91bca0fa2c5f3531', ('',))
    sources('codex', f'https://codeload.github.com/{codex}/zip/refs/tags/v1.0.2',
            '331ddf77d489de752622734df3878f51b83a90ccfce3e15af0fd881c50ebb457', ('APP/', 'LICENSE'))
    sources('dsh', f'https://codeload.github.com/{dsh}/zip/refs/tags/v0.9.3',
            '3a00a07a191d25d406badcdcd8db080d7cdad8c973af6794a37665e4991171b9',
            ('android/app/src/main/', 'android/variables.gradle', 'package-lock.json', 'LICENSE'))
    pub = (cache / 'codex/APP/pubspec.lock').read_text('utf8')
    for name in ['flutter_secure_storage', 'jni', 'jni_flutter', 'mobile_scanner', 'shared_preferences_android', 'url_launcher_android']:
        block, after = pub.split('  ' + name + ':\n')[1].split('\n    version: ', 1)
        version = after.split('"')[1]
        digest = re.search(r'sha256:\s*"?(\w+)', block)[1]
        plugin(name, f'https://pub.dev/api/archives/{name}-{version}.tar.gz', digest)
    npm = json.loads((cache / 'dsh/package-lock.json').read_text('utf8'))['packages']
    for name in ['android', 'app', 'camera', 'local-notifications']:
        metadata = npm['node_modules/@capacitor/' + name]
        plugin('cap-' + name, metadata['resolved'], base64.b64decode(metadata['integrity'].split('-')[1]).hex())
