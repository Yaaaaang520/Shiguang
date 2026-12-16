"""Check a source checkout, plus optional downloaded share-edition assets."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
web = root / "output/web"


def read(path):
    return path.read_text(encoding="utf-8")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_version():
    package = json.loads(read(root / "package.json"))
    version = package["version"]
    lock = json.loads(read(root / "package-lock.json"))
    require(version == lock["version"] == lock["packages"][""]["version"], "npm version mismatch")
    require(package["license"] == "GPL-3.0-only", "Unexpected license")
    manifest = ElementTree.parse(root / "android/AndroidManifest.xml").getroot()
    android = "{http://schemas.android.com/apk/res/android}"
    require(manifest.get(android + "versionName") == version, "APK version mismatch")
    require(f'id="desktop-version">{version}<' in read(root / "desktop/panel.html"), "Desktop version mismatch")
    require(f'name="shiguang-version" content="{version}"' in read(root / "index.html"), "Web version mismatch")
    return version


def check_links(doc, version):
    for target in re.findall(r"\]\(([^)]+)\)", read(doc)):
        if target.startswith("https://github.com/Yaaaaang520/Shiguang/") and doc.parent == web:
            match = re.fullmatch(r"https://github.com/Yaaaaang520/Shiguang/(blob|tree)/v([^/]+)/(.+)", target)
            require(match and match[2] == version, f"Wrong source tag in {target}")
            path = root / match[3]
            require(path.is_dir() if match[1] == "tree" else path.is_file(), target)
        elif not target.startswith(("https://", "http://", "#")):
            path = doc.parent / target.split("#")[0]
            require(path.exists(), f"Missing {target} in {doc.name}")


def check_source():
    version = check_version()
    for target in ("web", "sql"):
        subprocess.run([sys.executable, "-X", "utf8", "editions.py", target], cwd=root, check=True)
    sql = read(root / "output/云空间初始化模板.sql")
    require("__OWNER_UID__" in sql and sql.count("commit;") == 1, "Invalid SQL template")
    page = read(web / "index.html")
    require('data-edition="share"' in page and 'name="cloudbase-env" content=""' in page, "Unexpected cloud configuration")
    require('<script src="' not in page, "Missing inline module")
    for doc in [*root.glob("*.md"), web / "THIRD_PARTY_NOTICES.md"]:
        check_links(doc, version)
    for name in ("LICENSE", "LICENSES/morphicons-MIT.txt", "LICENSES/GSAP-NOTICE.md"):
        require((web / name).read_bytes() == (root / name).read_bytes(), name)
    print(f"Share {version}: versions, Web, SQL and links OK")


def check_downloads(folder, seven_zip):
    subprocess.run(["node", root / "scripts/verify_downloads.cjs", folder], cwd=root, check=True)
    notices = [web / "LICENSE", web / "THIRD_PARTY_NOTICES.md", *(web / "LICENSES").iterdir()]
    with ZipFile(folder / "Shiguang-Share-Android.apk") as apk:
        for path in notices:
            name = "assets/" + path.relative_to(web).as_posix()
            require(apk.read(name) == path.read_bytes(), name)
        require(apk.read("assets/public.der") == (root / "updates/public.der").read_bytes(), "APK update key")
    with TemporaryDirectory() as directory:
        installer = folder / "Shiguang-Share-Windows-x64.exe"
        subprocess.run([seven_zip, "x", installer, "-o" + directory, "-y", "-r", "app.asar"],
                       stdout=subprocess.DEVNULL, check=True)
        archive, = Path(directory).rglob("app.asar")
        subprocess.run(["node", root / "node_modules/@electron/asar/bin/asar.js",
                        "extract", archive, Path(directory) / "app"], cwd=root, check=True)
        for path in notices:
            name = path.relative_to(web)
            require((Path(directory) / "app" / name).read_bytes() == path.read_bytes(), str(name))
        require((Path(directory) / "app/desktop/public.der").read_bytes() ==
                (root / "updates/public.der").read_bytes(), "Windows update key")
    print("Final EXE and APK: matching licenses, notices and update keys")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, help="Directory with the seven release files")
    parser.add_argument("--seven-zip", default="7z", help="Path to 7z or 7za")
    args = parser.parse_args()
    check_source()
    if args.assets:
        check_downloads(args.assets.resolve(), args.seven_zip)
