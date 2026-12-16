"""Render the Web app and package the Windows share edition."""
import argparse
import json
import shutil
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parent
sharing = root / "sharing"


def read(path):
    return path.read_text(encoding="utf-8")


metadata = json.loads(read(root / "package.json"))
version = metadata["version"]


def setup_sql():
    tables = read(root / "cloudbase.sql").replace("commit;", "").replace("begin;", "")
    rules = read(root / "cloud-owner.sql").replace("begin;", "")
    return "begin;\n" + tables + "\n" + rules


def edition_page(*, native=True):
    page = read(root / "index.html")
    scripts = ("course-reader.js", "desktop/list-swipe.js", "assistant-access.js",
               "assistant-actions.js", "assistant-briefs.js")
    for script in scripts:
        page = page.replace(f'<script src="{script}"></script>', '<script>' + read(root / script) + '</script>')
    page = page.replace("</head>", "<style>" + read(sharing / "space.css") + "</style></head>")
    if native:
        page = page.replace('<form id="sync-login"', read(sharing / "space.html") + '\n    <form id="sync-login"')
        page = page.replace('<div class="drop-message"', read(sharing / "setup.html") + '\n  <div class="drop-message"')
        script = read(sharing / "space.js").replace("__INIT_SQL__", json.dumps(setup_sql(), ensure_ascii=False))
        page = page.replace("</body>", "<script>" + script + "</script></body>")
    return page


def windows(*, dev=False):
    from android.remote_deps import windows_resources

    project = root / "tmp/win-share"
    (project / "desktop").mkdir(parents=True, exist_ok=True)
    package = json.loads(read(root / "package.json"))
    config = package["build"]
    config["directories"]["output"] = str(root / "output/win-share")
    config["electronDist"] = str(root / "node_modules/electron/dist")
    config["electronVersion"] = package["devDependencies"]["electron"]
    config["npmRebuild"] = False
    config["win"]["artifactName"] = f"拾光-分享版-{version}-Windows-x64.exe"
    config["extraResources"] = [{"from": str(windows_resources()), "to": "remotes"}]
    (project / "package.json").write_text(json.dumps(package, ensure_ascii=False, indent=2), encoding="utf-8")
    (project / "index.html").write_text(edition_page(), encoding="utf-8", newline="\n")
    for name in ["main.cjs", "page.cjs", "updates.cjs", "dsh-remote.cjs", "dsh-sessions.js",
                 "preload.cjs", "renderer.js", "panel.html", "list-swipe.js", "app.css", "shiguang.ico"]:
        shutil.copyfile(root / "desktop" / name, project / "desktop" / name)
    shutil.copyfile(root / "updates/public.der", project / "desktop/public.der")
    for notice in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
        shutil.copyfile(root / notice, project / notice)
    shutil.copytree(root / "LICENSES", project / "LICENSES", dirs_exist_ok=True)
    vendor = root / "desktop/vendor"
    for local in ["manifest.json", *json.loads(read(vendor / "manifest.json")).values()]:
        dest = project / "desktop/vendor" / local
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(vendor / local, dest)
    if dev:
        subprocess.run([config["electronDist"] + "/electron.exe", project], cwd=root, check=True)
    else:
        subprocess.run(["node.exe", root / "node_modules/electron-builder/cli.js", "--projectDir", project,
                        "--win", "nsis", "--x64", "--publish", "never"], cwd=root, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=("web", "dev", "share", "sql"))
    target = parser.parse_args().target
    if target == "sql":
        destination = root / "output/云空间初始化模板.sql"
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(setup_sql(), encoding="utf-8", newline="\n")
        print(destination)
    elif target == "web":
        destination = root / "output/web/index.html"
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(edition_page(native=False), encoding="utf-8", newline="\n")
        for notice in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
            shutil.copyfile(root / notice, destination.parent / notice)
        shutil.copytree(root / "LICENSES", destination.parent / "LICENSES", dirs_exist_ok=True)
        print(destination)
    else:
        subprocess.run(["node.exe", root / "node_modules/electron/install.js"], cwd=root, check=True)
        subprocess.run(["node.exe", root / "desktop/vendor.cjs"], cwd=root, check=True)
        windows(dev=target == "dev")
