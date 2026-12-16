"""Build the signed Android app with Android SDK 36 and JDK 21 on Windows."""
import html
import json
import os
from pathlib import Path
import subprocess
import sys

src = Path(__file__).resolve().parent
root = src.parent
sys.path.insert(0, str(root))
from editions import edition_page, version

home = Path(os.environ["LOCALAPPDATA"]) / "ShiguangBuild"
sdk = Path(os.environ.get("ANDROID_HOME", home / "sdk"))
java = Path(os.environ.get("JAVA_HOME", home / "jdk")) / "bin"
tools = sdk / "build-tools" / "36.0.0"
output = root / "output" / "android"
output.mkdir(parents=True, exist_ok=True)
vendor = root / "desktop" / "vendor"


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True, cwd=root)


def read(file):
    return file.read_text(encoding="utf-8")


def make_page(ui_version=version):
    page = edition_page()
    history = read(root / "desktop" / "panel.html")
    history = history[history.index('<dialog id="history-dialog"'):]
    label = "拾光分享版"
    history = history.replace("拾光桌面版", label).replace("· Windows", "· Android")
    page = page.replace('<html lang="zh-CN"', '<html lang="zh-CN" data-platform="android"')
    page = page.replace('        拾记\n', '        拾光\n')
    page = page.replace('<div class="drop-message"', history + '\n  <div class="drop-message"')
    page = page.replace('账号与备份</button>', f'账号与备份</button><button type="button" id="phone-history">更新日志 · {ui_version}</button>')
    page = page.replace("拾记助手", "拾光助手")
    page = page.replace('<div class="drop-message"', read(src / "file-sources.html") + '\n  <div class="drop-message"')
    page = page.replace("拖入图片或文档", "选择图片或文档")
    page = page.replace("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/", "/vendor/pdfjs/")
    page = page.replace("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/", "/vendor/")
    for url, local in json.loads(read(vendor / "manifest.json")).items():
        if local.endswith(".js"):
            page = page.replace(url, "/vendor/" + local)
    css = read(root / "desktop" / "app.css") + read(src / "phone.css")
    policy = ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
              "connect-src 'self' https: wss: blob: data:; img-src 'self' data: blob:; frame-src 'self' blob:; "
              "worker-src 'self' blob:; font-src 'self' data: blob:; object-src 'none'; base-uri 'none'")
    page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + html.escape(policy) + '">')
    page = page.replace('</head>', '<style>' + css + '</style></head>')
    return page.replace('</body>', '<script>' + read(src / "phone.js") + '</script></body>')


def sign(aligned, output):
    directory = home / "share-local-signing"
    directory.mkdir(parents=True, exist_ok=True)
    key = directory / "shiguang.p12"
    if not key.exists():
        run(java / "keytool.exe", "-genkeypair", "-alias", "shiguang", "-keystore", key,
            "-storepass:env", "SHIGUANG_SIGNING", "-storetype", "PKCS12",
            "-keyalg", "RSA", "-keysize", "3072", "-validity", "12000",
            "-dname", "CN=Shiguang Android, O=Shiguang")
    signer = tools / "lib" / "apksigner.jar"
    run(java / "java.exe", "-jar", signer, "sign", "--ks", key,
        "--ks-pass", "env:SHIGUANG_SIGNING", "--v4-signing-enabled", "false",
        "--out", output, aligned)
    run(java / "java.exe", "-jar", signer, "verify", "--verbose", output)


if __name__ == "__main__":
    run("node.exe", root / "desktop" / "vendor.cjs")
    from remote_build import build_package
    build_package()
